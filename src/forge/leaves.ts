// Sprays of leaves from a seed: what every card of a crown shows. Plain arithmetic for a worker (texture-worker.ts), not the card's
// shaders: the crowns' clusters need the outline on the processor before the first frame (src/nanite-lib/dag/coverage.ts).
// A spray hangs from the middle of the first row (v = 0, where the card is fixed to its twig) and ends towards the last one.

export type LeafKind = 'oak' | 'birch' | 'aspen' | 'pine' | 'lime' | 'maple' | 'willow' | 'spiraea' | 'hazel';
interface Leaf {
  /** Share of the card that is leaf, and its mean colour (linear): what the crowns and the far trees were calibrated with. */
  cover: number; mean: [number, number, number];
  /** Length of a leaf and of its stalk (shares of the card), half width (share of the length), leaves on a spray. */
  long: number; stalk: number; half: number; count: number;
  /** Outline s^a (1 - s)^b; teeth a side and their depth; pairs of side veins and their slant. */
  a: number; b: number; teeth: number; bite: number; veins: number; slant: number;
  /** Side twigs, how far leaves open from the twig (radians), how much paler the underside is, colour of the twig (linear). */
  twigs: number; open: number; pale: number; wood: [number, number, number];
}
const LEAVES: Record<LeafKind, Leaf> = {
  oak: { cover: 0.235, mean: [0.1015, 0.1463, 0.0329], long: 0.25, stalk: 0.012, half: 0.29, count: 18, a: 0.95, b: 0.42, teeth: 4.6, bite: 0.5, veins: 5, slant: 0.75, twigs: 3, open: 0.85, pale: 0.25, wood: [0.09, 0.07, 0.045] },
  birch: { cover: 0.311, mean: [0.1344, 0.192, 0.0435], long: 0.158, stalk: 0.05, half: 0.37, count: 42, a: 0.62, b: 1.12, teeth: 13, bite: 0.16, veins: 7, slant: 0.8, twigs: 4, open: 0.8, pale: 0.25, wood: [0.055, 0.028, 0.02] },
  aspen: { cover: 0.4, mean: [0.1243, 0.1762, 0.0469], long: 0.17, stalk: 0.11, half: 0.5, count: 29, a: 0.46, b: 0.52, teeth: 8, bite: 0.09, veins: 5, slant: 1.1, twigs: 3, open: 1, pale: 0.6, wood: [0.1, 0.095, 0.06] },
  pine: { cover: 0.225, mean: [0.0839, 0.1388, 0.0388], long: 0.16, stalk: 0, half: 0, count: 5, a: 0, b: 0, teeth: 0, bite: 0, veins: 0, slant: 0, twigs: 4, open: 0.7, pale: 0, wood: [0.16, 0.085, 0.04] },
  lime: { cover: 0.376, mean: [0.1064, 0.1597, 0.0296], long: 0.18, stalk: 0.07, half: 0.47, count: 26, a: 0.36, b: 0.78, teeth: 17, bite: 0.07, veins: 7, slant: 0.85, twigs: 3, open: 0.9, pale: 0.3, wood: [0.085, 0.05, 0.03] },
  maple: { cover: 0.378, mean: [0.0969, 0.1506, 0.0317], long: 0.27, stalk: 0.1, half: 0.5, count: 14, a: 0, b: 0, teeth: 0, bite: 0, veins: 5, slant: 0.9, twigs: 2, open: 0.95, pale: 0.2, wood: [0.1, 0.07, 0.045] },
  willow: { cover: 0.215, mean: [0.1132, 0.1704, 0.0552], long: 0.2, stalk: 0.014, half: 0.095, count: 44, a: 0.7, b: 0.95, teeth: 24, bite: 0.05, veins: 12, slant: 1.2, twigs: 4, open: 0.55, pale: 0.9, wood: [0.15, 0.125, 0.045] },
  spiraea: { cover: 0.242, mean: [0.1272, 0.173, 0.0325], long: 0.115, stalk: 0.008, half: 0.24, count: 62, a: 0.85, b: 0.5, teeth: 5, bite: 0.1, veins: 4, slant: 1.4, twigs: 6, open: 0.75, pale: 0.3, wood: [0.1, 0.055, 0.03] },
  hazel: { cover: 0.342, mean: [0.1048, 0.1633, 0.0347], long: 0.27, stalk: 0.035, half: 0.43, count: 14, a: 0.42, b: 0.56, teeth: 11, bite: 0.13, veins: 7, slant: 0.75, twigs: 2, open: 0.85, pale: 0.25, wood: [0.11, 0.075, 0.045] },
};
export const LEAF_KINDS = Object.keys(LEAVES) as LeafKind[];

