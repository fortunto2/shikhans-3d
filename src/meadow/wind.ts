import { float, mix, sin, vec3 } from 'three/tsl';
import type { Float, Vec2, Vec3 } from '../types.ts';
import { weather, weatherAt } from '../wind/field.ts';

// Evaluate both times at the root. Individual slow wake motion persists
// even when pressure falls, without a common phase reset.
export function stem(p: Vec2, time: Float, seed: Float, heavy: Float, scale: Float, height: Float, flower = false): Vec3 {
  const lag = heavy.mul(.07).add(seed.mul(.046)).add(flower ? .16 : .055);
  const w = weather(p, time.sub(lag));
  // Ease into a 0.395-height limit. Keep the low-pressure response intact.
  const load = mix(w.speed.mul(w.speed), w.pressure, heavy).mul(scale).mul(flower ? .26 : .39).min(.54);
  const excess = load.sub(.25).max(0);
  const bend = load.sub(excess.mul(excess).div(.58));
  const rate = seed.mul(1.6).add(5.6).sub(heavy.mul(.36));
  const phase = time.mul(rate).add(seed.mul(17));
  // Bound each axis in metres. A tall seed head must not trace a
  // disproportionately large ellipse in a lull or in strong weather.
  const radius = scale.mul(.038).min(float(.015).div(height.max(.01)));
  const twist = sin(phase).mul(radius);
  const nod = sin(phase.mul(.93).add(seed.mul(8))).mul(radius);
  const d = w.direction.mul(bend);
  return vec3(d.x.add(nod), bend.mul(bend).mul(-.53), d.y.add(twist));
}

/** `stem` on the processor, step for step: where a flower's head is now, for the insect on it (src/life/bugs-flowers.ts). */
export function stemAt(x: number, z: number, time: number, seed: number, heavy: number, scale: number, height: number, flower = false): [number, number, number] {
  const w = weatherAt(x, z, time - heavy*.07 - seed*.046 - (flower ? .16 : .055));
  const load = Math.min(.54, (w.speed*w.speed*(1-heavy) + w.pressure*heavy)*scale*(flower ? .26 : .39)), excess = Math.max(0, load-.25);
  const bend = load - excess*excess/.58, phase = time*(seed*1.6 + 5.6 - heavy*.36) + seed*17;
  const radius = Math.min(scale*.038, .015/Math.max(.01,height));
  return [w.x*bend + Math.sin(phase*.93 + seed*8)*radius, -.53*bend*bend, w.y*bend + Math.sin(phase)*radius];
}
