import type { Valley } from './engine.ts';
import type { Animal } from '../life/habitat.ts';

type Point = { x: number; y: number; z: number };

// One animal answers for the group. Arm again only after the visitor has
// left it. Shuffling the renderer's animal order must not change the bearing.
export function herd(engine: Pick<Valley, 'event'>) {
  let closest: Animal | undefined, distance = Infinity, heard = false, away = 0;
  return {
    visit(a: Animal, p: Point, ground: number) {
      const d = Math.hypot(a.x - p.x, ground + 1.4 * a.size - p.y, a.z - p.z);
      if (d < distance) { closest = a; distance = d; }
    },
    finish(p: Point, dt: number) {
      away = distance > 24 ? away + dt : 0;
      if (away > 8) heard = false;
      if (!heard && closest && distance < 17 && !closest.wait && (closest.flight || distance < 5)) {
        const bearing = Math.atan2(closest.x - p.x, p.z - closest.z) * 180 / Math.PI;
        heard = engine.event('snort', bearing, distance, 1.64);
      }
      closest = undefined;
      distance = Infinity;
    },
  };
}
