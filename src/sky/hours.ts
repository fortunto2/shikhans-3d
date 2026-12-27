import { skyRows } from './astronomy.ts';
import { MathUtils, Matrix3, Vector3 } from 'three/webgpu';
import { uniform } from 'three/tsl';

import { direction, evening, noon, rad } from './solar.ts';

const smooth = MathUtils.smoothstep;
const [alt, az] = direction(evening.hour);
export const key = new Vector3();
export const lightDirection = uniform(key);
export const sunPath = uniform(new Vector3());
export const moon = uniform(new Vector3());
export const day = uniform(1), stars = uniform(0), rise = uniform(0);
export const skyRotation = uniform(new Matrix3().set(...skyRows(evening.hour)));
export const localHour = { value: evening.hour };
export const cycle = { clarity: 0, exposure: 1, shafts: 1, moonlight: 0 };

/** Fade only below the -9° twilight limit. The key light follows the moon there. */
export function leafBounce(): number {
  return 0.03 * smooth(sunPath.value.y, Math.sin(-13 * rad), Math.sin(-9 * rad));
}

export function manual(height: number, azimuth: number) {
  key.setFromSphericalCoords(1, (90 - MathUtils.clamp(height, 0, 89.999)) * rad, (180 - azimuth) * rad);
  sunPath.value.copy(key);
  day.value = cycle.exposure = cycle.shafts = 1;
  stars.value = rise.value = cycle.moonlight = 0;
  cycle.clarity = 0;
}

/** Local decimal hours on July 15. Ease into the approved composition around 20:06. */
export function setHour(h: number): void {
  if (!Number.isFinite(h)) return;
  h = MathUtils.clamp(h, 0, 24);
  localHour.value = h;
  skyRotation.value.set(...skyRows(h));
  const [height, bearing] = direction(h);
  const anchor = 1 - smooth(Math.abs(h - evening.hour), 0, 1.2);
  // Local skyline: match the valley's 05:19 and 21:23 crossings,
  // tapering the correction away from the horizon.
  const horizon = 0.82 * (1 - smooth(Math.abs(height), 1, 9));
  const a = height - horizon + anchor * (evening.height - alt);
  const b = bearing + anchor * (evening.azimuth - 360 - az);
  sunPath.value.setFromSphericalCoords(1, (90 - a) * rad, (180 - b) * rad);
  // A summer moon crossing the southern sky near local midnight.
  const angle = (h - 1) * 15 * rad;
  moon.value.set(-Math.sin(angle), 0.64 * Math.cos(angle), 0.77 * Math.cos(angle)).normalize();
  // Only switch the shadow camera when both direct intensities are zero.
  key.copy(a < -6 ? moon.value : sunPath.value);
  day.value = smooth(a, -9, 7);
  stars.value = 1 - smooth(a, -13, -4);
  cycle.clarity = smooth(a, 14, 42);
  cycle.moonlight = 1 - smooth(a, -11, -6);
  cycle.shafts = smooth(a, -1, 6);
  cycle.exposure = 1 + 0.24 * (1 - day.value) - 0.16 * cycle.clarity;
  rise.value = h < noon ? smooth(a, -9, 0) * (1 - smooth(a, 2, 15)) : 0;
}
