// Periodic Worley F1 noise for cauliflower lobes. Only the erosion repeats,
// not the larger weather field. Hardware trilinear filtering rounds the tips.
import { Data3DTexture, LinearFilter, RedFormat, RepeatWrapping } from 'three/webgpu';
import { texture3D, float } from 'three/tsl';
import { mulberry32 } from '../noise.ts';
import { SALT } from '../seed.ts';
import type { Vec3 } from '../types.ts';

function bake() {
  const size = 32, bytes = new Uint8Array(size ** 3);
  const cells = 8, scale = size / cells;
  const random = mulberry32(SALT ^ 782);
  // Splat each centre into a small neighbourhood, wrapping texture edges.
  const wrap = (i: number) => i & (size - 1);
  const radius = 4;
  for (let z = 0; z < size; z += scale) for (let y = 0; y < size; y += scale) for (let x = 0; x < size; x += scale) {
    const cx = x + scale * random(), cy = y + scale * random(), cz = z + scale * random();
    for (let k = Math.ceil(cz - radius); k <= cz + radius; k++) {
      for (let j = Math.ceil(cy - radius); j <= cy + radius; j++) {
        const row = size * (wrap(j) + size * wrap(k));
        const d = (k - cz) ** 2 + (j - cy) ** 2;
        for (let i = Math.ceil(cx - radius); i <= cx + radius; i++) {
          const index = row + wrap(i);
          const value = 255 * (1 - Math.sqrt(d + (i - cx) ** 2) / radius);
          bytes[index] = Math.max(bytes[index], value);
        }
      }
    }
  }
  const tile = new Data3DTexture(bytes, size, size, size);
  tile.format = RedFormat;
  tile.wrapS = tile.wrapT = tile.wrapR = RepeatWrapping;
  tile.minFilter = tile.magFilter = LinearFilter;
  tile.needsUpdate = true;
  return tile;
}
const tile = bake();
export const lobes = (p: Vec3) => texture3D(tile, p).level(float(0)).r.sub(0.465);
