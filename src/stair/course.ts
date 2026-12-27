// The staircase's plan. Open since 1 May 2023: 412.5 m, 697 steps, 75 t of galvanised steel on one row of posts, flights no wider than 1.35 m,
// ten places to rest, five of them for a group (the park's own description; forest/finds: LIFE.md). Only the ground is asked for, so Node tests it.
import { WAY, type Spot } from './way.ts';

export const STEPS = 697, HALF = 0.7;
/** How near the rails a walker beside them comes: nearer than the corner of the near plane (0.52 m) they are cut open before his eyes. */
export const BERTH = 0.9;
const TREAD = 0.3, FLIGHT = 15, REST = 1.3, SLOPE = 0.4, CLEAR = 0.28, GRID = 0.25;

/** A straight length of deck between two joints of the way: a flight (`steps` > 0) or a level piece, `out` metres wider on its left (-) or right (+). */
export interface Piece {
  a: Spot; b: Spot; ya: number; yb: number; steps: number; out: number; bench: boolean;
  // its own frame: length, and the unit vector along it (its right is (-dz, dx))
  len: number; dx: number; dz: number;
}

/** The way laid out over the ground, and laid out again higher wherever the ground came too near. */
export function plan(floor: (x: number, z: number) => number, way = WAY): Piece[] {
  const more: number[] = [];
  for (let round = 0; ; round++) {
    const pieces = lay(floor, way, more);
    const lift: number[] = [];
    let s = 0, least = Infinity;
    for (const p of pieces) {
      const w = HALF + 0.05, [l, r] = [-w + Math.min(0, p.out), w + Math.max(0, p.out)];
      for (let u = 0; u <= p.len; u += GRID / 2) {
        const x = p.a[0] + p.dx * u, z = p.a[1] + p.dz * u;
        let top = -Infinity;
        for (let v = l; v <= r + 1e-6; v += (r - l) / 6) top = Math.max(top, floor(x - p.dz * v, z + p.dx * v));
        const gap = p.ya + (p.yb - p.ya) * (u / p.len) - top, i = Math.round((s + u) / GRID);
        least = Math.min(least, gap);
        if (gap < 0.1) for (let k = i - 1; k <= i + 1; k++) lift[k] = Math.max(lift[k] ?? 0, 0.13 - gap);
      }
      s += p.len;
    }
    if (least > 0.05 || round === 12) return pieces;
    lift.forEach((up, i) => { more[i] = (more[i] ?? 0) + up; });
  }
}

