// The bake writes only 0 or 1 into four samples. Resolved alpha is
// exactly quarters, so four sample counts per word lose no information.
export async function readAlpha(device: GPUDevice, atlas: GPUTexture): Promise<Uint8Array<ArrayBuffer>> {
  const module = device.createShaderModule({ label: 'atlas alpha', code: `
    @group(0) @binding(0) var src: texture_2d<f32>;
    @group(0) @binding(1) var<storage, read_write> dst: array<u32>;
    @compute @workgroup_size(8, 8)
    fn main(@builtin(global_invocation_id) p: vec3u) {
      let width = textureDimensions(src).x;
      var word = 0u;
      for (var i = 0u; i < 4u; i++) {
        let a = textureLoad(src, vec2u(p.x * 4u + i, p.y), 0).a;
        word |= u32(round(a * 4.0)) << (i * 8u);
      }
      dst[p.y * (width / 4u) + p.x] = word;
    }` });
  const pipe = device.createComputePipeline({ layout: 'auto', compute: { module } });
  const size = atlas.width * atlas.height;
  const packed = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const read = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  try {
    const enc = device.createCommandEncoder(), pass = enc.beginComputePass();
    pass.setPipeline(pipe);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [
      { binding: 0, resource: atlas.createView({ mipLevelCount: 1 }) },
      { binding: 1, resource: { buffer: packed } },
    ] }));
    // Each tile spans a multiple of 32 x 8 pixels.
    pass.dispatchWorkgroups(atlas.width / 32, atlas.height / 8);
    pass.end();
    enc.copyBufferToBuffer(packed, 0, read, 0, size);
    device.queue.submit([enc.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    return new Uint8Array(read.getMappedRange().slice(0));
  } finally {
    read.destroy();
    packed.destroy();
  }
}
