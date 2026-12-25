// Light under the crowns: it has come through leaves, so it is greener and warmer than the open sky, and brighter than a plain
// share of the sky's blue. Three takes one number for a material's openness, so the colour goes into what it lights.
import { mix, vec3 } from 'three/tsl';
import type { Float, Vec3 } from '../types.ts';

/** `open`: the sky's share the ground's plants and floor give to `aoNode`, 1 in a meadow, 0.7 under closed crowns. */
export const crownLight = (open: Float): Vec3 => {
  const gap = open.sub(0.7).div(0.3).clamp(0, 1);
  // The brightest bounce comes through gaps, dropping out in full sun.
  return mix(vec3(1.39, 1.25, .85), vec3(1), gap).mul(gap.mul(gap.oneMinus()).mul(.82).add(1));
};
