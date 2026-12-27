import { lines as ropeways } from '../years/rope.ts';
import { hill, HILLS } from '../hill.ts';
import { coverAt, heightAt, kindAt } from '../valley.ts';
import { fbm } from '../noise.ts';
import { bank } from '../river/course.ts';
import type { Fields } from './engine.ts';

const rad = Math.PI / 180;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const directions = Array.from({ length: 12 }, (_, i) => [Math.sin(i * 30 * rad), -Math.cos(i * 30 * rad)]);
const bearing = (x: number, z: number) => Math.atan2(x, -z) / rad;

// Nearest surveyed change of wetness. This works on the paged lake mask as well
// as inside Tugar-Salgan. A paddler hears the nearest bank behind them.
function water(s: Fields) {
  const { x, z } = s, b = bank(x, z);
  s.water = 0; s.shore = 999; s.bar = 0;
  if (b && b.d < 30) {
    const sign = b.d >= 0 ? 1 : -1;
    const dx = (bank(x - 3, z)?.d ?? 31) - (bank(x + 3, z)?.d ?? 31);
    const dz = (bank(x, z - 3)?.d ?? 31) - (bank(x, z + 3)?.d ?? 31);
    s.water_angle = bearing(sign * dx, sign * dz);
    s.water = 2;
    s.shore = Math.abs(b.d);
    s.bar = clamp((0.55 - b.cut) * 3);
    return;
  }
  const mask = (u: number, v: number) => coverAt(u, v, 3) - 127.5;
  const origin = mask(x, z);
  for (const [dx, dz] of directions) {
    let previous = origin, r = 0;
    for (const d of [3, 8, 15, 24, 36, 51, 70, 90]) {
      if (r >= s.shore) break;
      const edge = mask(x + dx * d, z + dz * d);
      if ((edge >= 0) !== (origin >= 0)) {
        const crossing = r + (d - r) * previous / (previous - edge);
        if (crossing < s.shore) {
          s.shore = crossing;
          s.water_angle = bearing(dx, dz);
          s.water = 1;
        }
        break;
      }
      r = d; previous = edge;
    }
  }
  if (!s.water && (s.wet || kindAt(x, z) === 4)) { s.water = 1; s.shore = 90; }
}

// Samples from the sibling village survey, OSM contributors (ODbL), Toratau metres.
// The large industrial footprint is a proxy. The ropeway sounds where it is drawn.
const villages = [[-766, -1233], [-1405, 3011], [-3458, -4427]];
const works = [[-2010.5, -9747]];
const railway = [[-9801.5,-8791],[-9516,-10092],[-9001.5,-12002],[-7248.5,-14004],
  [-6521.5,-16012],[-5651.5,-17877],[-4569,-19983.5],[-3791,-21969.5]];
const ropeway = [ropeways[0], ropeways[1], ropeways[2]];

function nearby(s: Fields, name: 'works' | 'rail' | 'village' | 'rope', points: number[][]) {
  const x = s.x + hill.at[0], z = s.z + hill.at[1];
  if (name !== 'rope') s[name] = 99999;
  for (let i = 0; i < points.length; i++) {
    let dx = points[i][0] - x, dz = points[i][1] - z;
    if (i && (name === 'rope' || name === 'rail')) {
      const u = points[i-1][0] - points[i][0], v = points[i-1][1] - points[i][1];
      const t = clamp(-(dx * u + dz * v) / (u * u + v * v));
      dx += t * u; dz += t * v;
    }
    const d = Math.hypot(dx, dz, s.height);
    if (d >= s[name]) continue;
    s[name] = d;
    s[`${name}_angle`] = bearing(dx, dz);
  }
}

const rays = ['r0','r1','r2','r3','r4','r5','r6','r7','r8','r9','r10','r11'] as const;
function relief(s: Fields) {
  const { x, z, altitude } = s;
  let strongest = 0, open = 0;
  s.cliff = 0;
  for (let i = 0; i < directions.length; i++) {
    const [dx, dz] = directions[i];
    const ray = rays[i];
    s[ray] = 99999;
    let last = heightAt(x, z), previous = 0;
    for (const d of [8, 16, 30, 50, 78, 116, 170, 240, 312]) {
      const y = heightAt(x + d * dx, z + d * dz);
      const slope = (y - last) / (d - previous);
      if (s[ray] === 99999 && y > altitude + 1.2 + d * .06) s[ray] = d;
      if (d === 170) open += clamp((altitude - s.height - y - 14) / 48);
      // Require an exposed face with both height and slope. A slope behind
      // another wall cannot become the dominant early reflection on this ray.
      if (y - altitude > 5 && slope > 0.56) {
        const power = Math.min(1.5, slope) / (24 + d);
        if (power > strongest) {
          s.cliff = (d + previous) * 0.5;
          s.cliff_angle = bearing(dx, dz);
          strongest = power;
        }
        break;
      }
      previous = d; last = y;
    }
  }
  s.exposure = clamp(open / directions.length * 1.7);
}

export function landscape(s: Fields) {
  const { x, z } = s;
  water(s);
  relief(s);
  // Follow the stand fields in planting.ts. Within a mixed stand pick the
  // dominant family instead of chasing the nearest individual tree.
  const stand = fbm(x / 132 + 5.2, z / 132 - 8.1, 2);
  const drift = fbm(x / 114 - 2.7, z / 114 + 3.3, 2);
  s.tree = s.canopy < .04 ? 0 : stand > .71 ? 3 : drift < .56 ? 2 : 1;
  s.grass *= 1 - s.exposure * .86;
  nearby(s, 'village', villages);
  nearby(s, 'rail', railway);
  s.rope = 99999;
  for (const line of ropeway) nearby(s, 'rope', line);
  nearby(s, 'works', works);
}
