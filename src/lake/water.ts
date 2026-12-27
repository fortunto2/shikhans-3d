import { limeWater } from './chalk.ts';
import { trampled } from './ford.ts';
// Minor waters live on the levelled terrain. The mask is a fractional
// cover over a 10 m cell, so a tenth of the transition is about a metre.
import { float, fwidth, mix, smoothstep, time, vec2, vec3 } from 'three/tsl';
import { noiseAt, noiseSlope } from '../noise-map.ts';
import { SALT } from '../seed.ts';
import type { Float, Vec2, Vec3 } from '../types.ts';

export function waterOf(p: Vec2, mask: Float, distance: Float, wet: Float) {
  const q = p.add(vec2(SALT & 127, (SALT >>> 8) & 127));
  const eligible = smoothstep(12, 25, distance);
  const churn = noiseAt(q.mul(4.1)).toVar();
  const edge = mask.add(noiseAt(q.mul(0.11)).mul(0.114))
    .add(noiseAt(q.mul(0.74)).mul(0.036)).add(churn.mul(0.009)).toVar();
  // The waterline is sharper than the belt of saturated soil above it.
  const aa = fwidth(edge).mul(0.55).clamp(0.006, 0.12);
  wet.assign(eligible.mul(smoothstep(aa.negate(), aa, edge.sub(0.5))));
  const hoof = trampled(p, churn);
  const mud = smoothstep(0.17, 0.49, edge).max(hoof).mul(eligible);
  const clay = mix(vec3(0.19, 0.123, 0.065), vec3(0.044, 0.038, 0.021), smoothstep(0, 0.51, edge))
    .mul(churn.mul(0.54).add(1));
  const silt = mix(vec3(0.073, 0.062, 0.027), vec3(0.009, 0.017, 0.014), smoothstep(0.49, 0.95, edge));
  // Ground limestone in the quarry: a grey shore, and a pale green water one does not see far into.
  const chalk = limeWater(p).toVar(), deep = smoothstep(0.49, 1.02, mask.add(noiseAt(q.mul(0.031)).mul(0.16)));
  const flour = mix(vec3(0.41, 0.38, 0.31), vec3(0.2, 0.188, 0.142), smoothstep(0, 0.51, edge)).mul(churn.mul(0.24).add(1));
  const milk = mix(vec3(0.235, 0.232, 0.165), vec3(0.088, 0.122, 0.087), deep);
  return (ground: Vec3) => mix(mix(ground, mix(clay, flour, chalk), mud), mix(silt, milk, chalk), wet);
}

export function ripple(p: Vec2): Vec3 {
  const patch = smoothstep(-0.1, 0.43, noiseAt(p.mul(vec2(0.035, 0.091)).add(time.mul(0.032))));
  const q = p.add(vec2(time.mul(0.22), time.mul(0.11)));
  const capillary = noiseSlope(q.mul(vec2(2.3, 5.8))).yz;
  const swell = noiseSlope(q.mul(vec2(0.45, 1.4))).yz;
  const n = capillary.mul(0.48).add(swell).mul(patch.mul(0.009).add(0.002)).mul(vec2(0.55, 1));
  return vec3(n.x, 1, n.y).normalize();
}
