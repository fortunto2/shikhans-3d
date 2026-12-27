// Follow the broad survey gradient to a common contour. A coarse polar
// field keeps the metre-scale carved shelves from turning a run sideways.
// Store the angular correction, so interpolation across north is continuous.
import { DETAIL, HILL } from '../valley.ts';

export const sectors = 64, rings = 17, step = 32;
const tau = 2 * Math.PI;
const field: { x: number; y: number }[] = [];
export function flowField() {
  if (field.length) return field;
  const { h, n, step: cell } = HILL;
  const at = (x: number, z: number) =>
    h[(Math.round(z / cell) + (n >> 1)) * n + Math.round(x / cell) + (n >> 1)] / 64;
  for (let j = 0; j < rings; j++) for (let i = 0; i < sectors; i++) {
    const angle = i * tau / sectors, r = (j + 1) * step;
    let x = r * Math.cos(angle), z = r * Math.sin(angle);
    const y = at(x, z);
    // Integrate towards the middle of the face from either end. Limit
    // drift on the flat summit and in the small basins below the hill.
    for (let k = 0; k < 12; k++) {
      const d = Math.hypot(x, z), move = Math.max(-16, Math.min(16, 192 - d));
      if (Math.abs(move) < 1) break;
      const gx = at(x - 28, z) - at(x + 28, z), gz = at(x, z - 28) - at(x, z + 28);
      const cross = (gz * x - gx * z) / d / Math.max(24, Math.hypot(gx, gz));
      const a = Math.atan2(z, x) + move * cross * 0.68 / d;
      x = (d + move) * Math.cos(a);
      z = (d + move) * Math.sin(a);
    }
    const delta = Math.atan2(z, x) - angle;
    field.push({ x: Math.sin(delta), y });
  }
  return field;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** Coordinates relative to Toratau, including when reached from another hill. */
export function ribAt(x: number, z: number, salt: number) {
  const r = Math.hypot(x, z);
  if (!DETAIL.d.length || r >= rings * step) return 1;
  const f = flowField(), angle = Math.atan2(z, x), u = (angle / tau + 1) * sectors;
  const v = Math.max(0, r / step - 1), i = Math.floor(u), j = Math.floor(v);
  const sample = (c: 'x' | 'y') => {
    const row = (k: number) => f[k * sectors + i % sectors][c] * (1 - (u - i))
      + f[k * sectors + (i + 1) % sectors][c] * (u - i);
    return row(j) * (1 - (v - j)) + row(j + 1) * (v - j);
  };
  const a = angle + sample('x'), y = sample('y'), seed = salt % 997;
  const bend = 0.9 * Math.sin(0.043 * r + 17 * a) + 0.4 * Math.sin(0.093 * r - 41 * a);
  const wave = 0.7 * Math.sin(46 * a + bend + 1.45 * Math.sin(13 * a + seed) + seed)
    + 0.53 * Math.sin(19 * a + 0.017 * r) + 0.46 * Math.sin(9 * a - 0.009 * r)
    + 0.32 * Math.sin(83 * a + 0.031 * r + bend);
  const mask = clamp(0.61 + wave * 0.58) * clamp((y - 111 + wave * 15) / 60) * clamp((296 - y) / 15);
  return mask + (1 - mask) * clamp((r - 460) / 84);
}
