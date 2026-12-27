import * as THREE from 'three/webgpu';
import { gpuBackend, gpuTexture } from '../three-gaps.ts';
import { format, writer } from './encode.ts';

/** Precompile samples the final texture. The half-float bake and coverage
 * readback continue to use the original render target until submitted. */
export function prepareAtlas(renderer: THREE.WebGPURenderer, atlas: {
  renderTarget: THREE.RenderTarget; texture: THREE.Texture;
  normalsTarget: THREE.RenderTarget; normals: THREE.Texture;
}) {
  const { device } = gpuBackend(renderer), fmt = format(device);
  if (!fmt) return () => {};
  const rt = atlas.renderTarget;
  const levels = 1 + Math.floor(Math.log2(Math.max(rt.width, rt.height)));
  const mips = Array.from({ length: levels }, (_, i) => ({
    width: Math.max(1, rt.width >> i), height: Math.max(1, rt.height >> i), data: new Uint8Array()
  }));
  const colour = new THREE.CompressedTexture(mips, rt.width, rt.height, fmt);
  colour.source.dataReady = false;
  colour.minFilter = THREE.LinearMipmapLinearFilter;
  colour.needsUpdate = true;
  renderer.initTexture(colour);
  atlas.texture = colour;
  const normals = device.createTexture({
    label: 'impostor signed normals', format: 'rgba8snorm', mipLevelCount: levels,
    size: [rt.width, rt.height], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
  });
  const texture = new THREE.ExternalTexture(normals);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.addEventListener('dispose', () => normals.destroy());
  atlas.normals = texture;
  function convert(source: THREE.RenderTarget, into: GPUTexture) {
    const out = writer(device, into);
    try {
      out.layer(gpuTexture(renderer, source.texture), 0);
    } finally {
      out.close();
    }
  }
  return () => {
    try {
      try {
        convert(rt, gpuTexture(renderer, colour));
      } finally {
        rt.dispose();
      }
      convert(atlas.normalsTarget, normals);
    } finally {
      atlas.normalsTarget.dispose();
    }
  };
}
