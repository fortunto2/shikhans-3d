// Recipes of the hill's stone: height in millimetres, tone and warmth of the colour. `k` holds what the recipe file says.
@group(0) @binding(1) var raw: texture_storage_2d<rgba16float, write>;
struct Stone { h: f32, tone: f32, warm: f32, dark: f32 };

/** Solution holes: four sizes, thicker along the beds, drawn out and joined in twos. */
fn pits(p0: vec2f, much: f32) -> f32 {
  let p = p0 + vec2f(ns(p0, 9.0, 31u), ns(p0, 8.0, 32u)) * 1.5 + vec2f(ns(p0, 4.0, 33u), ns(p0, 3.6, 34u)) * 0.4;
  var deep = 0.0;
  let cells = array<i32, 4>(7, 32, 64, 110); let lo = array<f32, 4>(7.0, 3.4, 1.4, 0.55); let hi = array<f32, 4>(12.5, 9.0, 4.8, 2.3); let share = array<f32, 4>(0.44, 0.72, 0.96, 1.0);
  for (var s = 0u; s < 4u; s++) {
    let n = vec2i(cells[s]); let w = T / f32(cells[s]); let here = vec2i(floor(p / w));
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = here + vec2i(x, y); let r = rnd(c, n, 40u + s); let q = rnd(c, n, 50u + s); let z = rnd(c, n, 60u + s);
      var at = (vec2f(c) + r.xy) * w;
      let band = ns2(at, vec2f(275.0, 112.0), 35u) + 0.74 * ns2(at, vec2f(152.0, 15.0), 36u);
      if (r.z > share[s] * much * clamp(0.32 + band * 1.6, 0.0, 1.8)) { continue; }
      var a = mix(lo[s], hi[s], q.x * q.x); let turn = -0.13 + bell(z) * 0.42;
      for (var j = 0; j < 4; j++) {
        if (j > 0) { if (q.z > 0.5 / f32(j)) { break; } let g = turn + (fract(z.z * f32(j * 13)) - 0.5) * 1.5; at += vec2f(cos(g), sin(g)) * a * 1.1; a *= 0.84; }
        let d = turned(away(p, at), turn); let far = length(vec2f(d.x, d.y * mix(1.0, 2.2, q.y))) / a;
        deep = max(deep, pow(sat((1.0 - far) * mix(1.4, 4.0, z.x)), 0.65) * mix(0.45, 1.35, z.y) * a);
      }
    } }
  }
  return deep;
}
/** Cracks: long open ones that wander and fork, hairlines between them. x: how deep, y: how far it has sunk along an open one. */
fn cracks(p0: vec2f) -> vec2f {
  let p = p0 + vec2f(ns(p0, 120.0, 70u), ns(p0, 105.0, 69u)) * 17.0 + vec2f(ns(p0, 38.0, 71u), ns(p0, 31.0, 72u)) * 7.0 + vec2f(ns(p0, 9.0, 73u), ns(p0, 8.0, 74u)) * 1.9;
  var o = vec2f(0.0);
  for (var s = 0u; s < 2u; s++) {
    let cells = select(5, 2, s == 0u); let n = vec2i(cells); let w = T / f32(cells); let here = vec2i(floor(p / w));
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = here + vec2i(x, y); let r = rnd(c, n, 75u + s * 3u); let q = rnd(c, n, 76u + s * 3u); if (r.z > select(0.6, 0.85, s == 0u)) { continue; }
      let long = select(mix(60.0, 260.0, q.z), mix(380.0, 800.0, q.z), s == 0u); let wide = select(mix(0.9, 2.2, q.y), mix(2.6, 6.5, q.y), s == 0u);
      var d = turned(away(p, (vec2f(c) + r.xy) * w), -0.39 + (q.x - 0.5) * 1.3 * step(0.45, q.y));
      // (it forks: a thinner arm leaves it past the middle)
      let arm = turned(d - vec2f((r.x - 0.3) * long * 0.8, 0.0), mix(0.35, 0.9, r.y) * select(1.0, -1.0, q.x > 0.5));
      let body = sat(1.15 - abs(d.y) / (wide * (0.55 + 0.45 * sat(1.0 - abs(d.x) / long)))) * sat((1.0 - abs(d.x) / long) * 4.0);
      let fork = sat(1.1 - abs(arm.y) / (wide * 0.6)) * sat((1.0 - arm.x / (long * 0.5)) * 3.0) * step(0.0, arm.x);
      let open = select(0.45, 1.0, s == 0u); o.x = max(o.x, max(body, fork * 0.7) * mix(9.0, 24.0, q.x) * open);
      if (s == 0u) { o.y = max(o.y, sat(1.0 - abs(d.x) / long) * exp(-max(d.y, 0.0) / 46.0) * step(0.0, d.y) * mix(0.0, 5.0, q.z)); }
    } }
  }
  return o;
}
/** Angular plates broken off along the cleavage: how deep the break lies at `p`. */
fn plates(p0: vec2f, worn: f32) -> f32 {
  let p = p0 + vec2f(ns(p0, 21.0, 81u), ns(p0, 19.0, 82u)) * 3.4 + vec2f(ns(p0, 5.6, 83u), ns(p0, 5.2, 84u)) * 1.5;
  var deep = 0.0;
  let cells = array<i32, 3>(4, 21, 56); let lo = array<f32, 3>(92.0, 13.0, 4.0); let hi = array<f32, 3>(350.0, 80.0, 28.0); let share = array<f32, 3>(0.8, 0.95, 0.9);
  for (var s = 0u; s < 3u; s++) {
    let n = vec2i(cells[s]); let w = T / f32(cells[s]); let here = vec2i(floor(p / w));
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = here + vec2i(x, y); let r = rnd(c, n, 85u + s); let q = rnd(c, n, 90u + s); let z = rnd(c, n, 95u + s);
      if (r.z > share[s] * job.k[1].x || (s > 0u && worn < 0.3 && q.z > 0.06)) { continue; }
      let a = mix(lo[s], hi[s], q.x * q.x); let d = turned(away(p, (vec2f(c) + r.xy) * w), -0.54 + bell(z) * 0.35);
      let u = vec2f(d.x / a, d.y / (a * mix(0.16, 0.52, q.y)));
      var e = min(0.84 - abs(u.x), 0.9 - abs(u.y));
      for (var j = 0; j < 4; j++) { let g = f32(j) * 1.571 + 0.25 + fract(z.x * f32(j * 7 + 3)) ; e = min(e, mix(0.54, 1.17, fract(z.y * f32(j * 5 + 2))) - u.x * cos(g) - u.y * sin(g)); }
      deep = max(deep, sat(e * a / mix(1.0, 8.0, z.z)) * sat(0.59 + 0.46 * u.x + 0.28 * u.y) * min(24.0, a * 0.36) * mix(0.6, 1.4, q.y));
    } }
  }
  return deep;
}
fn grainOf(p: vec2f) -> f32 { return rnd(vec2i(floor(p * f32(job.size) / T)), vec2i(i32(job.size)), 5u).x * 2.0 - 1.0; }

