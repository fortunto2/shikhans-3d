import * as THREE from 'three/webgpu';
import { texture } from 'three/tsl';
import { SALT } from '../seed.ts';
import { mulberry32 } from '../noise.ts';
import type { Vec2 } from '../types.ts';

// Sum periodic capillary waves once. Their analytical slopes stay correlated in
// both directions, so a crest has a bright shoulder and a dark reverse.
const N = 256;
function slopeTile() {
  const rand = mulberry32(2317 ^ SALT), data = new Uint8Array(N * N * 4);
  const sx = new Float32Array(N * N), sz = new Float32Array(N * N);
  const wave = Float32Array.from({ length: N }, (_, i) => Math.sin(i * 2 * Math.PI / N));
  for (let j = 0; j < 33; j++) {
    const dx = Math.round((rand() - .5) * 39), dz = Math.round(6 + rand() * 34);
    const phase = Math.floor(rand() * N), a = 29 / Math.hypot(dx, dz);
    for (let z = 0, i = 0; z < N; z++) for (let x = 0; x < N; x++, i++) {
      const slope = a * wave[(x * dx + z * dz + phase) & 255];
      sx[i] += dx * slope;
      sz[i] += dz * slope;
    }
  }
  for (let i = 0; i < sx.length; i++) {
    data[i * 4] = Math.min(255, Math.max(0, 128 + sx[i]));
    data[i * 4 + 1] = Math.min(255, Math.max(0, 128 + sz[i]));
    data[i * 4 + 3] = 255;
  }
  const tile = new THREE.DataTexture(data, N, N);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.magFilter = THREE.LinearFilter;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.generateMipmaps = tile.needsUpdate = true;
  return tile;
}
const slopes = slopeTile();
export const ripple = (p: Vec2) => texture(slopes, p.div(9)).xy.sub(128 / 255);
