// Tugar-Salgan in the Toratau survey. Keep the composition of the six
// crowns across worlds, but let each tree grow and turn with the seed.
import { withAutumn } from '../autumn-cpu.ts';
import { HILL_KEY } from '../hill.ts';
import { COVER, HALF, coverAt } from '../valley.ts';
import { roadDistance } from '../road-path.ts';
import { bank } from '../river/course.ts';
import { fbm, heightAt, mulberry32 } from '../noise.ts';
import type { PlantConfig } from '../planting.ts';

export const grove = [
  [307, -1354, 13], [315, -1361, 19], [325, -1348, 22],
  [333, -1359, 20], [342, -1346, 17], [353, -1354, 12],
];

export function islet(cfg: PlantConfig, out: number[], x0: number, z0: number, size: number, corner: boolean) {
  if (HILL_KEY !== 'toratau' || x0 > 370 || x0 + size < 290 || z0 > -1320 || z0 + size < -1380) return;
  const rnd = mulberry32(cfg.salt ^ 1721);
  for (const [x, z, h] of grove) {
    const type = cfg.names[h === 20 ? 'Aspen Tall' : h === 19 ? 'Maple Norway' : 'Oak Open'];
    const rot = rnd() * 6.28, scale = h * (0.93 + rnd() * 0.14) / cfg.heights[type];
    const phase = withAutumn(rnd() * 6.28, 0.39 + rnd() * 0.51);
    if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size || corner !== (Math.hypot(x, z) > cfg.radius)) continue;
    out.push(x, heightAt(x, z) - 0.18, z, scale, Math.cos(rot), Math.sin(rot), type, phase);
  }
}

// A worker plants in one source survey. Reject whole dry tiles with
// a linear byte scan before running either jittered grid.
export function hasWater(x: number, z: number, size: number): boolean {
  const { n, step, d } = COVER;
  const start = (v: number) => Math.max(0, Math.floor((v + HALF) / step));
  const end = (v: number) => Math.min(n - 1, Math.ceil((v + size + HALF) / step));
  const left = start(x), right = end(x), bottom = end(z);
  for (let j = start(z); j <= bottom; j++) {
    const last = (j * n + right) * 4 + 3;
    for (let i = (j * n + left) * 4 + 3; i <= last; i += 4) if (d[i]) return true;
  }
  return false;
}

// Scatter independently of the forest so changes to the shore never
// advance a tile's main random sequence. Cover is interpolated in bytes.
export function thickets(cfg: PlantConfig, out: number[], x0: number, z0: number, size: number, corner: boolean, trees: boolean) {
  const step = trees ? 12 : 7;
  const rnd = mulberry32(cfg.salt ^ Math.imul(x0, 7919) ^ Math.imul(z0, 127) ^ step);
  for (let a = 0; a < size; a += step) for (let b = 0; b < size; b += step) {
    const x = x0 + a + rnd() * step, z = z0 + b + rnd() * step;
    if (x >= x0 + size || z >= z0 + size) continue;
    const wet = coverAt(x, z, 3);
    if (wet < 1 || wet > (trees ? 62 : 88)) continue;
    if (corner !== (Math.hypot(x, z) > cfg.radius) || roadDistance(x, z) < 2 || (bank(x, z)?.d ?? 99) < 25) continue;
    const local = HILL_KEY === 'toratau' && x > 160 && x < 480 && z > -1580 && z < -1190;
    // Existing woods already shelter most of the old river arms.
    if (!local && (coverAt(x, z, 0) > 1 || rnd() > (trees ? 0.28 : 0.38))) continue;
    if (local && trees && Math.abs(x - 330) < 39 && Math.abs(z + 1352) < 25) continue;
    const scrub = fbm(x / 46, z / 46, 2);
    if (scrub + rnd() * 0.18 < (local && x > 360 ? 0.37 : trees ? 0.66 : 0.54)) continue;
    const type = cfg.names[trees ? rnd() < 0.75 ? 'Willow River' : 'Oak Open' : 'Bush Willow'];
    const rot = rnd() * 6.28, scale = trees ? 0.45 + rnd() * 0.57 : 0.55 + rnd() * 0.94;
    out.push(x, heightAt(x, z) - 0.19, z, scale, Math.cos(rot), Math.sin(rot), type, withAutumn(rnd() * 6.28, rnd() * 0.63));
  }
}
