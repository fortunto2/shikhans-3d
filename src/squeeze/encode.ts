import common from './common.wgsl?raw';
import { quality } from './quality.ts';
import { release } from '../free-memory.ts';
import * as THREE from 'three/webgpu';
import { gpuBackend, gpuTexture } from '../three-gaps.ts';
import pairs from './pairs.wgsl?raw';
import code from './blocks.wgsl?raw';

const measurements: Promise<string>[] = [];
export async function scores() {
  return Promise.all(measurements.splice(0));
}
const pipelines = new WeakMap<GPUDevice, Map<number, GPUComputePipeline>>();
export function format(device: GPUDevice) {
  const q = new URLSearchParams(location.search).get('squeeze');
  if (q === '0') return;
  if (device.features.has('texture-compression-astc') && q !== 'bc') return THREE.RGBA_ASTC_4x4_Format;
  if (device.features.has('texture-compression-bc')) return THREE.RGBA_BPTC_Format;
}

// The atlas carries signed, coverage-premultiplied XYZ. ASTC LDR and
// BC7 are unsigned. SNORM preserves zero and needs no shader conversion.
const signed = `
  @group(0) @binding(0) var src: texture_2d<f32>;
  @group(0) @binding(1) var<storage,read_write> dst: array<u32>;
  @compute @workgroup_size(8,8)
  fn main(@builtin(global_invocation_id) p: vec3u) {
    let size=textureDimensions(src);
    if (any(p.xy>=size)) {return;}
    dst[p.y*((size.x+63)/64*64)+p.x]=pack4x8snorm(textureLoad(src,p.xy,0));
  }`;

function pipeline(device: GPUDevice, astc: boolean, srgb: boolean, cutout: boolean, pair: boolean) {
  let cache = pipelines.get(device);
  if (!cache) pipelines.set(device, cache = new Map());
  const key = Number(astc) + 2 * Number(srgb) + 4 * Number(cutout) + 8 * Number(pair);
  let pipe = cache.get(key);
  if (!pipe) {
    const module = device.createShaderModule({ code: common + (pair ? pairs : code), label: 'squeeze' });
    pipe = device.createComputePipeline({ layout: 'auto', compute: {
      module, constants: pair ? { astc: +astc } : { astc: +astc, srgb: +srgb, cutout: +cutout }
    } });
    cache.set(key, pipe);
  }
  return pipe;
}

/** One scratch buffer for all layers. WebGPU copies whole physical blocks
 * even in the 2x2 and 1x1 tail. Rows must start at multiples of 256 bytes. */
export function writer(device: GPUDevice, into: GPUTexture, scales?: number[], pair = false) {
  const cutout = !!scales;
  const normal = into.format === 'rgba8snorm', block = normal ? 1 : 4;
  const pipe = normal ? device.createComputePipeline({
    layout: 'auto', compute: { module: device.createShaderModule({ code: signed }) }
  }) : pipeline(device, into.format.startsWith('astc'), into.format.endsWith('srgb'), cutout, pair);
  const stride = (w: number) => Math.ceil(w / 64) * 256;
  const buffer = device.createBuffer({ label: 'squeeze layer', size: stride(into.width) * Math.ceil(into.height / block),
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  // One aligned value per dispatch. Coverage is decided after scaling
  // each mip, so raw alpha 0.5 is only the base-level threshold.
  const strideU = device.limits.minUniformBufferOffsetAlignment;
  let cuts: GPUBuffer | undefined;
  try {
    if (!normal && !pair) cuts = device.createBuffer({ size: strideU * (scales?.length || 1),
      usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true });
    if (cuts) {
      const values = new Float32Array(cuts.getMappedRange());
      scales?.forEach((s, i) => values[i * strideU / 4] = Math.ceil(127.5 / Math.fround(s)));
      cuts.unmap();
    }
  } catch (error) {
    buffer.destroy();
    cuts?.destroy();
    throw error;
  }
  const check = new URLSearchParams(location.search).has('squeezecheck');
  function layer(src: GPUTexture, z: number, from = z) {
    const enc = device.createCommandEncoder();
    for (let mipLevel = 0; mipLevel < into.mipLevelCount; mipLevel++) {
      const w = Math.max(1, into.width >> mipLevel), h = Math.max(1, into.height >> mipLevel);
      const view = src.createView({ dimension: '2d', baseArrayLayer: from, arrayLayerCount: 1, baseMipLevel: mipLevel, mipLevelCount: 1 });
      const pass = enc.beginComputePass();
      pass.setPipeline(pipe);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [
        { binding: 0, resource: view }, { binding: 1, resource: { buffer } },
        ...(cuts ? [{ binding: 2, resource: { buffer: cuts, size: 4,
          offset: scales ? (z * into.mipLevelCount + mipLevel) * strideU : 0 } }] : []),
      ] }));
      pass.dispatchWorkgroups(Math.ceil(w / (8 * block)), Math.ceil(h / (8 * block)));
      pass.end();
      enc.copyBufferToTexture({ buffer, bytesPerRow: stride(w) }, { texture: into, mipLevel, origin: [0, 0, z] },
        [Math.ceil(w / block) * block, Math.ceil(h / block) * block, 1]);
    }
    device.queue.submit([enc.finish()]);
    if (check && src.depthOrArrayLayers === 1 && src.format.startsWith('rgba8')) {
      measurements.push(quality(device, src, into, z, from, pair).catch((err: unknown) => 'unavailable ' + String(err)));
    }
  }
  return { layer, close: () => { buffer.destroy(); cuts?.destroy(); } };
}

