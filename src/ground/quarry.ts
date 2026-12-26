import { vec2 } from 'three/tsl';
import type { Vec2 } from '../types.ts';
import { centre } from '../survey.ts';
import { HILLS } from '../hill.ts';

// The visit origin stays fixed even when the URL changes.
const pit = centre('shakhtau'), half = HILLS.shakhtau.half;
export const inQuarry = (x: number, z: number) => Math.max(Math.abs(x - pit.x), Math.abs(z - pit.z)) <= half;
export function quarryNode(p: Vec2) {
  const d = p.sub(vec2(pit.x, pit.z)).abs();
  return d.x.max(d.y).lessThanEqual(half);
}
