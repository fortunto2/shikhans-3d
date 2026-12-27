import { float, sin, smoothstep, vec3 } from 'three/tsl';
import type { Float, Vec3 } from '../types.ts';
import { weather } from './field.ts';

// Release from a real plume. Sample at takeoff so the tuft travels forward
// even when its parent enters a lull. Zero size at the wrap in both frames.
export function airborne(base: Vec3, h: Float, seed: Float, t: Float, side: Float, time: Float, scale: Float) {
  const age = time.mul(.235).add(seed.mul(19)).fract();
  const launch = time.sub(age.mul(1/.235));
  const w = weather(base.xz, launch);
  const gust = w.speed.mul(scale);
  const size = smoothstep(.14,.47,gust).mul(smoothstep(0,.17,age)).mul(float(1).sub(smoothstep(.7,1,age)));
  const phase = age.mul(14).add(seed.mul(43));
  const curl = sin(phase).mul(.21).mul(age);
  const flight = w.direction.mul(age.mul(3.6).mul(gust.min(1.4)));
  const lift = sin(age.mul(3.14)).mul(.93).add(sin(phase.mul(1.4)).mul(.105));
  const fibre = vec3(t.sub(.5).mul(.018), side.mul(.004).add(t.mul(.007)), t.sub(.5).mul(.011)).mul(size);
  return vec3(flight.x.sub(curl.mul(.39)), h.add(lift), flight.y.add(curl.mul(.92))).add(fibre);
}