/** Weathered reef limestone: a dense pale face full of holes, broken plates where the cleavage opens. */
fn reef(p: vec2f) -> Stone {
  let pit = pits(p, job.k[0].x); let split = cracks(p) * job.k[0].y; let crack = split.x;
  let field = 0.85 * ns2(p, vec2f(152.0, 136.0), 11u) + 0.57 * ns2(p + vec2f(0.0, p.x), vec2f(164.0, 57.0), 12u) + 0.26 * ns2(p, vec2f(21.0, 11.0), 13u) + 0.15 * ns(p, 6.0, 14u) + 0.075 * ns(p, 2.5, 15u);
  let worn = sat((field - job.k[0].z) * 1.34 + 0.5); let plate = plates(p, worn);
  let g = grainOf(p); let m = ns(p, 2.6, 16u); let w = ns(p, 15.0, 17u); let s6 = ns(p, 6.0, 18u);
  let broken = worn * (4.0 + 0.76 * w + 0.48 * s6 + 0.23 * m);
  let grain = (g * 0.14 + 0.12 * m + 0.25 * s6 + 0.33 * w) * sat(0.62 + 0.21 * ns(p, 72.0, 19u) + worn) * job.k[0].w;
  var o: Stone;
  o.h = 2.6 * ns(p, 410.0, 28u) + 2.15 * ns(p, 163.0, 20u) + 0.95 * ns(p, 64.0, 21u) - split.y - broken - plate * sat(0.35 + 0.24 * worn + 0.12 * w + 0.07 * m) + grain - pit - crack;
  o.dark = 0.24 * sat(pit / 3.8) + 0.24 * sat(crack / 4.5) + 0.034 * worn + 0.02 * sat(plate / 5.0);
  o.tone = 0.012 * g + 0.016 * m + 0.012 * w + 0.022 * ns(p, 122.0, 22u) + 0.016 * ns(p, 45.0, 23u) + 0.010 * ns(p, 9.0, 24u);
  o.warm = 0.016 * ns(p, 82.0, 25u) + 0.008 * ns(p, 24.0, 26u) - worn * 0.010 + (0.045 + 0.07 * sat(pit / 9.0)) * sat(ns(p, 200.0, 27u) - 0.1);
  return o;
}

