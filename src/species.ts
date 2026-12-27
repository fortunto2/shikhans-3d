import { crown } from './grow/crown.ts';
import type { TreeSource, TreeVariant } from './trees.ts';
import { PINE_TURN } from './forge/bark-place.ts';

type V = [number, number, number];
const add = (a: V, b: V, k = 1): V => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a: V) => mul(a, 1 / (Math.hypot(...a) || 1));
const cross = ([a, b, c]: V, [x, y, z]: V): V => [b * z - c * y, c * x - a * z, a * y - b * x];
const { sin, cos, PI } = Math;
const ray = (a: number, y = 0): V => [cos(a), y, sin(a)];
// Invented allometry except brief targets. DBH, radius, crown start,
// leader bend, terminal drop, mean card edge, main limbs, cards per spray.
export const profiles: Record<string, [number, number, number, number, number, number, number, number]> = {
  'Oak Sapling': [.14, 2.25, .52, .27, .14, .37, 17, 24],
  'Bird Cherry': [.126, 2.4, .2, .31, .48, .39, 21, 25],
  'Aspen Young': [.105, 1.7, .58, .19, .12, .33, 16, 23],
  'Maple Young': [.145, 2.15, .19, .29, .19, .41, 18, 24],
  'Snag': [.42, 2, .68, .43, 0, 0, 0, 0],
  'Oak Stand': [.48, 5.1, .53, .45, .18, .48, 29, 43],
  'Oak Open': [.65, 6.4, .31, .55, .42, .51, 30, 43],
  'Birch Old': [.32, 4.28, .52, .38, 1.06, .4, 34, 37],
  'Birch Young': [.16, 2.55, .50, .23, .72, .32, 26, 31],
  'Lime Small': [.46, 4.14, .066, .25, .52, .54, 38, 35],
  'Aspen Tall': [.29, 4.15, .6, .17, .18, .4, 30, 37],
  'Maple Norway': [.36, 4.52, .49, .33, .32, .46, 30, 43],
  'Pine Scots': [.37, 4.7, .73, .26, .06, .49, 29, 42],
  'Pine Hill': [.25, 3.85, .58, 1.36, .09, .37, 25, 35],
  'Willow River': [.53, 5.7, .18, .76, 2.1, .51, 31, 42],
  'Bush Spiraea': [.016, 1.18, .03, .05, .12, .39, 14, 20],
  'Bush Hazel': [.046, 2.05, .04, .14, .16, .49, 18, 23],
  'Bush Willow': [.034, 1.98, .03, .16, .36, .45, 17, 22],
};

