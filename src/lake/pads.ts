import { cos, float, mix, select, sin, smoothstep, vec3 } from 'three/tsl';
import type { Float, Vec3, Vec4 } from '../types.ts';

// Colonies in sheltered shallows. Reuse the flower grids and their
// independent thinning instead of submitting a second patch system.
export function pads(water: Float, damp: Float, patch: Float, dist: Float) {
  return smoothstep(0.61, 0.74, water).mul(float(1).sub(smoothstep(0.86, 0.99, water)))
    .mul(smoothstep(-0.18, 0.28, damp)).mul(smoothstep(0.10, 0.34, patch))
    .mul(float(1).sub(smoothstep(19, 30, dist))).mul(0.53);
}

// Fold each floret quad into one sector of a split disc. Leave a narrow
// notch where the petiole meets the leaf and turn the free rim upward.
export function pad(fl: Vec4, count: number, seed: Float, age: Float, local: Vec3, tint: Vec3) {
  const close = count >= 12;
  const side = close ? fl.z : fl.z.sub(fl.w).sign();
  const rim = close ? fl.w : fl.z.add(fl.w).sign();
  const u = fl.y.add(side.mul(0.5 / count));
  const a = u.mul(5.94).add(seed.mul(6.283));
  const r = rim.add(1).mul(0.5).mul(mix(0.067, 0.158, age)).mul(select(fl.x.equal(2), float(1), float(0)));
  local.assign(vec3(cos(a).mul(r), r.mul(0.046).add(seed.mul(0.009)).add(0.034), sin(a).mul(r).mul(0.91)));
  tint.assign(mix(vec3(0.056, 0.139, 0.031), vec3(0.225, 0.325, 0.073), seed)
    .mul(r.mul(2.2).add(0.76)).mul(cos(fl.y.mul(41)).mul(0.086).add(1)));
}