/** The nearest and the second nearest of scattered points, in cells, and the nearest one's number. */
struct Near { a: f32, b: f32, id: f32 };
fn near(p: vec2f, cells: i32, salt: u32) -> Near {
  let q = p / T * f32(cells); let here = vec2i(floor(q)); var o = Near(9.0, 9.0, 0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = here + vec2i(x, y); let r = rnd(c, vec2i(cells), salt); let d = distance(q, vec2f(c) + mix(vec2f(0.1), vec2f(0.9), r.xy));
    if (d < o.a) { o.b = o.a; o.a = d; o.id = r.z; } else if (d < o.b) { o.b = d; }
  } }
  return o;
}
fn dome(n: Near) -> f32 { return sqrt(max(1.0 - n.a * n.a * 1.25, 0.0)) * sat((n.b - n.a) * 5.0 + 0.25); }

/** Rounded lumps with a soft crease where the noise crosses nought. */
fn soft(n: f32) -> f32 { return sqrt(n * n + 0.09) - 0.3; }

/** Knobbly crust: domes on domes, vugs between them, smooth grey skins where it has been rubbed. */
fn crust(p0: vec2f) -> Stone {
  let p = p0 + vec2f(ns(p0, 46.0, 101u), ns(p0, 41.0, 102u)) * 7.0 + vec2f(ns(p0, 13.0, 103u), ns(p0, 12.0, 104u)) * 2.4;
  let lie = ns(p, 210.0, 105u) + 0.5 * ns(p, 90.0, 106u); let skin = smoothstep(0.35, 0.95, ns(p, 190.0, 107u) + 0.35 * ns(p, 40.0, 108u));
  let big = near(p, 46, 110u); let mid = near(p, 118, 111u); let small = near(p, 230, 112u); let m = ns(p, 3.0, 113u); let g = grainOf(p0); let s8 = ns(p, 8.0, 114u);
  let hole = near(p + vec2f(ns(p, 17.0, 115u), ns(p, 16.0, 116u)) * 9.0, 7, 117u);
  let vug = select(0.0, smoothstep(0.069, 0.032, hole.a + 0.03 * ns(p, 9.0, 109u)), hole.id < 0.14 * job.k[0].x) * (1.0 - skin * 0.8);
  let puff = 4.6 * soft(ns(p, 58.0, 98u)) + 3.4 * soft(ns(p, 27.0, 99u)) + 2.2 * soft(ns(p, 12.0, 97u)) + 0.9 * soft(ns(p, 6.5, 96u));
  let knobs = (puff * 0.8 + 2.2 * dome(big) * step(0.45, big.id) + 1.5 * dome(mid) * step(0.35, mid.id) + 0.6 * dome(small)) * (0.8 + 0.35 * ns(p, 90.0, 100u));
  let pit = pits(p0, 0.35);
  var o: Stone;
  o.h = 2.6 * lie + mix(knobs, 5.4 + 0.16 * knobs, skin) - 19.0 * vug * (0.8 + 0.1 * m) - pit * 0.8 + (0.3 * m + 0.2 * g + 0.35 * s8) * (1.0 - 0.6 * skin) - cracks(p0).x * job.k[0].y * 0.6;
  o.dark = 0.2 * vug + 0.055 * sat(1.0 - puff / 3.0) * (1.0 - skin) + 0.26 * sat(pit / 4.0);
  o.tone = 0.05 * (big.id - 0.5) + 0.03 * (mid.id - 0.5) + 0.014 * m + 0.012 * g + 0.02 * ns(p, 110.0, 118u) - 0.015 * skin;
  o.warm = 0.02 + 0.024 * ns(p, 75.0, 119u) + 0.01 * s8 + 0.022 * (big.id - 0.5) - 0.045 * skin + 0.06 * vug;
  return o;
}

