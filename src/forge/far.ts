// The ground's four colour layers, then their slopes. Mean linear colours are also the shader's divisors.
import noise from './noise.wgsl?raw';
import far from './far.wgsl?raw';

export const FAR = {
  wall: { mean: [0.333, 0.296, 0.249], slope: 3.5 },
  limestone: { mean: [0.304, 0.247, 0.187], slope: 5.6 },
  scree: { mean: [0.299, 0.241, 0.183], slope: 2.6 },
  sod: { mean: [0.163, 0.122, 0.056], slope: 1.7 },
} as const;
const STRIPS = 4;

/** The page supplies its storage array. The bench makes one with the same format and reads it back. */
export async function forgeFar(device: GPUDevice, texture: GPUTexture, seed: number): Promise<number> {
  const start = performance.now(), size = texture.width;
  const module = device.createShaderModule({ label: 'ground', code: noise + far });
  const make = (entryPoint: string) => device.createComputePipelineAsync({ label: 'ground ' + entryPoint, layout: 'auto', compute: { module, entryPoint } });
  const [shape, finish, down] = await Promise.all([make('shape'), make('finish'), make('down')]);
  const raw = device.createTexture({ size: [size, size], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });
  const sum = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const job = device.createBuffer({ size: 112, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const level = (baseMipLevel: number) => texture.createView({ dimension: '2d-array', baseMipLevel, mipLevelCount: 1 });
  const bind = (pipe: GPUComputePipeline, entries: [number, GPUBindingResource][]) => device.createBindGroup({
    layout: pipe.getBindGroupLayout(0), entries: entries.map(([binding, resource]) => ({ binding, resource })),
  });
  const draw = bind(shape, [[0, { buffer: job }], [1, raw.createView()], [2, { buffer: sum }]]);
  const paint = bind(finish, [[0, { buffer: job }], [3, raw.createView()], [4, { buffer: sum }], [5, level(0)]]);
  const run = (enc: GPUCommandEncoder, pipe: GPUComputePipeline, group: GPUBindGroup, w: number, h: number, depth = 1) => {
    const pass = enc.beginComputePass();
    pass.setPipeline(pipe);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8), depth);
    pass.end();
  };
  for (const [kind, recipe] of Object.values(FAR).entries()) {
    const bytes = new ArrayBuffer(112);
    new Float32Array(bytes).set([...recipe.mean, recipe.slope * Math.sqrt(size / 1024)], 4);
    for (let i = 0; i < STRIPS; i++) {
      new Uint32Array(bytes).set([size, seed, kind, i * size / STRIPS]);
      device.queue.writeBuffer(job, 0, bytes);
      const enc = device.createCommandEncoder({ label: 'ground strip' });
      if (!i) enc.clearBuffer(sum);
      run(enc, shape, draw, size, size / STRIPS);
      if (i === STRIPS - 1) run(enc, finish, paint, size, size);
      device.queue.submit([enc.finish()]);
    }
  }
  const enc = device.createCommandEncoder({ label: 'ground mips' });
  for (let i = 1; i < texture.mipLevelCount; i++) {
    const side = size >> i;
    run(enc, down, bind(down, [[5, level(i)], [6, level(i - 1)]]), side, side, texture.depthOrArrayLayers);
  }
  device.queue.submit([enc.finish()]);
  await device.queue.onSubmittedWorkDone();
  job.destroy();
  sum.destroy();
  raw.destroy();
  return Math.round(performance.now() - start);
}