export function generateTree(v: TreeVariant): TreeSource {
  const [dbh, R, start, bend, drop, size, count, cards] = profiles[v.preset];
  let seed = v.seed;
  const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  const jitter = () => rand() * 2 - 1;
  const bush = v.preset.startsWith('Bush'), pine = v.leaf === 'pine', oak = v.leaf === 'oak';
  const stand = !bush && !pine && v.leaf !== 'willow' && v.preset !== 'Oak Open' && !v.preset.startsWith('Lime');
  const lime = v.leaf === 'lime';
  const dead = v.preset === 'Snag';
  const H = v.height, depth = H * (1 - start), lead = H - size * .76;
  const { tube, card, finish } = treeMesh(v, rand, stand);
  function centre(y: number): V {
    const t = y / lead;
    if (v.preset === 'Pine Hill') return [bend * (3.3 * t + .32 * sin(t * 7)), y, bend * t * sin(5 * t)];
    const lean = 1.35;
    return [bend * t * (lean + sin(t * 5) + .19 * sin(t * 14)), y, bend * t * (sin(t * 6) + .6)];
  }
  const ys = [0, .24, .54, .88, 1.3, ...Array.from({ length: 24 }, (_, i) => 1.3 + (lead - 1.3) * (i + 1) / 24)];
  const spine = ys.map(centre);
  if (!bush) {
    tube(
      spine,
      ys.map((y) => dbh * .5 * (y < 1.3 ? 1 + .34 * (1 - y / 1.3) ** 3 : Math.pow(1 - (dead ? .61 : .99) * (y - 1.3) / (lead - 1.3), .68))),
      16,
      true,
    );
  }
  // Lateral roots dip below the planting offset. Uneven lengths follow
  // the main flutes rather than forming a circular skirt.
  if (!bush && dbh > .25) {
    for (let j = 0; j < 5; j++) {
      const dir = ray(-j * 2 * PI / 5), reach = dbh * (1.33 + .35 * sin(v.seed + j * 4));
      const p = add(centre(.33), dir, dbh * .63), q = add(centre(.16), dir, reach);
      tube([centre(.79), p, q, add(q, [0, -1, 0], .14)], [.19, .23, .09, .012].map((f) => f * dbh), 6, false, -3);
    }
  }
  if (dead) tube([centre(H - .12), centre(H)], [dbh * .27, .001], 12, true);
  // Low willow forks lean apart before turning back up towards the light.
  const stems = [spine];
  if (!bush && v.leaf === 'willow') {
    for (let j = 0; j < 3; j++) {
      const stem = spine.map((p) => add(p, ray(j * 2.094 + .45), R * .57 * (1 - Math.exp(-p[1] / 5))));
      stems.push(stem);
      tube(stem, ys.map((y) => dbh * .29 * (1 - .98 * y / lead)), 8);
    }
  }
  function anchor(y: number, stem = spine) {
    const k = ys.findIndex((h) => h >= y);
    if (k <= 0) return spine[0];
    return add(stem[k - 1], add(stem[k], stem[k - 1], -1), (y - ys[k - 1]) / (ys[k] - ys[k - 1]));
  }
  if (dead) {
    for (let i = 0; i < 11; i++) {
      const t = .27 + .68 * rand(), base = anchor(t * H);
      const a = rand() * 2 * PI, len = .39 + rand() * 1.75;
      const mid = add(base, ray(a, .52), len * .6);
      const tip = add(mid, ray(a + jitter() * .55, .16 + jitter() * .62), len * .4);
      const r = dbh * (1 - t) * .29;
      tube([base, mid, tip, add(tip, ray(a, .42), r)], [r, r * .6, r * .29, .002], 5);
      if (i % 2) tube([mid, add(mid, ray(a + .62, 1), len * .31)], [r * .28, .001], 3);
    }
  } else if (bush) {
    const wand = v.leaf === 'spiraea', hazel = v.leaf === 'hazel';
    const lean = rand() * 2 * PI;
    for (let i = 0; i < count; i++) {
      const a = lean + i * 2.4 + jitter() * .48;
      const spread = i === 0 ? .19 : .55 + .5 * rand();
      const reach = R * spread * (1 + .21 * cos(a - lean));
      const high = (H - size * .5) * (i === 0 ? 1 : i % 5 === 2 ? .37 + .14 * rand() : 1.08 - .25 * spread * spread + .09 * jitter());
      const bow = Math.min(high * .46, (drop + (hazel ? .17 : .29) * reach) * spread);
      const path: V[] = [];
      const sway = jitter() * .14;
      for (let j = 0; j <= 6; j++) {
        const t = j / 6;
        const p = add(mul(ray(a), reach * (.06 + t * (1.52 - .58 * t))), ray(a + 1.57), sway * sin(t * PI));
        p[1] = high * (1 - (1 - t) ** (wand ? 1.23 : 1.48)) - bow * t ** 4;
        path.push(p);
      }
      tube(path, path.map((_, j) => dbh * (.53 - .08 * j)), 5);
      for (let j = 0; j < 8; j++) {
        const base = path[j === 0 ? 1 : 2 + Math.floor(j * .59)];
        const dir = a + (j % 2 ? 1 : -1) * (.6 + rand());
        const L = R * (wand ? .095 : .14) * (1 + rand() * 1.55);
        const mid = add(base, ray(dir, .52), L * .58);
        const end = add(mid, ray(dir + .23, -drop / R), L * .42);
        tube([base, mid, end], [dbh * .18, dbh * .09, .001], 3);
        // Older side shoots shed leaves in the shade. Leave a dry spur.
        if (j === 0 && rand() < .18) continue;
        for (let k = 0; k < Math.ceil(cards * .24); k++) {
          const t = Math.sqrt(rand()), p = add(mid, add(t < .5 ? base : end, mid, -1), Math.abs(2 * t - 1));
          card(p, ray(dir + (hazel ? (k % 2 ? 1 : -1) * (.38 + rand()) : jitter()), (wand ? .83 : .19) + jitter() * .68));
        }
      }
    }
  } else {
    const height = (t: number) => lead - depth * (1 - t) * (pine ? .64 : 1);
    const shoots = crown(
      rand,
      count,
      R,
      v.leaf,
      (t) => anchor(Math.max(1.42, height(t) - depth * (pine ? .45 : oak ? .26 : .19)), stems[Math.floor(t * count) % stems.length]),
      (t) => centre(height(t)), stand,
    );
    for (const { path, level: t, angle, live } of shoots) {
      for (const p of path.slice(1)) p[1] = Math.min(H - .1, Math.max(.06, p[1]));
      const thick = dbh * (oak ? .21 : .128) * (1 - .66 * t) * (live ? 1 : .48);
      tube(path, path.map((_, i) => thick * (1 - .93 * i / (path.length - 1))), stand ? 4 : 5, false, -2);
      if (!live) continue;
      for (let j = 0; j < 7; j++) {
        const a = angle + (j % 2 ? 1 : -1) * (.42 + rand() * .8);
        const base = path[Math.round((path.length - 1) * (stand ? .68 + j * .053 : .44 + j * .093))];
        const len = (.14 + .15 * rand()) * R * (pine ? 1.48 : lime ? 1.28 : 1);
        const ext = ray(a, jitter() * (pine ? .12 : .83) + .24);
        const tip = add(base, ext, len);
        const hang = drop * (.39 + .86 * rand());
        tip[1] -= hang;
        // (falls away as it goes out: a stick with a hook at its end looked broken)
        const twig = [base, ...[.4, .74].map((f) => add(add(base, ext, len * f * (1 + .3 * (1 - f))), [0, -hang * f * f, 0])), tip];
        for (const p of twig.slice(1)) p[1] = Math.min(H - .12, Math.max(.07, p[1]));
        // A nearly straight terminal shoot needs just one bend. Keep the
        // intermediate attachment on the simplified segment.
        if (stand && hang < len * .65) {
          twig[2] = add(twig[1], add(tip, twig[1], -1), .34 / .6);
          tube([base, twig[1], tip], [.29, .2, .036].map(k => k * thick), 3);
        } else tube(twig, [.29, .2, .11, .036].map((k) => k * thick), 3);
        // Secondary cards start on the central stem of a previous card.
        let joint = base;
        const density = (pine || oak || v.leaf === 'birch' ? 1 : .83) * (.66 + rand() * .34);
        const plane = jitter() * .32;
        for (let m = 0; m < cards * density * (stand ? .58 : 1); m++) {
          const f = m === 0 ? 3 : m === 1 ? .35 : 3 * (pine ? rand() : Math.sqrt(rand()));
          const q = Math.min(2, Math.floor(f));
          let p = add(twig[q], add(twig[q + 1], twig[q], -1), f - q);
          // Alternate fans on the twig, dipping further under a hanging tip.
          const pitch = pine ? .28 : v.leaf === 'birch' || drop > .8 ? .23 - f * .5 : .18 + plane;
          const dir = ray(a + (m % 2 ? 1 : -1) * (.35 + rand() * 1.92), pitch + jitter() * (pine ? .26 : .76));
          if (m > 1 && m % (lime ? 4 : 3) !== 2) p = joint;
          joint = card(p, dir);
        }
      }
    }
  }
  if (!bush && !dead) { for (let i = 0; i < 24; i++) card(centre(lead), ray(i * 2.4, stand ? .38 + i * .047 : 1.5)); }
  // Broken shaded branches leave a collar and occasionally a dry fork.
  if (!bush) {
    for (let i = 0; i < 7; i++) {
      const y = 1.45 + rand() * Math.max(.8, H * start - 1.45);
      const root = anchor(y), a = rand() * 2 * PI, r = dbh * (.055 + .038 * rand());
      const elbow = add(root, ray(a, .38), dbh * .66);
      const tip = add(elbow, ray(a + jitter() * .32, jitter() * .43), i < 2 ? .5 + rand() * .77 : r * 2);
      tube([root, elbow, tip, add(tip, ray(a, .45), r)], [2 * r, r, r * .45, .001], 5, false, -2);
      if (i < 2) tube([elbow, add(elbow, ray(a + .5, .67), .38)], [r * .62, .001], 3, false, -2);
    }
  }
  return finish();
}

