import { smoothstep, vec2 } from 'three/tsl';
import { noiseAt } from '../noise-map.ts';
import type { Vec2 } from '../types.ts';
import { cellHash } from './blade-grid.ts';

// Each family occupies roughly two square metres. Keep whole families
// together by skipping entire cells. A ragged skirt tapers to zero
// inside its cell so a change of centre cannot cut a plant in half.
export function colony(p: Vec2) {
  const dry = noiseAt(p.mul(.148).add(18), 0).toVar();
  const cell = p.div(3.6).floor().toVar();
  const centre = cell.mul(3.6).add(vec2(cellHash(cell, 71), cellHash(cell, 49)).mul(1.16)).add(1.22);
  const edge = p.sub(centre).length().add(noiseAt(p.mul(1.63), 0).mul(.16));
  const alive = cellHash(cell, 23).greaterThan(.25);
  return { dry, cover: smoothstep(.68, 1.06, edge).oneMinus().mul(alive.select(1, 0)).toVar() };
}