export const leafMeans = LEAF_KINDS.map(kind => LEAVES[kind].mean);
const { abs, sin, cos, min, max, floor, sqrt, PI } = Math, sat = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x), smooth = (a: number, b: number, x: number): number => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (x: number, y: number, s: number): number => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Soft noise 0..1: read from a table, a hash for each corner of each pixel took a third of the time. */
const DOTS = Float32Array.from({ length: 65536 }, (_, i) => hash(i & 255, i >> 8, 5));
const noise = (x: number, y: number, s: number): number => { const i = floor(x), j = floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), a = i + s * 37, b = (j + s * 11) << 8, c = b + 256; return (DOTS[(b + (a & 255)) & 65535] * (1 - u) + DOTS[(b + ((a + 1) & 255)) & 65535] * u) * (1 - v) + (DOTS[(c + (a & 255)) & 65535] * (1 - u) + DOTS[(c + ((a + 1) & 255)) & 65535] * u) * v; };

/** A leaf on the spray, all in shares of the card. */
interface Placed { x: number; y: number; dir: number; long: number; roll: number; curl: number; tone: number; under: boolean; deep: number; seed: number }
interface Twig { points: [number, number][]; from: number; to: number }
interface Spray { leaves: Placed[]; twigs: Twig[] }

function layout(kind: LeafKind, rand: () => number): Spray {
  const L = LEAVES[kind], jit = (): number => rand() * 2 - 1, twigs: Twig[] = [], leaves: Placed[] = [];
  // the middle stem stays near the middle: the next cards start on it (species.ts)
  const bend = jit() * 0.05, stem = Array.from({ length: 9 }, (_, i): [number, number] => { const t = i / 8; return [0.5 + bend * sin(t * PI * 1.3) + jit() * 0.004, t * 0.78]; });
  twigs.push({ points: stem, from: 0.0075, to: 0.003 });
  const runs = [{ points: stem, share: 1.5, side: 0 }];
  for (let i = 0; i < L.twigs; i++) {
    const at = 1 + floor(((i + 0.3 + rand() * 0.4) / L.twigs) * 5.6), side = i % 2 ? 1 : -1, reach = (0.34 + 0.12 * rand()) * (1 - at * 0.045), a = side * (0.77 + 0.4 * rand()), points: [number, number][] = [stem[at]];
    for (let k = 1; k <= 5; k++) { const [x, y] = points[k - 1], d = a * (1 - k * 0.07) + jit() * 0.08; points.push([x + (sin(d) * reach) / 5, y + (cos(d) * reach) / 5]); }
    twigs.push({ points, from: 0.0045, to: 0.0022 });
    runs.push({ points, share: 1, side });
  }
  const whole = runs.reduce((s, r) => s + r.share, 0);
  for (const r of runs) {
    const n = max(2, Math.round((L.count * r.share) / whole)), last = r.points.length - 1;
    for (let i = 0; i < n; i++) {
      const end = i === n - 1, t = end ? 1 : (r.side ? 0.22 : 0.12) + ((r.side ? 0.74 : 0.84) * (i + 0.5 * rand())) / n, f = t * last, k = min(last - 1, floor(f)), [ax, ay] = r.points[k], [bx, by] = r.points[k + 1], along = Math.atan2(bx - ax, by - ay);
      const dir = along + (end ? jit() * 0.25 : (i % 2 ? 1 : -1) * L.open * (0.75 + 0.5 * rand())) + (kind === 'birch' || kind === 'willow' ? -0.25 * along : 0);
      leaves.push({ x: ax + (bx - ax) * (f - k), y: ay + (by - ay) * (f - k), dir, long: L.long * (0.72 + 0.4 * rand()) * (end ? 0.92 : 1), roll: 0.62 + 0.38 * sqrt(rand()), curl: jit() * 0.16, tone: rand(), under: rand() < 0.17, deep: rand(), seed: floor(rand() * 1e6) });
    }
  }
  return { leaves: leaves.sort((a, b) => a.deep - b.deep), twigs };
}

