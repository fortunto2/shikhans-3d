import type { PlantConfig } from '../planting.ts';
import { mulberry32 } from '../noise.ts';

// Compare against the original heights so suppression never cascades with scan order.
// A tile owns its neighbours. Ease out the effect over the last few metres at its edge.
export function compete(out: number[], cfg: PlantConfig, x0: number, z0: number, size: number) {
  const n = size / 8, heads = new Int32Array(n * n).fill(-1), next = new Int32Array(out.length / 8);
  const cell = (i: number) => Math.floor((out[i] - x0) / 8) + n * Math.floor((out[i + 2] - z0) / 8);
  const high = new Float32Array(next.length);
  for (let i = 0; i < out.length; i += 8) {
    const k = cell(i);
    high[i / 8] = cfg.heights[out[i + 6]] * out[i + 3];
    next[i / 8] = heads[k];
    heads[k] = i;
  }
  const names = cfg.names, roll = mulberry32(cfg.salt ^ Math.imul(x0, 7919) ^ z0);
  const young: Partial<Record<number, number>> = {
    [names['Birch Old']]: names['Birch Young'],
    [names['Oak Stand']]: names['Oak Sapling'],
    // Shade-tolerant bird cherry fills gaps under mature lime. The
    // compact atlas keeps the smaller lime instead.
    [names['Lime Small']]: names['Bird Cherry'],
    [names['Maple Norway']]: names['Maple Young'],
    [names['Aspen Tall']]: names['Aspen Young'],
  };
  // The compact stand has fewer neighbours. Give its surviving crowns
  // room to spread, without adding instances or changing the seed stream.
  const growth = names['Bird Cherry'] == null ? 1.12 : 1;
  for (let i = 0; i < out.length; i += 8) {
    const x = out[i], z = out[i + 2], k = cell(i), h = high[i / 8];
    let shade = 0, contact = 0;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let j = heads[k + dx + dz * n] ?? -1; j >= 0; j = next[j / 8]) {
          const tall = high[j / 8];
          if (j === i || tall <= h - 5) continue;
          const d2 = (x - out[j]) ** 2 + (z - out[j + 2]) ** 2;
          contact = Math.max(contact, (1 - d2 / 64) * Math.min(1, (tall - h + 5) * .14));
          if (tall <= h) continue;
          shade = Math.max(shade, 1 - d2 / Math.min(64, tall * tall * .096));
        }
      }
    }
    const edge = Math.min(x - x0, z - z0, x0 + size - x, z0 + size - z);
    shade *= .65 + .35 * Math.min(1, edge / 5);
    // The horizontal basis shortens up to 2% under neighbouring crowns.
    // openSky reads its length to shade the shoulders, without a new attribute.
    const width = 1 - .02 * contact * Math.min(1, edge / 5);
    out[i + 4] *= width;
    out[i + 5] *= width;
    const type = out[i + 6], chance = roll();
    // Suppressed trees retreat into an understorey. Occasional dominant
    // trees gain one extra storey where the crown has room for it.
    let target = h * (1 - .64 * shade);
    if (h > 11 && shade < .12 && chance > .81) target += 4 + 3 * (chance - .81) / .19;
    if (type === names['Lime Small'] && shade > .26) target *= .68;
    let id = type;
    // Short, sunlit recruits in gaps, without introducing new candidates.
    if (!shade && h < 12 && chance > .79 && (type === names['Birch Young'] || type === names['Aspen Tall'])) {
      target = 2.3 + 3.4 * (chance - .79) / .21;
    }
    if (target < 10) id = young[type] ?? type;
    if (!shade && type === names['Oak Stand'] && chance > .77) {
      id = names['Oak Open'];
      target = Math.min(19, target * 1.12);
    }
    // Keep broken leaders below the canopy. Above it the intervening
    // foliage hides their trunks and leaves bare poles hanging in the sky.
    if (chance < 1 / 210) {
      id = names['Snag'];
      target = Math.min(9, h * .64);
    }
    out[i + 6] = id;
    out[i + 3] = Math.max(.19, Math.min(1.5, target * growth / cfg.heights[id]));
  }
}
