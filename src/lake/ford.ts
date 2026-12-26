import { float, smoothstep, vec2 } from 'three/tsl';
import { hill } from '../hill.ts';
import type { Float, Vec2 } from '../types.ts';

// Two places where cattle come down to drink. Use the same openings
// for the turf and for exposed clay so plants thin before the wet rim.
export function trampled(p: Vec2, irregularity: Float): Float {
  const q = p.add(vec2(...hill.at));
  const foot = (x: number, z: number, w: number, h: number) => {
    const d = q.sub(vec2(x, z)).div(vec2(w, h));
    return d.dot(d);
  };
  const d = foot(318, -1420, 11, 8).min(foot(197, -1367, 7, 12));
  return float(1).sub(smoothstep(0.34, 1.13, d.add(irregularity.mul(0.48))));
}