function lay(floor: (x: number, z: number) => number, way: Spot[], more: number[]): Piece[] {
  const marks = [0];
  for (let i = 1; i < way.length; i++) marks.push(marks[i - 1] + Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]));
  const total = marks[marks.length - 1];
  const at = (s: number): Spot => {
    let i = 1;
    while (i < way.length - 1 && marks[i] < s) i++;
    const t = (s - marks[i - 1]) / (marks[i] - marks[i - 1]), [p, q] = [way[i - 1], way[i]]; // (past the end it goes straight on)
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  };
  const side = (s: number): Spot => {
    const [x, z] = at(s - 0.6), [u, v] = at(s + 0.6), l = Math.hypot(u - x, v - z);
    return [-(v - z) / l, (u - x) / l];
  };
  // The least height the deck may have at every quarter metre: over the ground at both of its edges
  const n = Math.ceil(total / GRID), need = Array.from({ length: n + 1 }, (_, i) => {
    const s = i * GRID, [x, z] = at(s), [u, v] = side(s);
    const ends = Math.min(1, Math.min(s, total - s) / 3); // (it meets the ground at the foot and on top)
    let top = -Infinity; // (the bends turn its edges over ground beside: a little further on every side)
    for (const across of [-HALF - 0.1, -HALF / 2, 0, HALF / 2, HALF + 0.1]) for (const on of [-0.3, 0, 0.3]) top = Math.max(top, floor(x + (u * across + v * on) * ends, z + (v * across - u * on) * ends));
    return top + 0.05 + (CLEAR - 0.05) * ends + (more[i] ?? 0);
  });
  const low = need.slice();
  // Ten places to rest, each where the ground rises least near its turn
  const places: { s: number; len: number; group: boolean }[] = [];
  for (let k = 0; k < 10; k++) {
    const group = k % 2 === 1, len = group ? 3.6 : 2.4, m = Math.round(len / GRID);
    const mid = Math.round(((k + 0.75) * total) / 10.5 / GRID);
    let best = mid;
    for (let i = mid - 28; i <= mid + 28; i++) if (low[i + m] - low[i] < low[best + m] - low[best]) best = i;
    places.push({ s: best * GRID, len, group });
    for (let i = best; i <= best + m; i++) need[i] = Math.max(need[i], need[best + m]);
  }
  for (let i = n - 1; i >= 0; i--) need[i] = Math.max(need[i], need[i + 1] - SLOPE * GRID);
  for (let i = 1; i <= n; i++) need[i] = Math.max(need[i], need[i - 1]);
  const deck = (s: number): number => {
    const t = Math.min(n, Math.max(0, s / GRID)), i = Math.min(n - 1, Math.floor(t));
    return need[i] + (need[i + 1] - need[i]) * (t - i);
  };
  const start = deck(0), rise = (deck(total) - start) / STEPS;

  const pieces: Piece[] = [];
  let s = 0, climbed = 0, next = 0;
  const add = (len: number, steps: number, place?: { group: boolean }): void => {
    const a = at(s), b = at(s + len), l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
    let out = 0;
    if (place) { // (out over the side that falls away, never into the slope)
      const wide = place.group ? 2.4 : 0.9, y = start + climbed * rise;
      const over = (w: number): number => Math.max(...[a, b].map(([x, z]) => floor(x - dz * w, z + dx * w))) - y;
      const w = over(HALF + wide) < over(-HALF - wide) ? wide : -wide;
      out = over(Math.sign(w) * HALF + w) < -0.1 ? w : 0;
    }
    pieces.push({ a, b, ya: start + climbed * rise, yb: start + (climbed + steps) * rise, steps, out, bench: Boolean(place), len: l, dx, dz });
    s += len;
    climbed += steps;
  };
  while (climbed < STEPS) {
    const left = STEPS - climbed, y = (steps: number): number => start + (climbed + steps) * rise;
    let steps = Math.min(3, left);
    const soon = places[next] ? places[next].s - s : Infinity; // (a flight ends where a place begins)
    const cap = soon > 0 && soon < (FLIGHT + 3) * TREAD + REST ? Math.max(3, Math.min(FLIGHT, Math.round(soon / TREAD))) : FLIGHT;
    while (steps < Math.min(cap, left) && y(steps) < deck(s + steps * TREAD + REST)) steps++;
    if (left - steps < 3) steps = left; // (no last flight of one or two)
    add(steps * TREAD, steps);
    const place = places[next] && s + 0.8 >= places[next].s ? places[next++] : undefined;
    let len = place ? place.len : REST;
    while (len < 8 && s + len < total && y(0) >= deck(s + len + GRID)) len += GRID;
    if (climbed >= STEPS) len = Math.max(REST, total - s);
    add(len, 0, place);
  }
  return pieces;
}

/** Where a level piece ends at its side `v`: on the end of the flight beside it, `u` in its own frame (a square end left a gap outside every bend). */
export function corner(p: Piece, beside: Piece | undefined, end: number, v: number): Spot {
  if (p.steps || !beside) return [end, v];
  return [end + v * (beside.dx * p.dz - beside.dz * p.dx), v * (beside.dx * p.dx + beside.dz * p.dz)];
}

/** Where a point lies on a piece: `u` along it, `v` to its right. */
const local = (p: Piece, x: number, z: number): Spot => [(x - p.a[0]) * p.dx + (z - p.a[1]) * p.dz, (z - p.a[1]) * p.dx - (x - p.a[0]) * p.dz];
const LAP = 0.45; // m a piece reaches past its joints: the wedge outside a bend

