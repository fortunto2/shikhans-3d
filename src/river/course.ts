// Survey centres and approximate radii (the 43 m sample at z=-218 spans about 90 m in COVER).
// All bank heights, bed depths and deposits are invented. Positive distance means dry land.
import { hill } from '../hill.ts';
export const STEP = 5;
// The sparse 5 m atlas includes a lookup table followed by 33x33 texel blocks.
export const W = 1440, H = 5472, SIDE = 1024, ROWS = H / 32;
export let X = -7400, Z = -23700;
export function setBox() { X = -7400 - hill.at[0]; Z = -23700 - hill.at[1]; }
setBox();
export const course: { x: number; z: number; radius: number; level: number; dx: number; dz: number; turn: number }[] = [];
export let pixels = new Uint8Array(0);
const clamp = (x: number) => Math.max(0, Math.min(1, x));
function ease(x: number) { const a = clamp(x); return a * a * (3 - 2 * a); }

export function makeCourse(bytes: ArrayBuffer, height: (x: number, z: number) => number) {
  const data: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!data || typeof data !== 'object' || !('points' in data) || !Array.isArray(data.points)
    || data.points.length < 3 || !data.points.every(p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) && p[2] > 0))
    throw new Error('Invalid valley river survey');
  const points: number[][] = data.points.map(([x,z,r]) => [x - hill.at[0], z - hill.at[1], r]);
  const levels = points.map(([x, z]) => height(x, z));
  let last = Infinity;
  const median = levels.map((_, i) => {
    const a = levels.slice(Math.max(0, i - 6), i + 7).sort((a, b) => a - b);
    return last = Math.min(last, a[a.length >> 1]);
  });
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))];
  for (let i = 0; i < points.length; i++) {
    const [x, z, r] = at(i), a = at(i - 2), b = at(i + 2), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
    const l = at(i - 7), h = at(i + 5);
    const turn = (dx * (h[1] + l[1] - 2 * z) - dz * (h[0] + l[0] - 2 * x)) / 58;
    const radius = (at(i - 1)[2] + 2 * r + at(i + 1)[2]) / 4;
    const level = median.slice(Math.max(0, i - 4), i + 5).reduce((a, b) => a + b) / Math.min(9, i + 5, points.length - i + 4);
    course.push({ x, z, radius, level, dx, dz, turn });
  }
}

export function receive(b: ArrayBuffer) { pixels = new Uint8Array(b); }
export function bank(x: number, z: number) {
  if (x < X || x > X + (W - 2) * STEP || z < Z || z > Z + (H - 2) * STEP || !pixels.length) return;
  const u = (x - X) / STEP, v = (z - Z) / STEP, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
  const key = ((j >> 5) * SIDE + (i >> 5)) * 4;
  const o = ((ROWS + pixels[key + 1] * 33 + (j & 31)) * SIDE + pixels[key] * 33 + (i & 31)) * 4;
  if (pixels[o] === 255 && pixels[o + 4] === 255 && pixels[o + SIDE * 4] === 255 && pixels[o + SIDE * 4 + 4] === 255) return;
  const read = (c: number) => {
    const k = o + c, l = k + SIDE * 4;
    return (pixels[k] * (1 - f) + pixels[k + 4] * f) * (1 - g) + (pixels[l] * (1 - f) + pixels[l + 4] * f) * g;
  };
  x += hill.at[0]; z += hill.at[1];
  const wave = .37 * Math.sin(.58 * x + .73 * z) + .115 * Math.sin(2.16 * x - 1.62 * z) + .043 * Math.sin(4.17 * x + 5.42 * z);
  return { d: read(0) * .2 - 20 + wave, cut: read(1) / 255, level: (read(2) * 256 + read(3)) / 1024 };
}
export function carved(x: number, z: number, y: number) {
  const b = bank(x, z);
  if (!b) return y;
  const { d, cut, level } = b;
  const h = level + Math.max(-2.7, Math.min(d * .085, 1.2) * (1 - cut) + cut * (2.15 * ease((d - .3) / 1.35) + Math.min(.16, d * .43)));
  return h + (y - h) * ease((d - 13) / 16);
}