/** The smooth part of an outline, half the width along the leaf: powers are too slow to take for every pixel. */
const STEPS = 1024;
const outline = (kind: LeafKind, L: Leaf): Float32Array => {
  const peak = L.a / (L.a + L.b), top = kind === 'oak' ? 1 / 1.96 : peak ** L.a * (1 - peak) ** L.b, tip = kind === 'birch' || kind === 'lime' || kind === 'hazel';
  return Float32Array.from({ length: STEPS + 2 }, (_, i) => { const t = min(1, i / STEPS); return ((L.half * t ** L.a * (1 - t) ** L.b) / top) * (tip ? 1 - 0.32 * smooth(0.62, 0.96, t) * (1 - smooth(0.96, 1, t)) : 1); }); // (a tip drawn out)
};
/** Half the width of a leaf at `s` of its length and `b` from its middle, in lengths, with its teeth or lobes. */
function halfWidth(kind: LeafKind, L: Leaf, shape: Float32Array, s: number, b: number, seed: number): number {
  const heart = kind === 'lime' ? 0.1 : kind === 'hazel' ? 0.05 : 0, t = (s + heart) / (1 + heart);
  if (t <= 0 || t >= 1) return 0;
  const i = floor(t * STEPS), full = shape[i] + (shape[i + 1] - shape[i]) * (t * STEPS - i);
  if (kind === 'oak') return full * (1 - 1.15 * (0.56 - 0.56 * sqrt(abs(sin((s - 0.32 * b + 0.05 * sin(seed)) * L.teeth * PI)))) * smooth(0.12, 0.3, s));
  const k = (s - L.slant * 0.45 * b) * L.teeth, saw = k - floor(k);
  const tooth = kind === 'aspen' ? abs(sin(k * PI)) - 0.5 : saw - 0.55 + (kind === 'birch' || kind === 'hazel' ? 0.35 * ((k * 3) % 1) - 0.17 : 0);
  return full * (1 + L.bite * tooth * (kind === 'spiraea' ? smooth(0.55, 0.75, t) : 1));
}
/** A maple leaf's five fingers: direction (cosine, sine), length, half width. */
const LOBES = [[0, 1, 0.17], [0.85, 0.86, 0.15], [-0.85, 0.86, 0.15], [1.75, 0.52, 0.11], [-1.75, 0.52, 0.11]].map(([a, l, w]) => [cos(a), sin(a), l, w]);

