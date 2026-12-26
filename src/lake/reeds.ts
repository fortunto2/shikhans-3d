import { float, mix, smoothstep, vec3 } from 'three/tsl';
import type { Float, Vec3 } from '../types.ts';

// Use the meadow's own seeded stand field. Where the stock can get to
// the edge the sward is clipped; in the shallows only dense stands persist.
export function rushes(mask: Float, tall: Float) {
  const fringe = smoothstep(0.06, 0.29, mask).mul(float(1).sub(smoothstep(0.57, 0.69, mask)));
  const reed = fringe.mul(tall).toVar();
  const cropped = fringe.mul(float(1).sub(tall));
  return {
    reed,
    density: (dry: Float) => dry.mul(float(1).sub(cropped.mul(0.72))).max(reed.mul(0.78)),
    stalk: (h: Float, age: Float, growth: Float) => mix(h.mul(float(1).sub(cropped.mul(0.72))), mix(0.73, 1.39, age).mul(growth), reed),
    colour: (tip: Vec3, age: Float) => mix(tip, mix(vec3(0.11, 0.21, 0.047), vec3(0.39, 0.41, 0.12), age), reed.mul(0.8)),
  };
}
