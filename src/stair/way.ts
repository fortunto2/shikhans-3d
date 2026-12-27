import { yearNow } from '../years/index.ts';
// Where the steel staircase up Toratau runs, foot to top, in metres from Toratau's middle.
// © OpenStreetMap contributors, ODbL: way 1415110647, moved 40 m west and 35 m north with the relief (all four reliefs lie so against the
// satellite) and then sideways by up to 16 m to where our ground carries it without a trestle (forest/make/stair_fit2.mjs). No imports: the planting workers read it.
export type Spot = [x: number, z: number];
export const WAY: Spot[] = [[364.8,-47.3], [303,-35.4], [285.2,-33], [267.6,-32.5], [259.9,-31.1], [234.6,-22.7], [218.2,-20.8], [210.6,-17.1], [201.1,-8.2], [191.1,-3.9], [181.4,-4.9], [172.7,-10.4], [166.1,-26], [155.5,-34.5], [146.4,-37.4], [137.2,-38.2], [129.4,-37.2], [122,-40.4], [103.5,-45.3], [95.8,-49.8], [88.8,-52.8], [82.8,-56.9], [73.6,-58], [65.3,-61.4], [52.4,-75]];

/** How far (m) the staircase's middle line runs from here; Infinity well away from it or in a year without it. */
export function fromStairs(x: number, z: number, year = yearNow): number {
  if (year < 2023 || x < 45 || x > 370 || z < -80 || z > 5) return Infinity;
  let least = Infinity;
  for (let i = 1; i < WAY.length; i++) {
    const [a, b] = WAY[i - 1], w = WAY[i][0] - a, h = WAY[i][1] - b;
    const t = Math.min(1, Math.max(0, ((x - a) * w + (z - b) * h) / (w * w + h * h)));
    least = Math.min(least, Math.hypot(x - a - w * t, z - b - h * t));
  }
  return least;
}

/** A strip of 2.2 m on both sides is kept clear of trees and bushes. */
export const nearStairs = (x: number, z: number, year = yearNow): boolean => fromStairs(x, z, year) < 2.2;