/** Before the first binding, initialise three's texture with GPU-only mip
 * data. Keep the array identity the forest's layer and alpha lookups use. */
export function stack(renderer: THREE.WebGPURenderer, t: THREE.DataArrayTexture | THREE.DataTexture,
  options: {
    layers?: { px: Uint8Array | Uint8ClampedArray }[];
    forged?: { texture: GPUTexture; skip: number };
    pair?: boolean;
    cutout?: boolean;
  } = {}): boolean {
  const { layers, forged, cutout, pair } = options;
  const { device } = gpuBackend(renderer), fmt = format(device);
  if (!fmt) return false;
  const { width, height, data } = t.image;
  if (!data) return false;
  const depth = 'depth' in t.image ? Number(t.image.depth) : 1;
  const levels = Math.floor(Math.log2(Math.max(width, height))) + 1;
  const pixels = new Uint8Array(data.buffer as ArrayBuffer, data.byteOffset, data.byteLength);
  const target = pair && fmt === THREE.RGBA_BPTC_Format ? THREE.RED_GREEN_RGTC2_Format : fmt;
  Object.assign(t, { isCompressedTexture: true, format: target, generateMipmaps: false,
    mipmaps: Array.from({ length: levels }, (_, m) => ({ width: width >> m, height: height >> m, data: new Uint8Array() })) });
  t.source.dataReady = false;
  const tmp = new THREE.DataTexture(null, width, height);
  let out: ReturnType<typeof writer> | undefined;
  let source = forged?.texture;
  try {
    renderer.initTexture(t);
    out = writer(device, gpuTexture(renderer, t), cutout ? t.userData.alphaScales : undefined, pair);
    tmp.colorSpace = t.colorSpace;
    tmp.source.dataReady = false;
    tmp.generateMipmaps = true;
    tmp.needsUpdate = true;
    renderer.initTexture(tmp);
    const staging = gpuTexture(renderer, tmp);
    for (let z = 0; z < depth; z++) {
      if (forged && z !== forged.skip) {
        const enc = device.createCommandEncoder();
        enc.copyTextureToTexture({ texture: forged.texture, origin: [0, 0, z] }, { texture: staging }, [width, height, 1]);
        device.queue.submit([enc.finish()]);
      } else {
        const bytes = layers?.[z].px ?? pixels;
        device.queue.writeTexture({ texture: staging }, bytes,
          { offset: layers ? 0 : z * width * height * 4, bytesPerRow: width * 4 }, [width, height]);
        if (layers && bytes.buffer !== layers[z + 1]?.px.buffer) release(bytes);
      }
      // Queue submissions keep their own references. No CPU fence is needed.
      if (source && z === depth - (forged?.skip === depth - 1 ? 2 : 1)) {
        source.destroy();
        source = undefined;
      }
      if (z === depth - 1) release(pixels);
      (renderer.backend as unknown as { generateMipmaps(t: THREE.Texture): void }).generateMipmaps(tmp);
      out.layer(staging, z, 0);
    }
  } finally {
    tmp.dispose();
    out?.close();
    source?.destroy();
    release(pixels);
    layers?.forEach(l => release(l.px));
  }
  return true;
}

/** Height is used for parallax, so preserve red exactly. The remaining
 * channels contain unused roughness and a constant alpha. */
export function redOnly(t: THREE.DataTexture) {
  const { width, height, data } = t.image;
  if (!(data instanceof Uint8Array)) return;
  const red = new Uint8Array(width * height);
  for (let i = 0; i < red.length; i++) red[i] = data[4 * i];
  release(data);
  t.image.data = red;
  t.format = THREE.RedFormat;
}
