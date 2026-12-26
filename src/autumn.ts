// Autumn: broadleaf trees and bushes turn green, yellow or red, in stands (noise) with each tree a little off its
// stand, and the leaves under them match: more of them the further they've turned (`?autumn=` scales it, 0 = summer).
// A tree's level a (0 green, 1 yellow, 2 red) travels in its wind phase (instance b.w) as whole turns: phase + 2 pi L,
// a = L / STEPS, so the wind's sines don't change and the instance buffers keep their size.
import { uniform, float, vec3, mix, clamp, dot } from 'three/tsl';
import { STEPS, TAU } from './autumn-cpu.ts';
import type { Float, Vec3 } from './types.ts';

const STORE = 'toratau.autumn';
function initialSeason(): number {
  const q = new URLSearchParams(location.search);
  if (q.has('autumn')) {
    const value = Number(q.get('autumn'));
    return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
  }
  try { return localStorage.getItem(STORE) === '1' ? 1 : 0; }
  catch { return 0; }
}

export const AUTUMN = initialSeason();
export const season = uniform(AUTUMN);
let frame = 0;

export function setSeason(target: 0 | 1): void {
  const url = new URL(location.href);
  url.searchParams.set('autumn', String(target));
  history.replaceState(history.state, '', url);
  try { localStorage.setItem(STORE, String(target)); } catch { /* URL still works in private windows */ }

  cancelAnimationFrame(frame);
  const start = performance.now(), from = season.value;
  if (from === target) return;
  const step = (now: number): void => {
    const t = Math.max(0, Math.min(1, (now - start) / 2500));
    season.value = from + (target - from) * t * t * (3 - 2 * t);
    if (t < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}

export { withAutumn, autumnOfPhase, NEEDLES, fallOf } from './autumn-cpu.ts';

/** The same in a shader. */
export const autumnOf = (w: Float): Float => w.div(TAU).floor().div(STEPS).mul(season);

/** The maps store full fall in green and half the level in blue. */
export const fallenAt = (g: Float, b: Float): Float => g.sub(b.mul(0.8).mul(season.oneMinus())).max(0);

/**
 * Leaf colour turned to level `a` where `mask` is 1: towards yellow, then red, at the same luminance-ish (yellow a
 * little brighter, like the real thing). The impostors pass a mask of how green the texel is (their atlas has bark).
 */
export function autumnColour(rgb: Vec3, a: Float, mask: Float = float(1)): Vec3 {
  const lum = dot(rgb, vec3(0.3, 0.59, 0.11));
  const target = mix(vec3(1.76, 1.61, 0.14), vec3(2.04, 0.39, 0.13), clamp(a.sub(1), 0, 1)).mul(lum);
  return mix(rgb, target, clamp(a, 0, 1).mul(mask));
}