/** Paints a spray `n` pixels wide: encoded slopes, tone and coverage for broad leaves, RGB for needles. `size` scales the leaves. */
function paint(kind: LeafKind, spray: Spray, n: number, size: number, seed: number, single = false): Float32Array {
  const L = LEAVES[kind], out = new Float32Array(n * n * 4), put = (x: number, y: number, a: number, r: number, g: number, b: number): void => {
    const i = (y * n + x) * 4; if (a <= 0) return;
    out[i] += (r - out[i]) * a; out[i + 1] += (g - out[i + 1]) * a; out[i + 2] += (b - out[i + 2]) * a; out[i + 3] += (1 - out[i + 3]) * a;
  };
  const dim = (x: number, y: number, k: number): void => { const i = (y * n + x) * 4; out[i + 2] *= k; };
  /** A tapering line with light on one side. */
  const line = (x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, c: readonly number[], k = 1): void => {
    const W = max(w0, w1, 0.7) + 1, dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1;
    for (let y = max(0, floor(min(y0, y1) - W)); y <= min(n - 1, max(y0, y1) + W); y++) for (let x = max(0, floor(min(x0, x1) - W)); x <= min(n - 1, max(x0, x1) + W); x++) {
      const t = sat(((x - x0) * dx + (y - y0) * dy) / l2), ox = x - x0 - dx * t, oy = y - y0 - dy * t, w = w0 + (w1 - w0) * t, d = Math.hypot(ox, oy);
      const a = sat(w - d + 0.5) * min(1, w / 0.5), lit = k * (0.85 + 0.4 * sat(0.5 - ox / (w * 2 + 0.01)));
      if (kind !== 'pine') put(x, y, a, .5, .5, c[1] * lit);
      else put(x, y, a, c[0] * lit, c[1] * lit, c[2] * lit);
    }
  };
  const twig = (t: Twig): void => { for (let i = 1; i < t.points.length; i++) { const [a, b] = [t.points[i - 1], t.points[i]], w = (k: number): number => (t.from + ((t.to - t.from) * k) / (t.points.length - 1)) * n * 0.5; line(a[0] * n, a[1] * n, b[0] * n, b[1] * n, w(i - 1), w(i), L.wood); } };
  if (kind === 'pine') {
    // (needles in pairs all round each shoot, the young ones at its end lie closer and are yellower)
    let s = seed; const rand = (): number => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (const pass of [0, 1]) {
      for (const [ti, t] of spray.twigs.entries()) {
        if (pass) twig(t);
        const last = t.points.length - 1, m = ti ? 95 : 130;
        for (let i = 0; i < m; i++) {
          const f = (ti ? 0.28 : 0.4) + (ti ? 0.72 : 0.6) * sqrt(rand()), q = min(last - 1, floor(f * last)), [ax, ay] = t.points[q], [bx, by] = t.points[q + 1], g = f * last - q, along = Math.atan2(bx - ax, by - ay), x = ax + (bx - ax) * g, y = ay + (by - ay) * g;
          const dir = along + (rand() < 0.5 ? -1 : 1) * (0.18 + 0.85 * rand()) * (1.15 - 0.6 * f), long = L.long * size * (0.65 + 0.45 * rand()) * (1.05 - 0.25 * f), young = smooth(0.8, 1, f) * 0.5, k = (pass ? 0.8 : 0.42) + 0.5 * rand(), c = [0.075 + 0.075 * young + 0.03 * rand(), 0.135 + 0.06 * young, 0.05 - 0.02 * young];
          for (const pair of [-0.035, 0.035]) { const mx = x + sin(dir + pair) * long * 0.5, my = y + cos(dir + pair) * long * 0.5, d2 = dir + pair - along * 0.12; line(x * n, y * n, mx * n, my * n, n * 0.0016, n * 0.0017, c, k); line(mx * n, my * n, (mx + sin(d2) * long * 0.5) * n, (my + cos(d2) * long * 0.5) * n, n * 0.0017, n * 0.0007, c, k * 1.1); }
        }
      }
    }
    return out;
  }
  spray.twigs.forEach(twig);
  const shape = outline(kind, L);
  // Reuse only a leaf-sized working rectangle, including its shadow.
  let field = new Float32Array(0);
  for (const [order, p] of spray.leaves.entries()) {
    const dx = sin(p.dir), dy = cos(p.dir), stalk = single ? p.y : L.stalk * (0.8 + 0.5 * p.tone), long = p.long * size * n;
    // (a leaf that would stick out of the card turns down along it)
    const bx = p.x * n + dx * stalk * n, by = single ? p.y * n : p.y * n + dy * stalk * n, reach = long;
    let ux = dx, uy = dy; const tx = bx + ux * reach, ty = by + uy * reach, edge = n * 0.012;
    let len = long; for (const [a, d] of [[tx, ux], [ty, uy]]) { if (a > n - edge && d > 0) len = min(len, (n - edge - (a - d * reach)) / d); if (a < edge && d < 0) len = min(len, (edge - (a - d * reach)) / d); }
    if (len < long * 0.55) { ux = (0.5 * n - bx) / n; uy = 0.8; const h = Math.hypot(ux, uy); ux /= h; uy /= h; len = min(long * 0.8, (n - edge - by) / uy); }
    if (len < long * 0.3) continue;
    line(p.x * n, single ? 0 : p.y * n, bx, by, n * (single ? .009 : .0016), n * (single ? .006 : .0013), [L.wood[0] * 0.6 + 0.05, L.wood[1] * 0.6 + 0.075, L.wood[2] * 0.6 + 0.02]);
    const wide = kind === 'maple' ? 0.74 : L.half * 1.25, room = wide * len + 6, ex = bx + ux * len, ey = by + uy * len, x0 = max(0, floor(min(bx, ex) - room)), x1 = min(n - 1, floor(max(bx, ex) + room)), y0 = max(0, floor(min(by, ey) - room)), y1 = min(n - 1, floor(max(by, ey) + room));
    // how far inside the outline each pixel is (in pixels) and its place on the leaf: once, for the shadow and for the leaf
    const w = x1 - x0 + 1, squeeze = p.roll * len;
    const needed = w * (y1 - y0 + 1) * 3;
    if ((single || n > SMALL) && field.length < needed) field = new Float32Array(Math.ceil(needed / 65536) * 65536);
    for (let y = y0, i = 0; y <= y1; y++) for (let x = x0; x <= x1; x++, i += 3) {
      const qx = (x - bx) / len, qy = (y - by) / len, s = qx * ux + qy * uy, b = (qx * uy - qy * ux - p.curl * s * s * 0.6) / p.roll, ab = abs(b);
      let d = -9, along = s, across = b;
      if (kind !== 'maple') { if (s >= -0.12 && s <= 1 && ab < wide) d = min(halfWidth(kind, L, shape, s, ab, p.seed) - ab, s > 0 ? 9 : ab + s * 0.9 - 0.018) * squeeze; }
      else if (s * s + b * b < 1.05 && s > -0.3 && (s >= 0 || ab >= -s * 0.7)) {
        d = 0.3 - Math.hypot(s - 0.24, b);
        for (const [c, e, l, half] of LOBES) { const u = (s * c + b * e) / l, v = (b * c - s * e) / l; if (u < 0 || u > 1) continue; const t = (half * 2.1 * (u < 0.42 ? 0.55 + 1.07 * u : (1 - u) / 0.58) * (1 + 0.42 * (abs(((u * 3.4 + abs(v) * 0.6) % 1) - 0.4) - 0.25) * smooth(0.35, 0.5, u)) - abs(v)) * l; if (t > d) { d = t; along = u || s; across = v || b; } }
        d *= squeeze;
      }
      if (n <= SMALL && !single) {
        const at = (y * n + x) * 4 + 3;
        if (d > -.5) out[at] += (1 - out[at]) * sat(d + .5);
        continue;
      }
      field[i] = d; field[i + 1] = along; field[i + 2] = across;
    }
    if (n <= SMALL && !single) continue;
    const soft = 5 * (n / 1024), off = Math.round(soft);
    if (order) for (let y = y0 + off; y <= y1; y++) for (let x = x0 + off; x <= x1; x++) if (out[(y * n + x) * 4 + 3] > 0) { const d = field[((y - off - y0) * w + x - off - x0) * 3]; if (d > -soft) dim(x, y, 1 - 0.42 * sat((d + soft) / (soft * 2))); }
    const side = sin(p.dir * 2 + p.seed) > 0 ? 1 : -1, deep = .66 + .4 * order / spray.leaves.length;
    const base = (.135 + .075 * p.tone) * (.875 + .25 * ((p.seed * .618034) % 1)) * (p.under ? 1 + .35 * L.pale : 1);
    for (let y = y0, i = 0; y <= y1; y++) for (let x = x0; x <= x1; x++, i += 3) {
      const d = field[i], s = field[i + 1], b = field[i + 2]; if (d < -0.5) continue;
      const ab = abs(b), k = (s - L.slant * ab * (.78 + .34 * s) - .38 * ab * ab) * L.veins, f = k - floor(k), gap = (min(f, 1 - f) * len) / L.veins, px = single ? .76 : n / 1024;
      const rib = sat(1.5 - (ab * len * p.roll) / (px * (2.6 - 1.9 * s))) * (1 - smooth(0.9, 1, s)), vein = sat(1.2 - gap / (1.15 * px)) * smooth(0, 0.03, ab) * smooth(0, 4 * px, d) * (kind === 'willow' ? 0.35 : 0.8);
      const puff = sin(f * 2 * PI) * 0.022 * smooth(0, 0.05, ab), mott = noise(x * 0.055 * (1024 / n), y * 0.055 * (1024 / n), p.seed) - 0.5, fine = noise(x * 0.28 * (1024 / n), y * 0.28 * (1024 / n), p.seed + 7) - 0.5;
      // A folded lamina turns into the light then rolls away at its edge.
      // Modulating the fold breaks the identical stripes between secondary veins.
      const fold = side * (b > 0 ? 1 : -1) * smooth(0, .06, ab) * (.27 - .38 * smooth(.09, .43, ab) + .12 * mott);
      const lit = deep * (1 + fold + puff + 0.39 * mott + 0.17 * fine - 0.2 * (1 - smooth(0, 0.16, s)) + 0.08 * s) * (1 - 0.18 * (1 - smooth(0, 5 * px, d)));
      const v = max(rib * 0.89, vein * 0.39), old = smooth(0.7, 0.86, noise(x * 0.03 * (1024 / n), y * 0.03 * (1024 / n), p.seed + 3)) * smooth(0.6, 1, p.tone) * 0.5; // (a few tired patches)
      const tone = base * lit;
      const across = side * (.18 + (1 - p.roll) * 1.35) + fold * side + b * .36;
      const along = p.curl * 2.8 + .54 * (s - .5) + puff + vein * (f < .5 ? .085 : -.085);
      put(x, y, sat(d + .5), .5 + .41 * (uy * across + ux * along),
        .5 + .41 * (uy * along - ux * across), tone + (.285 * deep - tone) * v - old * .04);
    }
  }
  return out;
}
const covered = (px: Float32Array): number => { let c = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 0.5) c++; return (c * 4) / px.length; };

