import * as THREE from 'three/webgpu';
import type { FloorMaps } from '../ground/floor.ts';
import { gpuBackend } from '../three-gaps.ts';
import { release } from '../free-memory.ts';
import { format, redOnly, stack } from './encode.ts';

/** A leaf key is used inside fract() for its tint, so keep every bit.
 * Keep the parallax reads on one texture. Sample the normals only once,
 * after tracing the relief, sharing the soil sampler with the leaf layers. */
function bcSlopes(renderer: THREE.WebGPURenderer, maps: FloorMaps) {
  const { width, height, depth, data } = maps.leaves.image;
  const soil = maps.normal.image.data;
  if (!(data instanceof Uint8Array && soil instanceof Uint8Array)) return;
  const keys = new Uint8Array(data.length / 2);
  for (let i = 0; i < data.length; i += 4) {
    keys[i / 2] = data[i];
    keys[i / 2 + 1] = data[i + 3];
    data[i] = data[i + 1];
    data[i + 1] = data[i + 2];
  }
  const slopes = new THREE.DataArrayTexture(new Uint8Array(0), width, height, depth + 1);
  slopes.wrapS = slopes.wrapT = THREE.RepeatWrapping;
  slopes.magFilter = THREE.LinearFilter;
  slopes.minFilter = THREE.LinearMipmapLinearFilter;
  slopes.needsUpdate = true;
  const size = width * height * 4;
  const layers = [{ px: soil }, ...Array.from({ length: depth }, (_, i) => ({
    px: data.subarray(i * size, (i + 1) * size)
  }))];
  stack(renderer, slopes, { layers, pair: true });
  maps.slopes = slopes;
  maps.leaves.image.data = keys;
  maps.leaves.format = THREE.RGFormat;
}

export function squeezeFloor(renderer: THREE.WebGPURenderer, maps: FloorMaps) {
  const fmt = format(gpuBackend(renderer).device);
  if (!fmt) return;
  stack(renderer, maps.map);
  if (fmt === THREE.RGBA_BPTC_Format) bcSlopes(renderer, maps);
  else stack(renderer, maps.normal, { pair: true });
  redOnly(maps.height);
  for (const t of [maps.height, maps.leaves]) {
    try {
      renderer.initTexture(t);
    } finally {
      release(t.image.data);
    }
  }
}