/** Chips of five sizes, the later on top of the earlier, on beige fines. */
fn scree(p0: vec2f) -> Stone {
  let p = p0 + vec2f(ns(p0, 4.0, 121u), ns(p0, 3.6, 122u)) * 0.35;
  let cells = array<i32, 5>(170, 87, 44, 22, 10); let lo = array<f32, 5>(2.0, 6.0, 13.0, 24.0, 40.0); let hi = array<f32, 5>(6.5, 15.0, 29.0, 44.0, 84.0); let share = array<f32, 5>(0.98, 0.95, 0.75, 0.5, 0.36);
  let bed = ns2(p, vec2f(126.0, 71.0), 123u); let fines = -1.0 + ns(p, 12.0, 124u) * 0.9 + ns(p, 2.5, 125u) * 0.35 + grainOf(p0) * 0.2;
  var h = fines; var tone = -0.105; var id = 0.5; var rim = 0.0;
  for (var s = 0u; s < 5u; s++) {
    let n = vec2i(cells[s]); let w = T / f32(cells[s]); let here = vec2i(floor(p / w));
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = here + vec2i(x, y); let r = rnd(c, n, 130u + s); let q = rnd(c, n, 136u + s); let z = rnd(c, n, 142u + s);
      if (r.z > share[s] * job.k[0].x * select(1.0, 0.45, bed < -0.9)) { continue; }
      let a = mix(lo[s], hi[s], q.x * q.x); let b = a * mix(0.34, 0.95, q.y); let d = turned(away(p, (vec2f(c) + r.xy) * w), -0.31 + bell(z) * 1.1); let u = vec2f(d.x / a, d.y / b);
      if (dot(u, u) > 1.7) { continue; }
      let lift = mix(0.15, 0.43, q.z) * pow(a, 0.89) + mix(0.2, 2.6, z.x); let tilt = b * ((z.y - 0.5) * 0.42 * u.x + (z.z - 0.5) * 0.4 * u.y);
      var top = lift + tilt; var e = 9.0;
      for (var j = 0; j < 6; j++) { let g = f32(j) * 1.047 + (fract(z.x * f32(j * 11 + 5)) - 0.5) * 0.7; let k = mix(0.58, 0.99, fract(z.y * f32(j * 7 + 3))) - cos(g) * u.x - sin(g) * u.y; e = min(e, k); top = min(top, lift + b * (mix(-0.4, 0.02, fract(z.z * f32(j * 5 + 2))) + k * mix(0.7, 2.8, fract(q.z * f32(j * 3 + 2))))); }
      if (e > 0.0 && top > h) { h = top; tone = clamp((q.y + z.y + r.x - 1.3) * 0.11, -0.115, 0.13); id = z.x; rim = sat(1.0 - e * b / 1.6); }
    } }
  }
  let lie = 1.7 * ns(p, 101.0, 126u) + 0.8 * ns(p, 31.0, 127u); let m = ns(p, 3.0, 128u);
  var o: Stone;
  o.h = h + lie + 0.12 * grainOf(p0) + 0.12 * m; o.tone = tone + 0.012 * m + 0.03 * ns(p, 140.0, 129u) + 0.02 * ns(p, 46.0, 132u) + 0.02 * rim; o.warm = 0.012 + 0.018 * ns(p, 170.0, 133u) + 0.022 * (id - 0.5) + select(0.0, 0.045, h == fines) + 0.01 * ns(p, 60.0, 131u); o.dark = select(0.0, 0.03, h == fines);
  return o;
}

