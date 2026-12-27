// The forge: makes the page's stone on the graphics card from a recipe and a seed, once, after the start, a strip a frame. Nothing is
// downloaded for it and a frame then costs what it cost with pictures. Raw WebGPU: it needs a device and a texture to fill.
import noise from './noise.wgsl?raw';
import stone from './stone.wgsl?raw';
import finish from './finish.wgsl?raw';
import mips from './mips.wgsl?raw';

/** What a kind of stone is made of. */
export interface Recipe {
  kind: number;
  /** Holes (share; for lichen the white crust's share), cracks (depth; the orange's share), how much stays whole (higher: fewer broken plates), grain. */
  holes: number; cracks: number; whole: number; grain: number;
  /** Shares: broken plates, shells, chambered coils. */
  plates: number; shells: number; coils: number;
  /** Colour of the plain stone, linear; relief in mm; the height that counts as the top: the ground's shader lays soil where a tile is low, so every kind's middle height is .7. */
  mean: [number, number, number]; depth: number; top: number;
}
const reef: Recipe = { kind: 0, holes: 1, cracks: 1.4, whole: 1.9, grain: 1, plates: 0.6, shells: 0, coils: 0, mean: [0.565, 0.557, 0.505], depth: 40, top: 10.8 };
export const RECIPES = {
  reef,
  crust: { ...reef, kind: 1, holes: 1, cracks: 1, mean: [0.52, 0.475, 0.385], depth: 40, top: 17 },
  fossil: { ...reef, kind: 2, holes: 0.55, cracks: 1, whole: 2.4, plates: 0.35, shells: 1, coils: 1, depth: 30, top: 11.5 },
  scree: { ...reef, kind: 3, holes: 1, mean: [0.52, 0.515, 0.475], depth: 50, top: 14.5 },
  lichen: { ...reef, kind: 4, holes: 1, cracks: 1 },
} satisfies Record<string, Recipe>;
/** What fills the texture's layers: a colour layer a kind (height in the alpha), a layer of slopes for every two kinds, the lichen last. */
export const KINDS = ['reef', 'crust', 'fossil', 'scree'] as const, LAYERS = KINDS.length + KINDS.length / 2 + 1;

type Pipes = Record<'shape' | 'colour' | 'slopes' | 'half', GPUComputePipeline>;
async function pipelines(device: GPUDevice): Promise<Pipes> {
  const shared = device.createShaderModule({ label: 'forge', code: finish });
  const make = (module: GPUShaderModule, entryPoint: string): Promise<GPUComputePipeline> => device.createComputePipelineAsync({ label: `forge ${entryPoint}`, layout: 'auto', compute: { module, entryPoint } });
  const [shape, colour, slopes, half] = await Promise.all([make(device.createShaderModule({ code: noise + stone }), 'shape'), make(shared, 'colour'), make(shared, 'slopes'), make(device.createShaderModule({ code: mips }), 'half')]);
  return { shape, colour, slopes, half };
}
const frame = (): Promise<unknown> => new Promise((r) => requestAnimationFrame(r));
const view = (t: GPUTexture, layer: number, level = 0): GPUTextureView => t.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: level, mipLevelCount: 1 });

/** Fills levels 1… of a layer from level 0. */
function fillMips(device: GPUDevice, into: GPUTexture, layer: number, pipe: GPUComputePipeline): void {
  const enc = device.createCommandEncoder({ label: 'forge mips' }), pass = enc.beginComputePass();
  pass.setPipeline(pipe);
  for (let level = 1; level < into.mipLevelCount; level++) {
    const n = Math.ceil(Math.max(1, into.width >> level) / 8);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: view(into, layer, level - 1) }, { binding: 1, resource: view(into, layer, level) }] }));
    pass.dispatchWorkgroups(n, n);
  }
  pass.end();
  device.queue.submit([enc.finish()]);
}

/**
 * Forges every layer of `into` (rgba8unorm, storage, LAYERS layers) from `seed`, in strips that grow or shrink to `BESIDE` ms of the card's
 * time: one after another while the page is loading, a smaller one a frame once `live()` says that somebody is looking.
 */
const BESIDE = { loading: 14, live: 3 };
export async function forge(device: GPUDevice, into: GPUTexture, seed: number, live: () => boolean = () => false, recipes: Record<string, Recipe> = RECIPES): Promise<{ ms: number; strips: number }> {
  const t0 = performance.now(), size = into.width, pipes = await pipelines(device);
  const usage = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING, raw = [0, 1].map(() => device.createTexture({ label: 'forge', size: [size, size], format: 'rgba16float', usage }));
  let rows = 128, strips = 0;
  const job = (r: Recipe, row: number): GPUBuffer => {
    const bytes = new ArrayBuffer(16 + 96), f = new Float32Array(bytes);
    new Uint32Array(bytes).set([size, seed, r.kind, row]);
    f.set([r.holes, r.cracks, r.whole, r.grain, r.plates, r.shells, r.coils], 4);
    f.set([...r.mean, 0, r.depth, r.top], 4 + 16);
    const b = device.createBuffer({ size: bytes.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(b, 0, bytes);
    return b;
  };
  const run = (pipe: GPUComputePipeline, high: number, uniform: GPUBuffer, views: GPUTextureView[]): void => {
    const enc = device.createCommandEncoder({ label: 'forge' }), pass = enc.beginComputePass();
    pass.setPipeline(pipe);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniform } }, ...views.map((resource, i) => ({ binding: i + 1, resource }))] }));
    pass.dispatchWorkgroups(size / 8, high / 8);
    pass.end();
    device.queue.submit([enc.finish()]);
    void device.queue.onSubmittedWorkDone().then(() => uniform.destroy());
  };
  const breath = (): unknown => (live() ? frame() : 0);
  const shape = async (r: Recipe, to: GPUTexture): Promise<void> => {
    for (let row = 0; row < size;) {
      await device.queue.onSubmittedWorkDone(); // (so that the strip is timed alone, without the page's own frame)
      const high = Math.min(rows, size - row), t = performance.now(), budget = live() ? BESIDE.live : BESIDE.loading;
      run(pipes.shape, high, job(r, row), [to.createView()]);
      row += high;
      strips++;
      await device.queue.onSubmittedWorkDone();
      rows = Math.max(16, Math.min(1024, Math.round((high * Math.min(2, Math.max(0.5, budget / (performance.now() - t)))) / 8) * 8));
      await breath();
    }
  };
  for (let i = 0; i < KINDS.length; i += 2) {
    const two = [recipes[KINDS[i]], recipes[KINDS[i + 1]]];
    for (const k of [0, 1]) {
      await shape(two[k], raw[k]);
      run(pipes.colour, size, job(two[k], 0), [raw[k].createView(), view(into, i + k)]);
      await breath();
    }
    run(pipes.slopes, size, job(two[0], 0), [raw[0].createView(), view(into, KINDS.length + i / 2), raw[1].createView()]);
    await breath();
  }
  await shape(recipes.lichen, raw[0]);
  run(pipes.colour, size, job(recipes.lichen, 0), [raw[0].createView(), view(into, LAYERS - 1)]);
  for (let l = 0; l < LAYERS; l++) { await breath(); fillMips(device, into, l, pipes.half); }
  await device.queue.onSubmittedWorkDone();
  raw.forEach((t) => t.destroy());
  return { ms: Math.round(performance.now() - t0), strips };
}
