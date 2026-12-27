// Smooth noise (-1..1, a hill or a hollow about every unit) read from a tile instead of computed: a dozen Perlin noises for
// every pixel of the ground were the dearest part of the frame.
import * as THREE from 'three/webgpu';
import { float, texture, vec3 } from 'three/tsl';
import type { Float, Vec2, Vec3 } from './types.ts';
import { mulberry32 } from './noise.ts';

const CELLS = 64, SIDE = 512; // the tile: cells a side, texels a side
const tile = ((): THREE.DataTexture => {
  const rnd = mulberry32(7), gx = new Float32Array(CELLS * CELLS), gz = new Float32Array(CELLS * CELLS), px = new Uint8Array(SIDE * SIDE * 4);
  for (let i = 0; i < gx.length; i++) {
    const a = rnd() * Math.PI * 2;
    gx[i] = Math.cos(a);
    gz[i] = Math.sin(a);
  }
  const field = new Float32Array(SIDE * SIDE), s = CELLS / SIDE, fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  for (let j = 0, k = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++, k++) {
      const x = i * s, z = j * s, x0 = Math.floor(x), z0 = Math.floor(z), f = x - x0, t = z - z0, u = fade(f), v = fade(t);
      const dot = (a: number, b: number): number => {
        const q = ((z0 + b) % CELLS) * CELLS + ((x0 + a) % CELLS);
        return gx[q] * (f - a) + gz[q] * (t - b);
      };
      const n = (dot(0, 0) * (1 - u) + dot(1, 0) * u) * (1 - v) + (dot(0, 1) * (1 - u) + dot(1, 1) * u) * v;
      field[k] = Math.min(1, Math.max(-1, n * 1.45));
    }
  // the noise, and how it rises along x and z (per cell, / 4): a bump for one read instead of three
  const at = (i: number, j: number): number => field[((j + SIDE) % SIDE) * SIDE + ((i + SIDE) % SIDE)], byte = (v: number): number => Math.round(Math.min(1, Math.max(-1, v)) * 127 + 128);
  for (let j = 0, k = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++, k += 4) {
      px[k] = byte(at(i, j));
      px[k + 1] = byte((at(i + 1, j) - at(i - 1, j)) / (8 * s));
      px[k + 2] = byte((at(i, j + 1) - at(i, j - 1)) / (8 * s));
      px[k + 3] = 255;
    }
  const m = new THREE.DataTexture(px, SIDE, SIDE);
  m.wrapS = m.wrapT = THREE.RepeatWrapping;
  m.magFilter = THREE.LinearFilter;
  m.minFilter = THREE.LinearMipmapLinearFilter;
  m.generateMipmaps = true;
  m.needsUpdate = true;
  return m;
})();
/** The noise at `p`; `level`: a mip level where there are no derivatives (compute, a branch). */
export function noiseAt(p: Vec2, level?: number | Float): Float {
  const t = texture(tile, p.div(CELLS));
  return (level === undefined ? t : t.level(typeof level === 'number' ? float(level) : level)).x.mul(255 / 127).sub(128 / 127);
}
/** The noise and its gradient per cell. Compute needs an explicit mip. */
export function noiseSlope(p: Vec2, level?: number): Vec3 {
  const t = texture(tile, p.div(CELLS));
  return (level === undefined ? t : t.level(float(level))).xyz.mul(255 / 127).sub(128 / 127).mul(vec3(1, 4, 4));
}
