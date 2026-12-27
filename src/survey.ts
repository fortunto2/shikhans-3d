// World positions stay in the starting hill's frame. A page of survey data
// has its own centre. Keep those two independent when replacing a page.
import { HILLS, HILL_KEY, type HillKey } from './hill.ts';

// The export clamps the wide survey outside these latitudes. The
// repeated first 191 rows at Yuraktau otherwise turn lakes into stripes.
export const NORTH = -23380, SOUTH = 3260;
export const keys = Object.keys(HILLS) as HillKey[];
export function centre(key: HillKey) {
  const [x, z] = HILLS[key].at, [ox, oz] = HILLS[HILL_KEY].at;
  return { x: x - ox, z: z - oz };
}
export function closest(z: number): HillKey {
  return keys.reduce((a, b) => Math.abs(centre(a).z - z) <= Math.abs(centre(b).z - z) ? a : b);
}
export const folder = (key: HillKey) => key === 'toratau' ? './valley/' : './valley/' + key + '/';

/** Global z of the land whose plants are planted again for a past year (years/grove.ts), and the metres its woods fade out over inside it. Wood painted
 * past it was shade and woodland herbs without a tree: the eye opened there and the picture washed out (Rustam, 26 Dec 2026). */
export function replanted() {
  const { min, max } = bounds('shakhtau'), z = HILLS.shakhtau.at[1];
  return { north: z + min, south: z + max, fade: 80 };
}

// Overlaps have exactly one owner. The dividing latitude is well outside
// both fine squares, so the same seed and the same road map own a returning tree.
export function bounds(key: HillKey) {
  const i = keys.indexOf(key), z = HILLS[key].at[1];
  return {
    min: i + 1 < keys.length ? (HILLS[keys[i + 1]].at[1] - z) / 2 : NORTH - z,
    max: i ? (HILLS[keys[i - 1]].at[1] - z) / 2 : SOUTH - z,
  };
}