/** What once lived there: ribbed shells and their moulds, slivers, ringed stems, netted fans, chambered coils. */
struct Shape { h: f32, tone: f32, in: f32 };
fn shells(p: vec2f) -> Shape {
  var o = Shape(0.0, 0.0, 0.0); let swarm = ns(p, 260.0, 150u);
  { let n = vec2i(15); let w = T / 15.0; let here = vec2i(floor(p / w)); // ribbed fans
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = here + vec2i(x, y); let r = rnd(c, n, 151u); let q = rnd(c, n, 152u); let z = rnd(c, n, 153u);
      if (r.z > 0.34 * job.k[1].y * (1.0 + 0.6 * swarm)) { continue; }
      let a = mix(13.0, 38.0, q.x * q.x); let u = turned(away(p, (vec2f(c) + r.xy) * w), q.y * 6.283) / vec2f(a, a * mix(0.75, 1.1, q.z)); let d = length(u); let far = length(vec2f(u.y, u.x + 0.84)); let th = atan2(u.y, u.x + 0.84);
      let ribs = cos(th * floor(mix(16.0, 30.0, z.x))); let f = sat((1.0 - d + 0.035 * ribs) * a * 0.5) * sat((0.78 - abs(th)) * 8.0) * sat(far * 3.0);
      if (f <= 0.0) { continue; }
      let side = select(1.0, -0.8, z.y < 0.32); o.h += side * f * a * 0.78 * (0.26 * sat(1.0 - d * d) + 0.055 * ribs + 0.09) + f * cos(far * 31.0) * 0.2; o.tone += f * (select(-0.13, 0.05, side > 0.0) + 0.075 * ribs + 0.03 * cos(far * 31.0)); o.in = max(o.in, f);
    } } }
  { let n = vec2i(19); let w = T / 19.0; let here = vec2i(floor(p / w)); // slivers of shell, edge on
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = here + vec2i(x, y); let r = rnd(c, n, 154u); let q = rnd(c, n, 155u); if (r.z > 0.4 * job.k[1].y * (1.0 + 0.5 * swarm)) { continue; }
      let a = mix(9.0, 40.0, q.x * q.x); let d = turned(away(p, (vec2f(c) + r.xy) * w), q.y * 6.283); let f = sat(1.7 - abs(length(d * vec2f(1.0, mix(0.8, 1.5, q.z))) - a) * 0.8) * sat((cos(atan2(d.y, d.x)) - mix(-0.3, 0.6, r.x)) * 5.0);
      o.h += f * 2.4; o.tone += f * 0.10; o.in = max(o.in, f);
    } } }
  { let n = vec2i(9); let w = T / 9.0; let here = vec2i(floor(p / w)); // ringed stems
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = here + vec2i(x, y); let r = rnd(c, n, 156u); let q = rnd(c, n, 157u); let z = rnd(c, n, 158u); if (r.z > 0.36 * job.k[1].y) { continue; }
      let long = mix(26.0, 74.0, q.x); let wide = mix(5.5, 11.0, z.x); var d = turned(away(p, (vec2f(c) + r.xy) * w), q.y * 6.283); d.y += d.x * d.x / long * (q.z - 0.5) * 0.7;
      let f = sat((1.0 - abs(d.y) / wide) * 4.0) * sat((long - abs(d.x)) * 0.6); if (f <= 0.0) { continue; }
      let ring = cos(d.x / wide * 7.0); o.h += f * (sqrt(max(1.0 - d.y * d.y / wide / wide, 0.0)) * wide * 0.7 + 0.7 * ring); o.tone += f * (0.05 + 0.08 * ring); o.in = max(o.in, f);
      let hole = length((d - vec2f(long, 0.0)) / wide); if (hole < 1.0) { o.h -= 2.5 * sat((0.42 - hole) * 5.0); o.tone -= 0.12 * sat((0.42 - hole) * 5.0); }
    } } }
  { let n = vec2i(4); let w = T / 4.0; let here = vec2i(floor(p / w)); // netted fans
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = here + vec2i(x, y); let r = rnd(c, n, 159u); let q = rnd(c, n, 160u); if (r.z > 0.22 * job.k[1].y) { continue; }
      let a = mix(31.0, 83.0, q.x); let d = turned(away(p, (vec2f(c) + r.xy) * w), q.y * 6.283); let far = length(d + vec2f(a * 0.6, 0.0)); let th = atan2(d.y, d.x + a * 0.6);
      let f = sat((a - length(d * vec2f(1.0, 1.25)) + 6.0 * ns(p, 20.0, 161u)) * 0.12) * sat((0.4 + q.z * 0.41 - abs(th)) * 6.0); if (f <= 0.0) { continue; }
      let bars = floor(mix(60.0, 90.0, q.z)); let net = max(sat((cos(th * bars) + 0.15) * 1.5), 0.75 * sat(cos(far * 0.72 + select(0.0, 3.14, fract(th * bars / 12.566) > 0.5)) * 2.0)); o.h += f * (net * 2.6 - 1.6); o.tone += f * (0.15 * net - 0.11); o.in = max(o.in, f);
    } } }
  { let n = vec2i(5); let w = T / 5.0; let here = vec2i(floor(p / w)); // chambered coils
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = here + vec2i(x, y); let r = rnd(c, n, 162u); let q = rnd(c, n, 163u); if (r.z > 0.2 * job.k[1].z) { continue; }
      let a = mix(26.0, 104.0, q.x); let d = turned(away(p, (vec2f(c) + r.xy) * w), q.y * 6.283); let far = length(d); if (far > a * 1.05 || far < 0.5) { continue; }
      let hand = select(1.0, -1.0, q.z < 0.5); let phi = atan2(d.y * hand, d.x) / 6.2831853; let L = 0.72; let t = log(far / a) / L - phi + 0.5; let turn = floor(t); let across = fract(t); if (t >= 0.0) { continue; }
      let along = phi + turn; let edge = min(across, 1.0 - across) * L * far; let wall = sat(1.6 - edge * mix(0.55, 0.3, sat(far / 60.0)));
      let chamber = along * 6.2831853 / 0.40 + 0.75 * sin(across * 3.1416); let step_ = abs(fract(chamber) - 0.5) * 2.0; let septum = sat((step_ - 0.80) * 9.0) * sat((-along - 0.35) * 20.0);
      let bone = max(wall, septum); let keep = sat((a - far) * 0.6) ; let fill = rnd(vec2i(i32(floor(chamber)), c.x * 31 + c.y), vec2i(4096), 164u).x;
      o.h += keep * (bone * 1.2 - (1.0 - bone) * (3.4 + 1.6 * fill) + 1.6); o.tone += keep * (bone * 0.09 - (1.0 - bone) * (0.21 + 0.10 * fill)); o.in = max(o.in, keep);
    } } }
  return o;
}
fn fossil(p: vec2f) -> Stone {
  let q = p + vec2f(ns(p, 6.0, 171u), ns(p, 5.5, 172u)) * 0.55 + vec2f(ns(p, 30.0, 173u), ns(p, 28.0, 174u)) * 1.2; let s = shells(q); let wear = sat(0.86 + 0.25 * ns(p, 14.0, 175u) + 0.1 * ns(p, 3.0, 176u));
  var o = reef(p); o.h = mix(o.h, 2.15 * ns(p, 163.0, 20u) + 0.95 * ns(p, 64.0, 21u) + 0.2 * ns(p, 3.0, 16u), s.in * 0.7) + s.h * wear; o.tone += s.tone * wear; o.dark *= 1.0 - s.in * 0.7; o.warm += s.in * 0.012;
  return o;
}

