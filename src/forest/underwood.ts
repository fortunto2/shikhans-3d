import type { PlantConfig } from '../planting.ts';
import { clearance } from '../road/network.ts';
import { occupied } from '../village/mask.ts';
import { bank } from '../river/course.ts';
import { heightAt, mulberry32 } from '../noise.ts';
import { roadDistance, SPAWN } from '../road-path.ts';
import { coverAt, kindAt } from '../valley.ts';
import { autumnAt, withAutumn } from '../autumn-cpu.ts';

export const TILE = 512; // m
const fromSpawn2 = (x: number, z: number): number => (x - SPAWN.x) ** 2 + (z - SPAWN.z) ** 2;

/** Water, a road (with `room` metres beside it) or the start: nothing grows there. */
function wetBank(x: number, z: number, room: number) {
  const b = bank(x, z);
  if (b && b.d < 16) return b.d < 8.5 - 6.5 * b.cut + room || (room > 1 && b.d < 10);
  return coverAt(x, z, 3) > 0.35 || kindAt(x, z) === 4;
}
export const taken = (x: number, z: number, room: number): boolean =>
  roadDistance(x, z) < room || wetBank(x, z, room) || fromSpawn2(x, z) < 9 * 9;

// Workers receive the bank raster, not the centreline. Over its last
// dry texel, look back towards the channel from the outer flood belt.
// The stored river level never exceeds 15 m on this survey.
export function flooded(x: number, y: number, z: number) {
  if (y > 18) return false;
  const b = bank(x, z) ?? bank(x - 31, z) ?? bank(x + 31, z) ?? bank(x, z - 31) ?? bank(x, z + 31);
  return b && y >= b.level && y < b.level + 3;
}

// Suppression in compete() produces low, spreading recruits even in the
// middle of high forest. There the same roots carry narrow subdominant
// stems. Leave sunlit boundaries, isolated trees and river banks alone.
export function highForest(out: number[], cfg: PlantConfig, x0: number, z0: number) {
  let roots: Uint16Array | undefined;
  const n = cfg.names;
  for (let i = 0; i < out.length; i += 8) {
    const x = out[i], z = out[i + 2], old = out[i + 6];
    if (old === n['Snag'] || old === n['Pine Hill']) continue;
    const h = cfg.heights[old] * out[i + 3];
    if (flooded(x, out[i + 1] + .25, z) && coverAt(x, z, 0) > 5) {
      // The broad, high-forked maple stands in for elm in both atlases.
      const id = out[i + 5] < -.32 ? n['Maple Norway'] : n['Willow River'];
      out[i + 6] = id;
      out[i + 3] = Math.min(1.45, Math.max(10, h) / cfg.heights[id]);
      continue;
    }
    if (old === n['Willow River']) continue;
    if (coverAt(x, z, 0) < 12 || coverAt(x + 14, z, 0) < 5 || coverAt(x - 14, z, 0) < 5
        || coverAt(x, z + 14, 0) < 5 || coverAt(x, z - 14, 0) < 5) continue;
    const pick = out[i + 4] * .5 + .5;
    let id = old;
    if (old === n['Lime Small'] || old === n['Bird Cherry'] || old === n['Maple Young'] || old === n['Oak Open'])
      id = pick < .56 ? n['Maple Norway'] : n['Oak Stand'];
    else if (old === n['Birch Young'] || old === n['Birch Old'] && pick < .68 || old === n['Pine Scots'] && pick < .83)
      id = pick < .34 ? n['Aspen Tall'] : n['Oak Stand'];
    else if (old === n['Aspen Young']) id = n['Aspen Tall'];
    else if (old === n['Oak Sapling']) id = n['Oak Stand'];
    // Nearby suppressed shoots sometimes share a stool. Keep the
    // stronger stem, directing the second leader out along their axis.
    const side = TILE / 4;
    roots ??= new Uint16Array(side * side);
    const slot = Math.floor((x - x0) / 4) + side * Math.floor((z - z0) / 4);
    const j = (roots[slot] - 1) * 8;
    if (j < 0) roots[slot] = i / 8 + 1;
    else if (j < i && h < 11) {
      const dx = x - out[j], dz = z - out[j + 2], d = Math.max(1e-5, Math.hypot(dx, dz));
      const u = out[j] + .34 * dx / d, v = out[j + 2] + .34 * dz / d;
      if (d > .45 && d < 3 && !occupied(out[j], out[j + 2])
          && !occupied(x, z) && !occupied(u, v) && clearance(u, v) >= 1.4 && !taken(u, v, 2.2)) {
        const angle = Math.atan2(dz, dx) + (v * .517 % 1) * Math.PI * 2 - Math.PI / 2;
        const width = Math.hypot(out[i + 4], out[i + 5]);
        out[i] = u;
        out[i + 1] = heightAt(u, v) - .25;
        out[i + 2] = v;
        out[i + 4] = width * Math.cos(angle);
        out[i + 5] = width * Math.sin(angle);
        id = out[j + 6];
        roots[slot] = 65535;
      }
    }
    // Reserve the stoutest boles for occasional standards. Slender
    // aspen or maple can rise above the stand without a massive foot.
    if (id === n['Oak Stand'] && h > 16 && pick < .87)
      id = h > 20 || pick < .20 ? n['Aspen Tall'] : n['Maple Norway'];
    const compact = n['Bird Cherry'] == null;
    if (compact && id === n['Aspen Tall'] && pick > .27) id = n['Maple Norway'];
    const low = (compact ? 13.3 : 10.6) + 3 * pick;
    out[i + 6] = id;
    const cap = id === n['Oak Stand'] ? 1.0 : id === n['Maple Norway'] ? 1.26 : 1.42;
    out[i + 3] = Math.min(cap, Math.max(h, low + .18 * (h - 6)) / cfg.heights[id]);
  }
}

