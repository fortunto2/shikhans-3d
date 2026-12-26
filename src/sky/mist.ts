import { footprint, march, show } from './banks.ts';
import { rise } from './hours.ts';
// A shallow layer evaluated before the resolve, so every kind of geometry gets the same air.

import { mix, smoothstep, uniform, float, vec3 } from 'three/tsl';
import { noiseAt } from '../noise-map.ts';
import { groundNode } from '../ground-map.ts';
import { clearSky, EVENING, solar } from '../evening.ts';
import type { Vec3, Float } from '../types.ts';

export const airTime = uniform(0);
export function aerial(delta: Vec3, eye: Vec3, attenuation: Float): Vec3 {
  const end = delta.add(eye), distance = delta.length();
  const dir = delta.normalize(), facing = dir.dot(solar).max(0);
  const azimuth = dir.xz.add(1e-5).normalize().dot(solar.xz.normalize()).mul(0.5).add(0.5).clamp(0, 1);
  const drift = noiseAt(end.xz.add(airTime.mul(1.3)).mul(0.0028), 0);
  const river = groundNode(end.xz, 3).z;
  const low = smoothstep(8, 95, end.y.add(drift.mul(35))).oneMinus();
  // More condensation before direct light has warmed the valley. A second,
  // wider octave breaks the layer into long banks along low ground.
  const dawn = smoothstep(0.04, 0.235, solar.y).oneMinus();
  const bank = noiseAt(end.xz.mul(0.0013).add(airTime.mul(0.001)), 0).mul(0.42).add(0.58).smoothstep(0.4, 0.95); // (banks with clear ground between them)
  const mist = low.mul(EVENING).mul(river.mul(0.15).add(0.10).add(bank.mul(dawn).mul(rise.mul(0.29).add(0.23)))).mul(smoothstep(80, 1400, distance));
  // Two quadrature points along the path, avoiding a veil at cruising altitude.
  const layer = (t: number) => mix(eye.y, end.y, t).max(0).mul(-0.0035).exp();
  const haze = distance.mul(smoothstep(0.25, 0.8, solar.y).mul(0.000031).sub(0.000065)).exp().oneMinus().mul(layer(0.25).add(layer(0.75))).mul(0.5);
  const amount = haze.add(mist).mul(smoothstep(5000, 15000, distance).oneMinus()).min(0.75);
  const air = clearSky(float(0.22).sub(dawn.mul(0.065)).sub(rise.mul(0.038)), facing, azimuth);
  // A dense bank scatters every colour alike: it is paler than the haze that takes the sky's.
  const pale = vec3(1.05, 1, 0.94).mul(air.dot(vec3(0.2126, 0.7152, 0.0722)));
  const veil = mix(air, pale, mist.div(amount.max(1e-4)).clamp(0, 1).mul(dawn).mul(0.7));
  const bankLight = march(eye, delta).toVar();
  // The river sheet is unlit. Use the existing water mask to carry
  // the projected shadow across the channel without shading land twice.
  const shade = footprint(end).oneMinus().mul(show).mul(river).mul(low).mul(0.76);
  const through = bankLight.a.oneMinus();
  attenuation.assign(attenuation.add(amount).add(shade.mul(amount.oneMinus())).mul(through).add(bankLight.a));
  // Near sunrise the low bank sees warm light above the local horizon.
  return veil.mul(amount.mul(0.72)).mul(mix(float(1), float(0.83), rise)).mul(through).add(bankLight.rgb);
}
