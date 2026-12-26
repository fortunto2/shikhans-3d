// The autumn levels on the CPU (src/autumn.ts has the shader side): which stands are green, yellow or red, and how a
// level rides in a tree's wind phase. Plain TypeScript: the planting workers use it too.
import { fbm, mulberry32 } from './noise.ts';

export const STEPS = 7.5; // levels per unit of a
export const TAU = Math.PI * 2;

const standNoise = (x: number, z: number): number => fbm(x / 240 + 41.3, z / 240 - 13.7, 3);
let ranks: number[] | null = null; // the stand noise's distribution, sampled once (its value -> its rank 0..1)
const rankOf = (v: number): number => {
  if (!ranks) {
    const rnd = mulberry32(5);
    ranks = Array.from({ length: 4096 }, () => standNoise((rnd() - 0.5) * 16000, (rnd() - 0.5) * 16000)).sort((a, b) => a - b);
  }
  let lo = 0, hi = ranks.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (ranks[m] < v) lo = m + 1; else hi = m; }
  return lo / ranks.length;
};

// Cache a 32 m lattice per worker. Tags let tiles arrive in any order,
// including across the negative axes, without allocating a valley-sized map.
const tags = new Float64Array(64 * 64).fill(NaN), values = new Float32Array(tags.length);
function sample(i: number, j: number): number {
  const slot = (i & 63) + ((j & 63) << 6), key = i + j * 1048576;
  if (tags[slot] !== key) {
    tags[slot] = key;
    values[slot] = rankOf(standNoise(i * 32, j * 32));
  }
  return values[slot];
}
function standRank(x: number, z: number): number {
  const u = x / 32, v = z / 32, i = Math.floor(u), j = Math.floor(v);
  const a = sample(i, j), b = sample(i, j + 1);
  const top = a + (sample(i + 1, j) - a) * (u - i);
  return top + (b + (sample(i + 1, j + 1) - b) * (u - i) - top) * (v - j);
}

/** Peak colour by stand and species. A cool stand turns first, with stragglers in every crown group. */
export function autumnAt(x: number, z: number, jitter: number, name = ''): number {
  const r = standRank(x, z) + (jitter - 0.5) * 0.42;
  if (name === 'Oak Stand' || name === 'Oak Open') return r < 0.61 ? 0 : 1.26 + jitter * 0.22;
  if (name === 'Aspen Tall') return r < 0.32 ? 0 : 1.1 + Math.min(0.65, (r - 0.32) * 0.84);
  if (name === 'Maple Norway') return r < 0.38 ? 0 : r > 0.77 ? 1.95 : 1.15 + jitter * 0.26;
  const late = name === 'Willow River' || name === 'Bush Willow' || name === 'Bush Hazel';
  if (r < (late ? 0.52 : 0.3)) return 0;
  return Math.min(1.12, 0.45 + 0.7 * r + 0.18 * jitter);
}

/** The wind phase carrying level `a`. */
export const withAutumn = (phase: number, a: number): number => phase + TAU * Math.round(a * STEPS);
/** The level a tree's wind phase carries (CPU). */
export const autumnOfPhase = (w: number): number => Math.floor(w / TAU) / STEPS;
/** Conifers' fall: a thick mat of needles (the user: "brown/red fir leaves as a thick layer, like real life"). */
export const NEEDLES = 1.3;
/** How much of a tree's leaves lie under it: green 0.2, yellow 0.6, red 1. */
export const fallOf = (a: number): number => 0.2 + 0.4 * a;