/** The lichen's map: white crust, orange (the older the higher), cushion height, grain. */
fn lichen(p0: vec2f) -> vec4f {
  let p = p0 + vec2f(ns(p0, 70.0, 180u), ns(p0, 64.0, 179u)) * 22.0 + vec2f(ns(p0, 24.0, 181u), ns(p0, 21.0, 182u)) * 10.0 + vec2f(ns(p0, 8.0, 183u), ns(p0, 7.0, 184u)) * 3.6; let b = ns(p0, 3.0, 185u); let g = grainOf(p0);
  var white = -2.0;
  { let n = vec2i(9); let w = T / 9.0; let here = vec2i(floor(p / w));
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { for (var j = 0u; j < 2u; j++) {
      let c = here + vec2i(x, y); let r = rnd(c, n, 186u + j); let q = rnd(c, n, 188u + j); if (r.z > 0.74 * job.k[0].x) { continue; }
      let d = away(p, (vec2f(c) + r.xy) * w); let a = mix(26.0, 130.0, q.x * q.x); let th = atan2(d.y, d.x); white = max(white, 1.0 - length(d * vec2f(1.0, mix(0.85, 1.2, q.y))) / a + 0.05 * sin(th * floor(mix(3.0, 9.0, q.z)) + r.x * 6.0));
    } } } }
  white += 0.13 * ns(p0, 9.0, 190u) + 0.16 * ns(p0, 38.0, 178u) + 0.05 * g + 0.05 * b - 0.06 - 1.9 * sat(white - 0.34) * sat(ns(p0, 64.0, 191u) + 0.5);
  let tiles = near(p0 + vec2f(b, ns(p0, 3.4, 192u)) * 0.8, 400, 193u); let crack = sat(1.0 - (tiles.b - tiles.a) * 6.0);
  let w01 = sat(white * 7.0 + 0.2) * sat(0.80 + 0.09 * b + 0.06 * g + 0.22 * sat(1.0 - white * 9.0) - 0.42 * crack - 0.12 * sat(white * 2.0) * sat(ns(p0, 15.0, 194u)));
  var orange = -2.0; var age = 0.0;
  { let cells = array<i32, 3>(6, 14, 46); let lo = array<f32, 3>(40.0, 14.0, 3.0); let hi = array<f32, 3>(105.0, 60.0, 10.0); let share = array<f32, 3>(0.62, 0.75, 0.5); let drip = ns2(p0, vec2f(210.0, 90.0), 195u);
    for (var s = 0u; s < 3u; s++) { let n = vec2i(cells[s]); let w = T / f32(cells[s]); let here = vec2i(floor(p / w));
      for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
        let c = here + vec2i(x, y); let r = rnd(c, n, 196u + s); let q = rnd(c, n, 199u + s); if (r.z > share[s] * job.k[0].y * select(1.0, sat(drip * 0.9), s > 0u)) { continue; }
        let d = away(p, (vec2f(c) + r.xy) * w); let a = mix(lo[s], hi[s], q.x * q.x); let th = atan2(d.y, d.x); let far = length(d * vec2f(1.0, mix(0.8, 1.3, r.y))) / a + 0.05 * sin(th * floor(mix(3.0, 8.0, q.z)) + q.y * 6.0);
        let ring = select(1.0 - far, min(1.0 - far, (far - 0.42) * 1.6), q.y > 0.38 && s < 2u); if (ring > orange) { orange = ring; age = sat(1.1 - far) * mix(0.35, 1.0, q.z); }
      } } } }
  orange += 0.05 * b + 0.03 * g + 0.10 * ns(p0, 9.0, 202u) + 0.10 * ns(p0, 30.0, 177u);
  let lumps = near(p0 + b * 0.7, 300, 203u); let o01 = sat(orange * 9.0) * sat(0.48 + 0.95 * age + 0.07 * b + 0.12 * (lumps.id - 0.5) - 0.18 * sat(1.0 - (lumps.b - lumps.a) * 4.0));
  let bare = 1.0 - sat(orange * 9.0 + 0.6);
  // The blue channel is relief, baked once for the view and shadow rays.
  // Overlap the two scales so adjoining colonies share a living skirt.
  let cushion = near(p0 + 0.22 * (p - p0), 23, 210u);
  let buds = near(p0, 51, 211u);
  let bed = ns(p0, 146.0, 212u) * 0.46 + ns(p0, 59.0, 213u) * 0.23;
  let crowns = sqrt(sat(1.0 - 1.95 * cushion.a * cushion.a)) * (0.35 + 0.65 * cushion.id);
  let mat = sat(0.27 + bed + 0.53 * crowns + 0.21 * dome(buds) + 0.045 * b + 0.019 * g);
  let nap = sat(0.5 + 0.11 * b + 0.10 * g + 0.08 * ns(p0, 8.0, 206u) - 0.2 * max(crack * sat(white * 6.0), sat(1.0 - (lumps.b - lumps.a) * 4.0) * sat(orange * 6.0)));
  // About 4 mm between rosettes. Their rays break into a fine nap in
  // profile. At white patches, draw forks along warped cell boundaries.
  let q = p0 * (400.0 / T);
  let tip = rnd(vec2i(floor(q)), vec2i(400), 214u);
  let d = fract(q) - 0.5 + (tip.xy - 0.5) * 0.24;
  let petals = cos(5.0 * atan2(d.y, d.x) + tip.z * 6.28);
  let star = sat((0.38 + 0.14 * petals - length(d)) * 7.0);
  let fork = sat(1.0 - (lumps.b - lumps.a) * 3.9);
  let branch = max(fork, crack * 0.8);
  let budsFine = mix(star, branch, w01);
  // Reserve the high end for sporophytes so filtering removes them first.
  let stalk = tip.z > 0.982 && length(d) < 0.21 && w01 < 0.1;
  let tuft = clamp(nap * 0.68 + 0.34 * budsFine, 0.05, 0.87);
  return vec4f(w01 * bare, o01, mat, select(tuft, 1.0, stalk));
}

@compute @workgroup_size(8, 8) fn shape(@builtin(global_invocation_id) at: vec3u) {
  let id = at + vec3u(0u, job.row, 0u);
  if (id.x >= job.size || id.y >= job.size) { return; }
  let p = (vec2f(id.xy) + 0.5) / f32(job.size) * T;
  if (job.kind == 4u) { textureStore(raw, id.xy, lichen(p)); return; }
  var o: Stone;
  switch job.kind { case 1u: { o = crust(p); } case 2u: { o = fossil(p); } case 3u: { o = scree(p); } default: { o = reef(p); } }
  textureStore(raw, id.xy, vec4f(o.h - job.k[5].y, o.tone, o.warm, o.dark));
}
