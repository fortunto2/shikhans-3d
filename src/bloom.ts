import { float, vec4, int, mix, smoothstep, uniformArray, select } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { season } from './autumn.ts';
import { SALT } from './seed.ts';
import { noiseAt, noiseSlope } from './noise-map.ts';
import { colonyKind } from './ground-map.ts';
import type { Float, Vec2, Vec4 } from './types.ts';

import { plants as ALL, slots, habit, BELL, colonies } from './colonies.ts';
export { VETCH, DAISY } from './colonies.ts';
const v4 = (x: number[]) => new THREE.Vector4(...x);
export const petals = uniformArray<'vec4'>(ALL.map((s) => v4([...s.petal, s.form])), 'vec4'); // (rgb, form)
export const hearts = uniformArray<'vec4'>(ALL.map((s) => v4([...s.heart, s.floret])), 'vec4'); // (rgb, half a floret)
export const shapes = uniformArray<'vec4'>(ALL.map((s) => v4([...s.tall, ...s.head])), 'vec4'); // (shortest, tallest, the head's radius, its length)

// Keep the same warped footprint for heads and distant colour.
const warpAt = (p: Vec2, level?: number) => noiseSlope(p.mul(.07).add(5), level).yz;
const pairs = uniformArray<'vec4'>(slots.map(row => v4(row.map(id => id + habit[id]))), 'vec4');
/** Where a colony stands thick, 0..1. */
export const colonyAt = (p: Vec2, level?: number) => smoothstep(0.24, 0.45,
  noiseAt(p.mul(0.082).add(23 + (SALT & 63)), level).add(noiseAt(p.mul(0.42).add(11), level).mul(0.22)));
const vergeStart = colonies.foot.length, vergeEnd = vergeStart + colonies.verge.length;
const crest = slots.length - colonies.summit.length;
/** Independent jitter blends survey boundaries without biasing the species draw. */
export const standAt = (p: Vec2, leaf: Vec2, jitter: Float, own: Float, stony: Float, patch: Float, bloom: Float, colony: Float) => {
  const slot = colonyKind(p, warpAt(p, 0), jitter.sub(.5).mul(1.6)).toVar();
  const pair = pairs.element(int(slot));
  const choices = select(stony.greaterThan(.5), pair.yw, pair.xz).toVar();
  const first = own.lessThan(patch.mul(.18).add(.5));
  const pick = select(first, choices.x, choices.y).toVar();
  // Bells have one potential root per m² across all rings, amid companions.
  const eligible = leaf.mod(5).equal(2).all();
  const swap = pick.floor().equal(BELL).and(eligible.not());
  const plant = select(swap, select(first, choices.y, choices.x), pick).toVar();
  const edge = slot.greaterThanEqual(vergeStart).and(slot.lessThan(vergeEnd));
  const minimum = select(edge, float(.2), float(.105)).mul(season.mul(-.94).add(1));
  const group = plant.fract(), drift = bloom.mul(mix(.35, 1, colony));
  // Keep summit bedstraw sparse even where it is the only turf companion.
  const thin = slot.greaterThanEqual(crest).and(stony.lessThanEqual(.5)).and(plant.floor().notEqual(BELL));
  const density = minimum.mul(group.mul(-.45).add(1)).add(group.mul(.52).mul(drift));
  return { plant, density: density.min(.4).mul(select(thin, float(.26), float(1))) };
};
/** How thick the flowers stand at `p`: 0.04 (a grassy place) .. 1 (a flowery one). */
export const bloomAt = (p: Vec2, level?: number, patch = colonyAt(p, level)): Float => {
  const field = noiseAt(p.mul(0.029).add(13), level).mul(0.75).add(noiseAt(p.mul(0.13).add(91), level).mul(0.35));
  return mix(smoothstep(-0.3, 0.36, field).mul(0.36).add(0.04), 1, patch).mul(season.mul(-0.94).add(1));
};
// Distant turf only. Let the neutral grass show between drifts.
const washes = uniformArray<'vec4'>(slots.map(([a,,b]) => v4([...ALL[a].petal.map((v,i) => a === BELL ? ALL[b].petal[i] : b === BELL ? v : .5*(v + ALL[b].petal[i])), 1])), 'vec4');
export const bloomTint = (p: Vec2, grain: Float, level?: number): Vec4 => {
  const patch = colonyAt(p, level);
  const tint = washes.element(int(colonyKind(p, warpAt(p, level)))).rgb;
  return vec4(tint.mul(.85), bloomAt(p, level, patch).mul(mix(.05, smoothstep(-.18, .3, grain).mul(.18), patch)));
};
