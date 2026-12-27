// Shared root grid for the meadow, flowers and woodland leaves.
import { float, hash, int, select, smoothstep, uint, vec2 } from 'three/tsl';
import type { Float, Vec2 } from '../types.ts';

export const CLUMP = 0.8; // m: the tufts' grid (one jittered centre per cell)

/** 0..1 from a whole-cell index and a salt. */
export const cellHash = (c: Vec2, salt: number): Float =>
  hash(uint(int(c.x).add(1 << 20)).mul(73856093).bitXor(uint(int(c.y).add(1 << 20)).mul(19349663)).add(salt));

/**
 * The rings share their blades: ring k's cells are 2^k of the first ring's, and the blade of a ring-k cell is the
 * blade of one of its four ring-(k-1) cells (picked by a hash: `childOf`), down to a cell of the first ring, whose
 * hash makes the blade (position, height, colour...). So ring k-1, thinning out towards ring k, keeps exactly the
 * blades ring k has, and where they hand over each blade is drawn by one ring or the other, the same blade: with
 * blades of their own the rings' hand-overs were bands where one set sank and another rose, sliding along as you
 * walked (the user: "a line, only visible when moving").
 */
const childOf = (c: Vec2, level: number): Vec2 => {
  const h = cellHash(c, 977 + level * 131).mul(3.999).floor();
  return vec2(h.mod(2), h.div(2).floor());
};
/** The first ring's cell holding the blade of ring k's cell `ci`. */
export function leafOf(ci: Vec2, k: number): Vec2 {
  let c = ci;
  for (let j = k; j > 0; j--) c = c.mul(2).add(childOf(c, j));
  return c;
}
/** Whether ring k's cell `c` holds the blade of its ring-(k+1) cell (kept to the end of the thinning). */
export const isRep = (c: Vec2, k: number) => {
  const p = c.div(2).floor();
  const rc = p.mul(2).add(childOf(p, k + 1));
  return rc.x.equal(c.x).and(rc.y.equal(c.y));
};

/** The tuft a point belongs to: the nearest of the 4 jittered clump centres round it (its cell, centre, distance). */
export function clumpOf(p: Vec2): { cell: Vec2; centre: Vec2; d: Float } {
  const g = p.div(CLUMP).sub(0.5).floor();
  let cell: Vec2 = g, centre: Vec2 = g.add(0.5).mul(CLUMP), d: Float = float(1e9);
  for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const c = g.add(vec2(i, j));
    const o = c.add(vec2(cellHash(c, 11), cellHash(c, 23)).mul(0.8).add(0.1)).mul(CLUMP);
    const dd = p.sub(o).length();
    const closer = dd.lessThan(d);
    cell = select(closer, c, cell);
    centre = select(closer, o, centre);
    d = d.min(dd);
  }
  return { cell, centre, d };
}

/** The same pocket mask underlies both shoots and the earth caught in scree. */
export function screePocket(p: Vec2): Float {
  const tuft = clumpOf(p);
  return smoothstep(0.52, 0.89, cellHash(tuft.cell, 51)).mul(float(1).sub(smoothstep(0.08, 0.38, tuft.d)));
}

const ss = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface KeepRing {
  k: number; // (its place in the counters, and among the grass's rings its level)
  level?: number; // how many times its cells were doubled, where that isn't k (the flowers' rings)
  cell: number; // m
  radius: number; // m (scaled)
  inner: number; // the ring inside's radius (m), 0 for the first
  nextCell: number | null; // the next ring's cell (the morph's end)
  S: number; // cells a side per tile
  tiles: number; // tiles a side
  turf?: boolean; // the short bristles at your feet, in the ground's own colour (src/grass.ts TURF)
  toGround: [number, number] | null; // the outermost ring: its blades turn to the ground's colour over this span (m)
}

/** The most blades a ring can keep: its cells where the cross-fade and the morph leave a chance, all of it (x1.3). */
export function ringCapacity(r: KeepRing): number {
  let sum = 0;
  const steps = 512, dr = r.radius / steps;
  for (let s = 0; s < steps; s++) {
    const d = (s + 0.5) * dr;
    const fade = (r.k === 0 ? 1 : ss(r.inner * 0.8, r.inner, d)) * (1 - ss(r.radius * 0.8, r.radius, d));
    const m = r.nextCell ? 1 + (r.nextCell / r.cell - 1) * ss(r.k === 0 ? 3 : r.inner, r.radius * 0.8, d) : 1;
    sum += (2 * Math.PI * d * dr * fade) / (m * m);
  }
  return Math.ceil((sum / (r.cell * r.cell)) * 1.3) + 1024;
}
