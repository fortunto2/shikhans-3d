/** Optional startup probe. Compare the hardware decoder against the original
 * staging texture while both exist. Only one sample per block is read back. */
const code = `
@group(0) @binding(0) var original: texture_2d<f32>;
@group(0) @binding(1) var decoded: texture_2d<f32>;
@group(0) @binding(2) var<storage,read_write> error: array<vec4f>;
override srgb:bool;
override pair:bool;
override astc:bool;
fn readColour(v:vec4f)->vec4f {
  if(!srgb){return v;}
  let c=v.rgb;
  return vec4f(select(1.055*pow(c,vec3f(1./2.4))-0.055,c*12.92,c<=vec3f(0.0031308)),v.a);
}
@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let p=id.xy*4+vec2u(id.y%4,id.x%4);
  let a=readColour(textureLoad(original,p,0));let b=readColour(textureLoad(decoded,p,0));
  let d=select(a-b,vec4f(a.rg-select(b.rg,b.ra,astc),0,0),pair);
  error[id.x+id.y*(textureDimensions(original).x/4)]=d*d;
}`;
export async function quality(device: GPUDevice, src: GPUTexture, into: GPUTexture, z: number, from: number, pair: boolean) {
  const size = src.width * src.height;
  const out = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  let read: GPUBuffer | undefined, submitted = false;
  try {
    read = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const pipe = device.createComputePipeline({ layout: 'auto', compute: {
      module: device.createShaderModule({ code }), constants: { srgb: +src.format.endsWith('srgb'), pair: +pair, astc: +into.format.startsWith('astc') }
    } });
    const enc = device.createCommandEncoder();
    const view = (t: GPUTexture, layer: number) => t.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, mipLevelCount: 1 });
    const pass = enc.beginComputePass();
    pass.setPipeline(pipe);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [
      { binding: 0, resource: view(src, from) }, { binding: 1, resource: view(into, z) }, { binding: 2, resource: { buffer: out } }
    ] }));
    pass.dispatchWorkgroups(src.width / 32, src.height / 32);
    pass.end();
    enc.copyBufferToBuffer(out, 0, read, 0, size);
    device.queue.submit([enc.finish()]);
    out.destroy();
    submitted = true;
    await read.mapAsync(GPUMapMode.READ);
    const data = new Float32Array(read.getMappedRange());
    let rgb = 0, alpha = 0;
    for (let i = 0; i < data.length; i += 4) {
      rgb += data[i] + data[i+1] + data[i+2];
      alpha += data[i+3];
    }
    const db = (v: number) => (10 * Math.log10(data.length / (4 * v))).toFixed(2);
    return pair ? 'XY ' + db(rgb / 2) : db(rgb / 3) + '/' + db(alpha);
  } finally {
    if (!submitted) out.destroy();
    read?.destroy();
  }
}
