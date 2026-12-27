// The staircase's steel: see-through treads, one row of posts under the middle, rails on both sides, wooden floors where one rests.
import type { Mesh } from 'three/webgpu';
import { Batch, type P } from '../village/batch.ts';
import { beam } from '../village/lines.ts';
import { corner, HALF, type Piece } from './course.ts';

const STEEL = 0x74787a, EDGE = 0x8b8f90, GRATE = 0x3a3d3c, WOOD = [0x4c3d2c, 0x554533, 0x45382a, 0x5a4a37];
const RAIL = 1;

export function draw(pieces: Piece[], near: boolean): Mesh | undefined {
  const b = new Batch(near);
  for (const [i, p] of pieces.entries()) {
    b.frame(p.a[0], p.ya, p.a[1], Math.atan2(p.dz, p.dx));
    const tilt = (p.yb - p.ya) / p.len, y = (u: number): number => tilt * u;
    if (p.steps) flight(b, p, near);
    const sides = [-HALF, HALF].map((v) => {
      const [u0, v0] = corner(p, pieces[i - 1], 0, v), [u1, v1] = corner(p, pieces[i + 1], p.len, v), edge = v + (v * p.out > 0 ? p.out : 0);
      const line: P[] = [[u0, 0, v0], [u1, y(p.len), v1]];
      if (edge !== v) line.splice(1, 0, [0, 0, edge], [p.len, 0, edge]);
      return line;
    });
    if (!p.steps) floor(b, p, sides, near);
    posts(b, p, y, near);
    for (const line of sides) {
      for (let k = 1; k < line.length; k++) rail(b, line[k - 1], line[k], near);
      if (i === pieces.length - 1) beam(b, up(line[line.length - 1], -0.1), up(line[line.length - 1], RAIL), 0.02, STEEL);
    }
    if (p.bench && near) bench(b, p);
  }
  const mesh = b.mesh();
  if (mesh) mesh.name = 'Staircase';
  return mesh;
}

function flight(b: Batch, p: Piece, near: boolean): void {
  const up = p.yb - p.ya, rise = up / p.steps, t = p.len / p.steps, w = HALF - 0.03;
  if (near) for (let i = 0; i < p.steps; i++) {
    const h = (i + 1) * rise, u = i * t - 0.02, e = (i + 1) * t;
    b.face(GRATE, [u, h, -w], [e, h, -w], [e, h, w], [u, h, w]);
    b.face(EDGE, [u, h - 0.045, -w], [u, h - 0.045, w], [u, h + 0.002, w], [u, h + 0.002, -w]);
  } else b.face(GRATE, [0, 0, -w], [p.len, up, -w], [p.len, up, w], [0, 0, w]);
  for (const v of [-HALF, HALF]) b.face(STEEL, [0, -0.16, v], [p.len, up - 0.16, v], [p.len, up + 0.1, v], [0, 0.1, v]);
}

const up = (p: P, h: number): P => [p[0], p[1] + h, p[2]];

/** A level piece between the ends of its flights: `sides` its left and its right edge, from its start to its end. */
function floor(b: Batch, p: Piece, sides: P[][], near: boolean): void {
  const n = p.bench && near ? Math.round(p.len / 0.145) : 1, [left, right] = sides;
  // Boards across the way, fanned where it bends, and on across a widened side
  const strips: [P, P, P, P][] = [[left[0], left[left.length - 1], right[0], right[right.length - 1]]];
  for (const [side, line] of sides.entries()) if (line.length === 4) strips.push(side ? [line[0], line[3], line[1], line[2]] : [line[1], line[2], line[0], line[3]]);
  const on = (a: P, c: P, t: number): P => [a[0] + (c[0] - a[0]) * t, 0, a[2] + (c[2] - a[2]) * t];
  for (const [a, c, d, e] of strips) for (let i = 0; i < n; i++) {
    const t = i / n, q = (i + 1) / n - (n > 1 ? 0.008 / p.len : 0);
    b.face(n > 1 ? WOOD[(i * 7 + (i >> 2)) & 3] : p.bench ? WOOD[0] : GRATE, on(a, c, t), on(a, c, q), on(d, e, q), on(d, e, t));
  }
  for (const line of sides) for (let k = 1; k < line.length; k++) b.face(STEEL, up(line[k - 1], -0.16), up(line[k], -0.16), up(line[k], 0.02), up(line[k - 1], 0.02));
}

function posts(b: Batch, p: Piece, y: (u: number) => number, near: boolean): void {
  const n = Math.max(1, Math.round(p.len / 2.4));
  for (let i = 0; i < n; i++) {
    const u = (p.len * i) / n, top = y(u) - 0.14, foot = b.floor(u, 0) - 0.3;
    if (foot > top) continue;
    beam(b, [u, foot, 0], [u, top, 0], 0.055, STEEL);
    if (!near) continue;
    b.box(u, top - 0.07, 0, 0.07, 0.09, 2 * HALF - 0.06, STEEL);
    if (top - foot > 1.1) for (const v of [-HALF + 0.1, HALF - 0.1]) beam(b, [u, top - 0.55, 0], [u, top - 0.05, v], 0.028, STEEL);
  }
  if (Math.abs(p.out) < 1) return;
  const v = Math.sign(p.out) * (HALF + Math.abs(p.out) - 0.25);
  for (const u of [0.25, p.len - 0.25]) beam(b, [u, b.floor(u, v) - 0.3, v], [u, -0.1, v], 0.055, STEEL);
}

/** Uprights every metre and a quarter, a hand rail and two lines under it. */
function rail(b: Batch, a: P, c: P, near: boolean): void {
  const flat = Math.hypot(c[0] - a[0], c[2] - a[2]), n = Math.max(1, Math.round(flat / (near ? 1.25 : 2.6)));
  const at = (t: number, up: number): P => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t + up, a[2] + (c[2] - a[2]) * t];
  for (let i = 0; i < n; i++) beam(b, at(i / n, -0.1), at(i / n, RAIL), 0.02, STEEL);
  beam(b, at(0, RAIL), at(1, RAIL), near ? 0.026 : 0.03, EDGE);
  if (near) for (const h of [0.36, 0.68]) beam(b, at(0, h), at(1, h), 0.012, STEEL);
}

function bench(b: Batch, p: Piece): void {
  const side = Math.sign(p.out) || 1, v = side * (HALF + Math.abs(p.out) - (p.out ? 0.32 : 0.22)), u = p.len / 2, wide = p.out ? 0.38 : 0.26;
  for (const d of [-0.13, 0, 0.13]) if (p.out || d === 0) b.box(u, 0.42, v + d * (wide / 0.38), 1.5, 0.04, 0.115, WOOD[1], WOOD[3]);
  for (const e of [-0.6, 0.6]) b.box(u + e, 0, v, 0.06, 0.42, wide, STEEL);
}