// Regeneration follows windthrow. Reproduce litter/deadfall.ts's draw
// for a long log at this root, including its float32 position in the
// instance buffer. The worker cannot read the viewer's moving litter map.
function nurseLog(x: number, z: number, salt: number, share: number) {
  let state = Math.imul(Math.round(x * 100), 73856093) ^ Math.imul(Math.round(z * 100), 19349663) ^ salt;
  const roll = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  const opening = roll();
  const bearing = roll() * Math.PI * 2;
  roll(); roll(); roll(); // root pads
  return roll() < .105 && opening < share ? bearing : undefined;
}

// A group belongs to its parent tree's tile and uses its own stream.
// Keep the gaps between stools open, even on the denser desktop setting.
export function suckers(out: number[], trees: Float32Array, cfg: PlantConfig, x0: number, z0: number, corner: boolean) {
  const share = Math.min(1, .16 * cfg.bushDensity / cfg.treeDensity);
  if (!(share > 0)) return;
  for (let i = 0; i < trees.length; i += 8) {
    const x = trees[i], z = trees[i + 2];
    const a = nurseLog(x, z, cfg.salt, share);
    if (a === undefined || coverAt(x, z, 0) < 11 || flooded(x, trees[i + 1] + .25, z)) continue;
    const rnd = mulberry32(Math.imul(Math.round(x * 100), 12347) ^ Math.round(z * 100) ^ cfg.salt);
    const count = 3 + Math.floor(rnd() * 5), start = out.length;
    const side = rnd() < .5 ? 1 : -1, u = Math.cos(a), v = Math.sin(a);
    for (let j = 0; j < count; j++) {
      const along = .5 + rnd() * 4.2, across = side * (.46 + rnd() ** 2 * 2.35);
      const px = x + u * along - v * across, pz = z + v * along + u * across;
      if (px < x0 || pz < z0 || px >= x0 + TILE || pz >= z0 + TILE || (Math.hypot(px, pz) > cfg.radius) !== corner
          || occupied(px, pz) || taken(px, pz, 4) || clearance(px, pz) < 4) continue;
      const cherry = j === 0 && cfg.names['Bird Cherry'] != null && rnd() < .43;
      const name = cherry ? 'Bird Cherry' : 'Bush Hazel';
      const rot = rnd() * Math.PI * 2, width = .42 + .24 * rnd();
      const scale = cherry ? .46 + .25 * rnd() : .54 + .67 * rnd();
      const tint = withAutumn(rnd() * 6.28, autumnAt(px, pz, rnd(), name));
      out.push(px, heightAt(px, pz) - .12, pz, scale, width * Math.cos(rot), width * Math.sin(rot), cfg.names[name], tint);
    }
    if (out.length < start + 24) out.length = start;
  }
}