function treeMesh(v: TreeVariant, rand: () => number, stand: boolean) {
  const [dbh, R, start, , , size] = profiles[v.preset];
  const H = v.height, depth = H * (1 - start), pine = v.leaf === 'pine', birch = v.leaf === 'birch';
  const jitter = () => rand() * 2 - 1;
  const bp: number[] = [], bn: number[] = [], bu: number[] = [], idx: number[] = [];
  const lp: number[] = [], ln: number[] = [], lu: number[] = [];
  // Transport the radial frame down each curved limb.
  // `turn`: where the thin bark of a pine or a birch begins on a branch (0: on it from its foot; below 0: that many metres out).
  function tube(path: V[], radii: number[], n: number, trunk = false, turn = 4) {
    let axis: V = [1, 0, 0], dist = 0;
    path.forEach((p, i) => {
      const prev = path[i - 1] || p, dir = unit(add(path[i + 1] || p, prev, -1));
      if (i === 0 && Math.abs(dir[0]) > .9) axis = [0, 0, 1];
      const side = unit(cross(dir, axis));
      axis = cross(side, dir);
      dist += Math.hypot(...add(p, prev, -1));
      const base = bp.length / 3;
      for (let j = 0; j <= n; j++) {
        const angle = 2 * PI * j / n;
        const normal = trunk ? ray(-angle) : add(mul(axis, cos(angle)), side, sin(angle));
        // Buttresses continue up the bole as shallow flutes.
        const flare = trunk ? Math.exp(-p[1] / .52) : 0;
        const ridge = cos(angle * 5 + p[1] * .62) + .46 * sin(angle * 3);
        const vertex = add(p, normal, radii[i] * (trunk ? 1 + .044 * ridge + flare * (.6 + .37 * ridge) : 1));
        if (trunk) normal[1] = flare * .56;
        vertex[1] = Math.max(0, Math.min(H - .04, vertex[1]));
        bp.push(...vertex);
        bn.push(...normal);
        // (a pine's coordinate tells its shader where the thin orange bark begins: from half its height up, and on every branch)
        const wraps = trunk && dbh > .4 ? 2 : 1;
        bu.push(
          // Whole repeats tag the bole for the damp foot in bark-look.
          j / n * wraps - (trunk && path[0][1] === 0 ? 3 : 0),
          pine
            ? PINE_TURN + (trunk ? (p[1] - H * .52) / 1.65 : 4 + dist / .87)
            : birch && !trunk
            ? PINE_TURN + turn + dist / .87
            : dist / (trunk ? (wraps === 2 ? 1.19 : 1.65) : .87),
        );
        if (i && j < n) {
          const b = base + j, a = b - n - 1;
          idx.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
    });
  }
  // Use the existing grouped-quad LOD. Fewer shoots keep the vertex budget
  // unchanged. Keep both halves together when clamping to the ground.
  const bent = v.preset.startsWith('Bush');
  const stride = bent ? 24 : 12;
  function card(p: V, dir: V) {
    const d = Math.min(.55, Math.max(.25, size * (stand ? 1.23 : 1) * (1 + jitter() * .16)));
    const up = unit(dir), right = unit(cross(up, ray(rand() * 6.28, jitter())));
    const outward = unit([p[0], (p[1] - H + depth * .56) * R / depth + R * .43, p[2]]);
    // At crown scale, carry light across adjacent sprays. Preserve folded shrubs.
    const normal = unit(add(outward, cross(right, up), bent ? .39 : .09));
    const sections = bent ? 2 : 1;
    for (let j = 0; j < sections; j++) for (const [u, y] of [[0, 1], [0, 0], [1, 0], [1, 1]]) {
      const t = (j + y) / sections;
      const point = add(add(p, right, (u - .5) * d), up, t * d);
      if (bent) point[1] += d * t * (.3 - .45 * t);
      // On tall trees the two triangles can twist about their diagonal
      // without another vertex. Keep the twig attachment fixed.
      else if (t) point[1] -= d * (.065 + (u - .5) * .18);
      lp.push(...point);
      // Let the far ends of a spray catch light and curl its sides apart.
      const fan = add(add(normal, right, (u - .5) * (bent ? .68 : .18)), up, (t - .5) * (bent ? .78 : .22));
      ln.push(...unit(fan));
      lu.push(u, t);
    }
    const at = .57 + .26 * rand(), joint = add(p, up, d * at);
    if (!bent) joint[1] -= d * (.065 * at - .09 * (1 - at));
    return joint;
  }
  function finish(): TreeSource {
    // Translate complete quads at the ground and crown boundaries.
    let high = 0, top = 0;
    for (let i = 1; i < lp.length; i += stride) {
      const ys = [];
      for (let j = i; j < i + stride; j += 3) ys.push(lp[j]);
      const dy = Math.max(.01 - Math.min(...ys), Math.min(0, H - Math.max(...ys)));
      for (let j = i; j < i + stride; j += 3) lp[j] += dy;
      if (Math.max(...ys) + dy > high) {
        high = Math.max(...ys) + dy;
        top = i;
      }
    }
    if (lp.length) { for (let j = top; j < top + stride; j += 3) lp[j] += H - high; }
    let radius = 0;
    for (const p of [bp, lp]) {
      for (let i = 0; i < p.length; i += 3) {
        radius = Math.max(radius, Math.hypot(p[i], p[i + 1] - H / 2, p[i + 2]));
      }
    }
    const F = Float32Array;
    return {
      height: H,
      radius,
      bark: { pos: new F(bp), nrm: new F(bn), uv: new F(bu), idx: new Uint32Array(idx) },
      leaves: { pos: new F(lp), nrm: new F(ln), uv: new F(lu), vpl: stride / 3 },
    };
  }
  return { tube, card, finish };
}