/** Walking on it: the deck's height, and its rails. */
export class Way {
  readonly pieces: Piece[];
  private readonly box: [number, number, number, number];
  private inside = false;
  private last: Spot = [Infinity, Infinity];
  constructor(pieces: Piece[]) {
    this.pieces = pieces;
    const x = pieces.flatMap((p) => [p.a[0], p.b[0]]), z = pieces.flatMap((p) => [p.a[1], p.b[1]]);
    this.box = [Math.min(...x) - 5, Math.min(...z) - 5, Math.max(...x) + 5, Math.max(...z) + 5];
  }
  private far(x: number, z: number): boolean {
    const b = this.box;
    return x < b[0] || z < b[1] || x > b[2] || z > b[3];
  }
  /** The deck over a point, a slope along each flight (a step of 17 cm at a time shakes the eye); -Infinity beside it. */
  deckAt(x: number, z: number): number {
    if (this.far(x, z)) return -Infinity;
    let y = -Infinity, lap = -Infinity;
    for (const p of this.pieces) {
      const [u, v] = local(p, x, z);
      if (u < -LAP || u > p.len + LAP || v < -HALF + Math.min(0, p.out) || v > HALF + Math.max(0, p.out)) continue;
      const h = p.ya + (p.yb - p.ya) * Math.min(1, Math.max(0, u / p.len));
      if (u >= 0 && u <= p.len) y = Math.max(y, h);
      else if (Math.abs(v) <= HALF) lap = Math.max(lap, h); // (the wedge outside a bend: only where no piece lies)
    }
    return y > -Infinity ? y : lap;
  }
  /** Keeps a walker (feet at `y`) between the rails or `room` metres outside of them; a rider (`y` left out) always outside. True if it moved him. */
  rails(p: { x: number; z: number }, room: number, y?: number): boolean {
    const jumped = Math.hypot(p.x - this.last[0], p.z - this.last[1]) > 2;
    this.last = [p.x, p.z];
    if (this.far(p.x, p.z)) return (this.inside = false);
    const over = this.deckAt(p.x, p.z);
    if (y !== undefined && y > over + 0.95 && over > -Infinity) return (this.inside = false); // (over the rail, in the air)
    const [first, end] = [this.pieces[0], this.pieces[this.pieces.length - 1]];
    const [u0, v0] = local(first, p.x, p.z), [u1, v1] = local(end, p.x, p.z);
    const door = (u0 < 0.8 && u0 > -1 && Math.abs(v0) < HALF) || (u1 > end.len - 0.8 && u1 < end.len + 1 && Math.abs(v1) < HALF);
    if (y !== undefined && over > -Infinity && (door || ((jumped || this.inside === false) && y > over - 0.3))) this.inside = true;
    else if (jumped || y === undefined) this.inside = false;
    if (this.inside) {
      if ((u0 < 0 && u0 > -3 && Math.abs(v0) < 2) || (u1 > end.len && u1 < end.len + 3 && Math.abs(v1) < 2)) return (this.inside = false); // (off at an end)
      // A walker comes 20 cm at a time: whoever is farther off, or well below, flew there, and the deck does not call him back
      const at = { x: p.x, z: p.z }, held = this.hold(at, 0.2);
      if (Math.hypot(at.x - p.x, at.z - p.z) < 0.6 && y! > this.deckAt(at.x, at.z) - 0.6) {
        [p.x, p.z] = [at.x, at.z];
        return held;
      }
      this.inside = false;
    }
    let hit = false;
    const last = this.pieces.length - 1;
    // Twice: out of one piece he may come into the reach of the next
    for (let turn = 0; turn < 2; turn++) for (const [i, q] of this.pieces.entries()) {
      const [u, v] = local(q, p.x, p.z), l = -HALF + Math.min(0, q.out), r = HALF + Math.max(0, q.out);
      // At the two open ends the reach begins at a post's 35 cm and grows with the way along the rail: whoever comes up beside the foot is led aside, not thrown
      const m = i === 0 ? Math.min(room, 0.35 + Math.max(0, u)) : i === last ? Math.min(room, 0.35 + Math.max(0, q.len - u)) : room;
      if (u < -m || u > q.len + m || v <= l - m || v >= r + m || (door && y !== undefined)) continue;
      let du = 0, dv = 0;
      if (u >= 0 && u <= q.len) dv = v - l < r - v ? l - m - v : r + m - v;
      else { // round the corner post outside a bend, and round the posts of the foot and the top
        const cu = u < 0 ? 0 : q.len, cv = Math.min(r, Math.max(l, v)), d = Math.hypot(u - cu, v - cv), open = i === (u < 0 ? 0 : last);
        if (d >= m || (Math.abs(v) < HALF && !(open && y === undefined))) continue; // (over the deck of the piece beside: that one moves him; the ends are open to a walker, closed to a rider)
        [du, dv] = [((u - cu) * (m - d)) / d, ((v - cv) * (m - d)) / d];
      }
      if (m < room) { const ease = Math.min(1, 0.08 / Math.hypot(du, dv)); [du, dv] = [du * ease, dv * ease]; } // (at the ends: a hand's breadth at a time)
      p.x += q.dx * du - q.dz * dv;
      p.z += q.dz * du + q.dx * dv;
      hit = true;
    }
    return hit;
  }
  /** To the nearest point of the deck `room` metres inside its rails. */
  private hold(p: { x: number; z: number }, room: number): boolean {
    let best = Infinity, x = p.x, z = p.z;
    const e = HALF - room;
    for (const q of this.pieces) {
      const [u, v] = local(q, p.x, p.z);
      const spots: Spot[] = [[Math.min(q.len + LAP * 0.6, Math.max(-LAP * 0.6, u)), Math.min(e, Math.max(-e, v))]];
      if (q.out) spots.push([Math.min(q.len - room, Math.max(room, u)), Math.min(e + Math.max(0, q.out), Math.max(-e + Math.min(0, q.out), v))]);
      for (const [a, b] of spots) {
        const d = Math.hypot(a - u, b - v);
        if (d < best) [best, x, z] = [d, q.a[0] + q.dx * a - q.dz * b, q.a[1] + q.dz * a + q.dx * b];
      }
    }
    if (best < 1e-6) return false;
    [p.x, p.z] = [x, z];
    return true;
  }
}
