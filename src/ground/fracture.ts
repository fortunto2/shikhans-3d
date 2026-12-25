// A broken bed with four broad joints and four knocked-off corners.
// Rings share vertices across all faces, including the worn cap bevels.
import { Vector3 as V } from 'three/webgpu';
import { mulberry32 } from '../noise.ts';
import { SALT } from '../seed.ts';

export function fracture(index: number, fine = false, salt = SALT) {
  const rnd = mulberry32(salt ^ Math.imul(index + 1, 730201));
  const tilt = () => rnd() - 0.5;
  const round = [1, 4, 9, 11].includes(index), plate = index >= 5 && index <= 7;
  const stretch = new V(0.51, plate ? 0.24 : round ? 0.345 : 0.29, 0.35 + rnd() * 0.08);
  const position: number[] = [], facing: number[] = [], indices: number[] = [];
  let radius = 0, top = 0;
  const dip = tilt() * 0.23, rake = tilt() * 0.24;
  const corners = Array.from({ length: 8 }, () => (round ? 0.39 : 0.54) + tilt() * 0.32);
  // Small chips have one equator instead of two shoulders.
  const last = [0, 2, 3].includes(index) ? 2 : 3;
  const taper = tilt() * .29, shear = tilt() * .25;
  for (let row = 0; row <= last; row++) {
    const cap = row === 0 || row === last, sign = row < 2 ? -1 : 1;
    for (let j = 0; j < 8; j++) {
      const a = Math.floor(j / 2) * Math.PI / 2, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a));
      const t = (j % 2 ? 1 : -1) * corners[j];
      const bevel = cap ? (round ? 0.68 : last === 2 ? 0.73 : 0.79) + tilt() * .12 : 1;
      const lift = cap ? sign : last === 2 ? 0 : sign * .58;
      const x = (c - s * t) * bevel * (1 + taper * lift) + tilt() * 0.09;
      const z = (s + c * t) * bevel + tilt() * 0.09 + shear * lift;
      const y = sign * (cap ? 1 : (last === 2 ? 0 : round ? 0.49 : 0.63) + tilt() * 0.24) + dip * x + rake * z;
      const v = new V(x, y, z).multiply(stretch);
      const k = cap ? 1.3 : round ? 0.19 : 0.085;
      const n = new V(c - s * t * 0.6 - dip * sign * k, sign * k, s + c * t * 0.6 - rake * sign * k).divide(stretch).normalize();
      radius = Math.max(radius, v.length());
      top = Math.max(top, v.y);
      position.push(v.x, v.y, v.z, cap ? 0.25 : 0.8);
      facing.push(n.x, n.y, n.z, 0);
      if (row) {
        const b = row * 8 + j, d = row * 8 + (j + 1) % 8;
        indices.push(b - 8, b, d, b - 8, d, d - 8);
      }
    }
  }
  for (const sign of [-1, 1]) {
    const centre = position.length / 4, start = sign < 0 ? 0 : last * 8;
    top = Math.max(top, stretch.y * 1.04);
    position.push(0, sign * stretch.y * 1.04, 0, 0);
    facing.push(-dip * sign, sign, -rake * sign, 0);
    for (let j = 0; j < 8; j++) {
      const a = start + j, b = start + (j + 1) % 8;
      if (sign > 0) indices.push(centre, b, a);
      else indices.push(centre, a, b);
    }
  }

  // Refine each triangle once. Morph the new vertices onto the parent
  // triangle before swapping index sets so even a sky edge stays continuous.
  const offset: number[] = new Array(position.length / 4 * 3).fill(0);
  if (fine) {
    const parents = indices.splice(0);
    const mids = new Map<number, number>();
    function mid(a: number, b: number) {
      const key = Math.min(a, b) * 65536 + Math.max(a, b);
      const known = mids.get(key);
      if (known !== undefined) return known;
      const i = position.length / 4;
      mids.set(key, i);
      const point = new V().fromArray(position, a * 4).lerp(new V().fromArray(position, b * 4), 0.5);
      const n = new V().fromArray(facing, a * 4).lerp(new V().fromArray(facing, b * 4), 0.5);
      const { x, y, z } = point;
      const ridge = Math.abs(Math.sin(21 * x + 13 * y) * Math.cos(23 * z - 4 * x));
      const bite = 0.014 - ridge * 0.052;
      position.push(x, y, z, (position[4 * a + 3] + position[4 * b + 3]) * 0.5);
      facing.push(n.x, n.y, n.z, 0);
      offset.push(x * bite, y * bite, z * bite);
      return i;
    }
    for (let i = 0; i < parents.length; i += 3) {
      const a = parents[i], b = parents[i + 1], c = parents[i + 2];
      const u = mid(a, b), v = mid(b, c), w = mid(c, a);
      indices.push(a, u, w, u, b, v, w, v, c, u, v, w);
    }
  }
  return { offset, radius, top, position, facing, indices };
}
