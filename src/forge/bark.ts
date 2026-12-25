// Bark from the forge: every kind of trunk the wood has, made on the card from the seed before the trees are drawn.
import noise from './noise.wgsl?raw';
import bark from './bark.wgsl?raw';
import finish from './finish.wgsl?raw';

/**
 * The kinds in the order of bark.wgsl. `by` is the shader that makes it, `gain` brings the tile's mean colour to what the trees far off were calibrated with,
 * `shade` is how much the hollows darken, `depth` the relief in metres on a trunk 1.35 m round.
 */
export const BARKS = {
  oak: { by: 'ridged', gain: 0.8, shade: 1.0, depth: 0.013 },
  birch: { by: 'birch', gain: 0.89, shade: 0.7, depth: 0.004 },
  pine: { by: 'pine', gain: 0.72, shade: 1.3, depth: 0.016 },
  lime: { by: 'ridged', gain: 1, shade: 1.4, depth: 0.009 },
  aspen: { by: 'aspen', gain: 0.87, shade: 0.7, depth: 0.004 },
  willow: { by: 'ridged', gain: 0.79, shade: 1.05, depth: 0.014 },
};
export type BarkKind = keyof typeof BARKS;
const STRIPS = 4;

/** Forges `kinds` (null: a layer left empty) into the layers of a texture of its own, level 0 only, sRGB values in rgba8unorm. */
export async function forgeBark(device: GPUDevice, kinds: (BarkKind | null)[], size: number, seed: number): Promise<{ texture: GPUTexture; ms: number; compiled: number }> {
  const t0 = performance.now(), make = (code: string, entryPoint: string): Promise<GPUComputePipeline> => device.createComputePipelineAsync({ label: `bark ${entryPoint}`, layout: 'auto', compute: { module: device.createShaderModule({ label: `bark ${entryPoint}`, code }), entryPoint } });
  const shapes = new Map<string, GPUComputePipeline>(), wanted = [...new Set(kinds.flatMap((k) => (k ? [BARKS[k].by] : [])))];
  const [skin] = await Promise.all([make(finish, 'skin'), ...wanted.map(async (by) => shapes.set(by, await make(noise + bark, `shape_${by}`)))]);
  const compiled = Math.round(performance.now() - t0);
  const use = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING, raw = device.createTexture({ label: 'bark raw', size: [size, size], format: 'rgba16float', usage: use });
  const texture = device.createTexture({ label: 'bark', size: [size, size, kinds.length], format: 'rgba8unorm', usage: use | GPUTextureUsage.COPY_SRC }), uniforms: GPUBuffer[] = [];
  const run = (pipe: GPUComputePipeline, kind: BarkKind, row: number, high: number, views: GPUTextureView[]): void => {
    const bytes = new ArrayBuffer(16 + 96), b = device.createBuffer({ size: bytes.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    new Uint32Array(bytes).set([size, seed, Object.keys(BARKS).indexOf(kind), row]);
    new Float32Array(bytes).set([BARKS[kind].gain, BARKS[kind].shade], 4);
    device.queue.writeBuffer(b, 0, bytes);
    uniforms.push(b);
    const enc = device.createCommandEncoder({ label: 'bark' }), pass = enc.beginComputePass();
    pass.setPipeline(pipe);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: b } }, ...views.map((resource, i) => ({ binding: i + 1, resource }))] }));
    pass.dispatchWorkgroups(size / 8, high / 8);
    pass.end();
    device.queue.submit([enc.finish()]);
  };
  for (const [layer, kind] of kinds.entries()) {
    if (!kind) continue;
    for (let i = 0; i < STRIPS; i++) run(shapes.get(BARKS[kind].by)!, kind, (i * size) / STRIPS, size / STRIPS, [raw.createView()]);
    run(skin, kind, 0, size, [raw.createView(), texture.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1 })]);
    await device.queue.onSubmittedWorkDone();
  }
  uniforms.forEach((b) => b.destroy());
  raw.destroy();
  return { texture, ms: Math.round(performance.now() - t0), compiled };
}