/** What the crowns need first, long before the picture is done: the spray, its size, and its alpha in small. */
export interface Sprig { kind: LeafKind; seed: number; spray: Spray; size: number; small: Uint8ClampedArray }
export const SMALL = 256;
// Fit the same layout in the worker and the close draw. Only the worker
// needs a final full-size coverage mask for the DAG.
function fitSprig(kind: LeafKind, seed: number) {
  let s = (Math.imul(seed, 2654435761) ^ Math.imul(LEAF_KINDS.indexOf(kind) + 1, 40503)) >>> 0, size = 1;
  const rand = (): number => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 4; i++) rand();
  // Fit broadleaf area cheaply, retaining the full mask for the DAG.
  // Needles are too narrow to size on the coarse grid.
  const fit = kind === 'pine' ? SMALL : SMALL / 2;
  const spray = layout(kind, rand);
  for (let i = 0; i < 2; i++) {
    const share = covered(paint(kind, spray, fit, size, seed));
    size *= min(1.4, max(0.7, sqrt(LEAVES[kind].cover / share)));
  }
  return { spray, size };
}

export function growSprig(kind: LeafKind, seed: number): Sprig {
  const { spray, size } = fitSprig(kind, seed);
  const px = paint(kind, spray, SMALL, size, seed);
  const small = new Uint8ClampedArray(px.length);
  for (let i = 3; i < px.length; i += 4) small[i] = px[i] * 255;
  return { kind, seed, spray, size, small };
}
// Shared transfer curve avoids three powers per painted pixel.
const srgb = Uint8ClampedArray.from({ length: 4097 }, (_, i) => {
  const v = i / 4096;
  return 255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055);
});
/** sRGB transfer on all channels. Broadleaf RG holds slopes and B holds normalized tone. */
export function leafPixels({ kind, seed, spray, size }: Sprig, n: number): Uint8ClampedArray<ArrayBuffer> {
  const L = LEAVES[kind], px = paint(kind, spray, n, size, seed), sum = [0, 0, 0]; let c = 0;
  const first = kind === 'pine' ? 0 : 2;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 0.5) { c++; for (let k = first; k < 3; k++) sum[k] += px[i + k] / px[i + 3]; }
  const gain = sum.map((v, k) => kind === 'pine' ? L.mean[k] * c / v : k === 2 ? .32 * c / v : 1), out = new Uint8ClampedArray(px.length);
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3]; if (a <= 0) continue;
    for (let k = 0; k < 3; k++) { const v = (px[i + k] / a) * gain[k]; out[i + k] = srgb[Math.round(sat(v) * 4096)]; }
    out[i + 3] = a * 255;
  }
  return out;
}

