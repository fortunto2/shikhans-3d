// The floor of Shakhtau's quarry round its lake. The water there is young and stands on ground limestone: pale and
// green instead of clear and dark, with grey flour for a shore, and nothing has had the time to grow on blasted stone.
import { smoothstep, uniform, vec2 } from 'three/tsl';
import type { Float, Vec2 } from '../types.ts';
import { centre } from '../survey.ts';
import { yearFrame, yearNow } from '../years/index.ts';

const pit = centre('shakhtau');
/** 0..1: how far a place belongs to that floor (its box reaches some 40 m past the water of 2022). */
export function pitFloor(p: Vec2): Float {
  const d = p.sub(vec2(pit.x - 280, pit.z - 36)).div(vec2(500, 490)).abs();
  return smoothstep(0.96, 1.1, d.x.max(d.y)).oneMinus();
}
/** 0..1: the lake itself and its shore. Narrower than the floor: the river passes 60 m south of it, and its water is its own. */
export function limeWater(p: Vec2): Float {
  const d = p.sub(vec2(pit.x - 288, pit.z - 72)).div(vec2(345, 411)).abs();
  return smoothstep(1, 1.08, d.x.max(d.y)).oneMinus();
}
/** 1 once the hill over it is gone: before that its slopes had lichen and moss as any other. */
const dug = uniform(1);
yearFrame.add(() => { dug.value = yearNow < 1975 ? 0 : 1; });
export const barren = (p: Vec2): Float => pitFloor(p).mul(dug);