// Small reusable templates for the close draw. One patch is a blade including
// its stalk, or one segment of a twig. The two vec4s give its root, axis,
// width, curl, depth and tone. No geometry is kept per tree.
export function closeSprigs(seed: number) {
  const n = 128, width = 208, rows = LEAF_KINDS.length;
  const pixels = new Uint8Array(n * n * 4 * rows), layout = new Float32Array(width * 4 * rows);
  const groups = LEAF_KINDS.map((kind, layer) => {
    if (kind === 'pine') return 0;
    const { spray, size } = fitSprig(kind, seed), L = LEAVES[kind];
    // Place one upright blade on a transparent square. Leave room below the
    // shoulders for the petiole and above for trilinear filtering.
    const long = .64, stalk = L.stalk / (L.long * size);
    const base = Math.min(.33, Math.max(.16, stalk * long));
    const single = { ...spray.leaves[0], dir: 0, x: .5, y: base, long, curl: 0, roll: 1, tone: .5, under: false };
    const px = paint(kind, { leaves: [single], twigs: [] }, n, 1, seed, true);
    const offset = n * n * 4 * layer;
    let sum = 0, count = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i+3] > .5) { sum += px[i+2]; count++; }
    for (let i = 0; i < px.length; i += 4) {
      const a = px[i+3];
      pixels[offset+i] = a ? 255 * sat(px[i]/a) : 128;
      pixels[offset+i+1] = a ? 255 * sat(px[i+1]/a) : 128;
      pixels[offset+i+2] = a ? 255 * sat(px[i+2]/a * .32 * count/sum) : 82;
      pixels[offset+i+3] = 255 * a;
    }
    let at = 0;
    const add = (...v: number[]) => {
      if (at >= width / 2) throw new Error(`Sprig layout exceeds row for ${kind}`);
      layout.set(v, layer * width * 4 + at++ * 8);
    };
    // Estimate contact shade once per blade from overlap with the next
    // layer of the same spray. Preserve the tips in direct sun.
    const centres = spray.leaves.map(p => {
      const r = .52 * p.long * size + L.stalk;
      return { x: p.x + r * sin(p.dir), y: p.y + r * cos(p.dir) };
    });
    for (const [i,p] of spray.leaves.entries()) {
      const d = p.long * size / long;
      let shade = 0;
      for (let j = i + 1; j < centres.length; j++) {
        const dx = centres[j].x - centres[i].x, dy = centres[j].y - centres[i].y;
        shade += max(0, 1 - (dx * dx + dy * dy) / (d * d * .13));
      }
      const tone = (.53 + .51 * p.tone + .36 * p.deep) / (1 + .47 * shade);
      add(p.x, p.y, d * sin(p.dir), d * cos(p.dir), p.roll * .94, p.curl, p.deep, tone);
    }
    for (const t of spray.twigs) {
      const end = t.points.length - 1;
      for (let i = 0; i < end; i++) {
        const [x,y] = t.points[i], [u,v] = t.points[i+1];
        add(x,y,u-x,v-y,-(t.from + (t.to-t.from)*i/end),0,0,.40);
      }
    }
    return Math.ceil(at / 8);
  });
  return { n, rows, pixels, layout, width, groups };
}
