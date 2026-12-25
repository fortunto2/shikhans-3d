// Bark, one tile of 1024² a kind: once round the trunk (about 1 to 1.6 m) and 1.65 m up, y down the tile is up the tree.
// `shape` writes the linear colour and the height 0..1 of the kind's own depth.
@group(0) @binding(1) var into: texture_storage_2d<rgba16float, write>;
struct Bark { c: vec3f, h: f32 };

/** Cells of `s` units with straight edges: the way to the nearest edge in units, the way to the middle (0..1), two numbers a cell. */
fn cells(p: vec2f, s: vec2f, salt: u32) -> vec4f {
  let n = max(vec2i(round(T / s)), vec2i(3)); let w = T / vec2f(n); let q = p / w; let i = vec2i(floor(q)); let f = fract(q);
  var best = 9.0; var near = vec2f(0.0); var cell = vec2i(0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2i(x, y); let d = vec2f(o) + 0.5 + (rnd(i + o, n, salt).xy - 0.5) * 0.86 - f; let l = dot(d, d);
    if (l < best) { best = l; near = d; cell = o; }
  } }
  var edge = 1e3;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let o = cell + vec2i(x, y); let d = vec2f(o) + 0.5 + (rnd(i + o, n, salt).xy - 0.5) * 0.86 - f; let m = d - near;
    if (dot(m, m) > 1e-5) { edge = min(edge, dot(0.5 * (d + near), m) / length(m / w)); }
  } }
  let id = rnd(i + cell, n, salt + 1u);
  return vec4f(edge, sqrt(best), id.x, id.y);
}
/** Short strokes across the trunk, one a cell of `s`: 1 in the middle of a stroke of half size `half`, a share `keep` of the cells has one. */
fn strokes(p: vec2f, s: vec2f, half: vec2f, keep: f32, salt: u32) -> f32 {
  let n = vec2i(round(T / s)); let w = T / vec2f(n); let i = vec2i(floor(p / w)); var got = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = i + vec2i(x, y); let r = rnd(c, n, salt); let t = rnd(c, n, salt + 1u);
    if (t.x > keep) { continue; }
    let d = (p - (vec2f(c) + 0.2 + r.xy * 0.6) * w) / (half * vec2f(0.35 + 1.1 * r.z * r.z, 0.6 + 0.8 * t.y));
    got = max(got, 1.0 - d.x * d.x - abs(d.y));
  } }
  return sat(got);
}
fn fibre(p: vec2f, salt: u32) -> f32 { return ns2(p, vec2f(9.0, 70.0), salt) * 0.5 + ns2(p, vec2f(5.0, 26.0), salt + 1u) * 0.35 + ns(p, 6.0, salt + 2u) * 0.25; }
/** Moss and algae in the hollows and on one side of the trunk, grey crusts on the ridges. */
fn grown(b: Bark, p: vec2f, moss: f32, crust: f32) -> Bark {
  var o = b; let wide = ns2(p, vec2f(700.0, 900.0), 71u) + 0.4 * ns(p, 120.0, 72u);
  let m = sat((wide - 0.08) * 1.22) * moss * (0.55 + 0.45 * sat(0.5 + ns(p, 12.0, 73u)));
  o.c = mix(o.c, vec3f(0.099, 0.134, 0.054) * (0.7 + 0.6 * b.h), m * 0.75);
  let l = smoothstep(0.52, 0.84, ns(p, 85.0, 74u) * 0.6 + ns(p, 22.0, 75u) * 0.45 + ns(p, 7.0, 76u) * 0.2) * smoothstep(0.45, 0.75, b.h) * crust;
  o.c = mix(o.c, vec3f(0.27, 0.29, 0.22) * (0.8 + 0.25 * ns(p, 6.0, 77u)), l * 0.8);
  o.h = b.h + 0.05 * l + 0.04 * m;
  return o;
}
struct Ridge { size: vec2f, bend: vec2f, gap: f32, wall: f32, cross: f32, top: vec3f, floor_: vec3f, moss: f32, crust: f32 };
/** Ridges that part and join again: oak, lime, willow. */
fn ridged(p0: vec2f, r: Ridge) -> Bark {
  let slow = vec2f(ns2(p0, vec2f(170.0, 420.0), 1u) * r.bend.x + ns2(p0, vec2f(60.0, 130.0), 2u) * r.bend.y, ns2(p0, vec2f(150.0, 260.0), 3u) * 40.0);
  let rough = vec2f(ns2(p0, vec2f(22.0, 34.0), 4u) * 3.2 + ns(p0, 9.0, 5u) * 1.3, ns(p0, 26.0, 6u) * 7.0);
  let p = p0 + slow + rough;
  let big = cells(p, r.size, 11u);
  let gap = r.gap * (0.75 + 0.45 * ns2(p0, vec2f(160.0, 300.0), 7u)) + 1.2;
  var h = smoothstep(gap * 0.35, gap + r.wall, big.x);
  h = h * (0.66 + 0.16 * (big.z - 0.5) + 0.26 * sqrt(sat(big.x / (r.size.x * 0.42)))); // (rounded ridges, some lower)
  // (the ridges break across, and split along their length)
  let breaks = cells(p0 + rough * 1.6 + vec2f(ns(p0, 60.0, 8u) * 10.0, ns2(p0, vec2f(40.0, 60.0), 9u) * 16.0), vec2f(r.size.x * 0.9, r.size.x * 1.9), 13u);
  let snap = (1.0 - smoothstep(0.6, 4.5 + 2.0 * breaks.z, breaks.x)) * smoothstep(-0.7, 0.5, ns(p0, 150.0, 10u)) * r.cross;
  h -= snap * 0.42 * smoothstep(0.3, 0.7, h);
  let split = (1.0 - smoothstep(0.0, 0.16, abs(ns2(p, vec2f(26.0, 210.0), 14u)))) * smoothstep(0.1, 0.9, ns(p0, 95.0, 15u));
  h -= split * 0.22 * smoothstep(0.45, 0.8, h);
  let f = fibre(p0 + slow, 20u); let scale = ns2(p, vec2f(17.0, 30.0), 24u);
  h += (f * 0.05 + floor((scale + 2.0) * 1.6) / 1.6 * 0.045 - 0.09) * (0.35 + 0.65 * h);
  h = sat(h);
  var c = mix(r.floor_, r.top, smoothstep(0.12, 0.72, h));
  c *= 1.0 + 0.16 * f + 0.22 * (big.w - 0.5) + 0.12 * scale + 0.14 * ns(p0, 260.0, 25u);
  c = mix(c, c * vec3f(1.25, 0.95, 0.72), sat(snap + split) * 0.6); // (fresh breaks are redder)
  return grown(Bark(c, h), p0, r.moss, r.crust);
}
fn oak() -> Ridge { return Ridge(vec2f(76.0, 330.0), vec2f(22.0, 8.0), 5.0, 12.0, 1.0, vec3f(0.182, 0.142, 0.1), vec3f(0.048, 0.038, 0.026), 0.85, 1.1); }
fn lime() -> Ridge { return Ridge(vec2f(50.0, 440.0), vec2f(22.0, 6.0), 2.4, 9.0, 0.35, vec3f(0.205, 0.182, 0.128), vec3f(0.05, 0.04, 0.024), 0.4, 0.9); }
fn willow() -> Ridge { return Ridge(vec2f(96.0, 260.0), vec2f(28.0, 13.0), 6.5, 16.0, 0.6, vec3f(0.2, 0.175, 0.122), vec3f(0.05, 0.04, 0.027), 0.85, 1.0); }

/** Scots pine: thick plates of thin scales laid one on another like a jigsaw. */
fn pine(p0: vec2f) -> Bark {
  let rough = vec2f(ns(p0, 70.0, 1u) * 15.0 + ns(p0, 21.0, 2u) * 5.0, ns(p0, 80.0, 3u) * 18.0 + ns(p0, 21.0, 4u) * 6.0) + vec2f(ns(p0, 8.0, 5u), ns(p0, 8.0, 6u)) * 1.4;
  let p = p0 + rough; let big = cells(p, vec2f(128.0, 250.0), 11u);
  let gap = 4.0 + 4.0 * sat(0.5 + ns(p0, 200.0, 7u));
  var h = smoothstep(gap * 0.3, gap + 9.0, big.x);
  // (the scales: each step of a rough contour map is one scale's edge)
  let hill = ns2(p, vec2f(58.0, 92.0), 21u) * 0.55 + ns2(p, vec2f(27.0, 40.0), 22u) * 0.32 + ns(p, 11.0, 23u) * 0.1 + big.x * 0.013;
  let steps = hill * 3.2; let lip = fract(steps); let level = (floor(steps) + smoothstep(0.0, 0.16, lip)) / 3.2;
  h = h * (0.62 + 0.17 * level) + 0.05 * h * (big.z - 0.5) + ns2(p0, vec2f(8.0, 15.0), 24u) * 0.016 + ns(p0, 4.0, 25u) * 0.01;
  h = sat(h);
  let tone = rnd(vec2i(i32(floor(steps)) + 40, i32(big.z * 900.0)), vec2i(100, 1000), 31u);
  var c = mix(vec3f(0.036, 0.0165, 0.0095), mix(vec3f(0.2, 0.122, 0.086), vec3f(0.215, 0.168, 0.138), tone.x), smoothstep(0.1, 0.55, h));
  c *= 1.0 + 0.3 * (tone.y - 0.5) + 0.1 * ns2(p0, vec2f(7.0, 20.0), 26u) + 0.12 * ns(p0, 240.0, 27u);
  c = mix(c, vec3f(0.27, 0.115, 0.05), (1.0 - smoothstep(0.0, 0.2, lip)) * 0.55 * smoothstep(0.25, 0.6, h)); // (an edge shows the orange inside)
  return grown(Bark(c, h), p0, 0.12, 0.45);
}

/** The scar of a fallen branch: a brow over an eye. */
fn scars(p: vec2f, s: vec2f, keep: f32, wide: f32, salt: u32) -> vec2f {
  let n = vec2i(round(T / s)); let w = T / vec2f(n); let i = vec2i(floor(p / w)); var got = vec2f(0.0);
  let rough = vec2f(ns(p, 34.0, salt + 3u), ns(p, 26.0, salt + 4u)) * 0.1 + vec2f(ns(p, 9.0, salt + 5u), ns(p, 8.0, salt + 6u)) * 0.028;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = i + vec2i(x, y); let r = rnd(c, n, salt); let t = rnd(c, n, salt + 1u);
    if (t.x > keep) { continue; }
    let size = wide * (0.45 + 0.75 * r.z); var d = (p - (vec2f(c) + 0.25 + r.xy * 0.5) * w) / size;
    d += rough;
    let brow = d.y + 0.36 * abs(d.x) - 0.34; // (up the tree is +y; the brow hangs down on both sides)
    got.x = max(got.x, sat((0.15 * (1.25 - abs(d.x)) - abs(brow)) * 14.0) * sat((1.15 - abs(d.x)) * 4.0));
    got.y = max(got.y, sat((0.42 - length(d * vec2f(0.95, 1.5))) * 6.0));
  } }
  return got;
}
fn birch(p0: vec2f) -> Bark {
  let p = p0 + vec2f(ns(p0, 160.0, 1u) * 14.0, ns2(p0, vec2f(260.0, 90.0), 2u) * 9.0 + ns2(p0, vec2f(60.0, 22.0), 3u) * 1.6);
  let sheet = ns2(p, vec2f(520.0, 74.0), 4u) * 0.6 + ns2(p, vec2f(210.0, 30.0), 5u) * 0.4 + ns2(p, vec2f(70.0, 9.0), 6u) * 0.14; // (the paper's sheets)
  let k = sheet * 2.4; let lip = fract(k); let step_ = floor(k);
  var h = 0.62 + 0.07 * (step_ / 2.4) + 0.1 * smoothstep(0.0, 0.1, lip) + ns2(p, vec2f(120.0, 5.0), 7u) * 0.012;
  let id = rnd(vec2i(i32(step_) + 50, 3), vec2i(100, 100), 9u);
  var c = mix(vec3f(0.83, 0.805, 0.735), vec3f(0.8, 0.7, 0.585), sat(id.x * 0.7 - 0.12 + 0.18 * ns(p, 190.0, 8u)));
  c *= 1.0 + 0.045 * ns2(p, vec2f(240.0, 6.0), 10u) + 0.05 * ns2(p, vec2f(340.0, 260.0), 11u) + 0.03 * ns(p, 5.0, 12u);
  let peel = (1.0 - smoothstep(0.0, 0.09, lip)) * smoothstep(0.0, 0.8, ns2(p, vec2f(160.0, 60.0), 13u)); // (an edge that has come off: brown under it)
  c = mix(c, vec3f(0.42, 0.27, 0.17), peel * 0.62); h -= peel * 0.12;
  // (lenticels: thin dark dashes across, in rows)
  let dash = max(strokes(p, vec2f(210.0, 34.0), vec2f(92.0, 4.6), 0.5, 31u), strokes(p, vec2f(64.0, 17.0), vec2f(20.0, 2.2), 0.4, 34u));
  let dark = smoothstep(0.1, 0.55, dash);
  c = mix(c, vec3f(0.1, 0.075, 0.056), dark * 0.86); h += dark * 0.05;
  // (black rough bark: under the scars and in cracks that open into lozenges)
  let scar = scars(p0, vec2f(410.0, 340.0), 0.6, 158.0, 41u);
  let open = ns2(p0 + vec2f(ns(p0, 34.0, 14u) * 9.0, 0.0), vec2f(120.0, 230.0), 15u) + 0.42 * ns2(p0, vec2f(30.0, 62.0), 16u) + 0.2 * ns(p0, 10.0, 17u);
  let black = max(max(scar.x, scar.y), smoothstep(1.52, 1.72, open));
  let lump = cells(p0 + vec2f(ns(p0, 14.0, 18u), ns(p0, 14.0, 19u)) * 4.0, vec2f(26.0, 34.0), 51u);
  let knob = smoothstep(1.0, 9.0, lump.x);
  c = mix(c, vec3f(0.026, 0.021, 0.018) + vec3f(0.085, 0.074, 0.062) * knob * (0.5 + lump.z), black);
  h = mix(h, 0.3 + 0.55 * knob * (0.6 + 0.5 * lump.w), black);
  return Bark(c, sat(h));
}
fn aspen(p0: vec2f) -> Bark {
  let p = p0 + vec2f(ns(p0, 140.0, 1u) * 12.0, ns2(p0, vec2f(240.0, 90.0), 2u) * 9.0);
  let skin = ns2(p, vec2f(420.0, 330.0), 3u) * 0.5 + ns(p, 90.0, 4u) * 0.3 + ns2(p, vec2f(80.0, 12.0), 5u) * 0.2;
  var h = 0.6 + 0.05 * ns2(p, vec2f(200.0, 26.0), 6u) + 0.02 * ns2(p, vec2f(60.0, 6.0), 7u);
  var c = mix(vec3f(0.33, 0.365, 0.2), vec3f(0.45, 0.455, 0.335), sat(0.5 + 0.42 * skin)); // (green skin under a grey powder)
  c *= 1.0 + 0.05 * ns2(p, vec2f(120.0, 8.0), 8u) + 0.04 * ns(p, 6.0, 9u);
  // (lozenges with a slit, in rows round the trunk)
  let n = vec2i(26, 34); let w = T / vec2f(n); let i = vec2i(floor(p / w)); var gem = 0.0; var slit = 0.0; let rough = 0.12 * ns(p, 7.0, 24u);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let q = i + vec2i(x, y); let r = rnd(q, n, 21u); let t = rnd(q, n, 22u); let row = rnd(vec2i(3, q.y), n, 23u);
    if (t.x > 0.1 + 0.62 * row.x * row.x) { continue; }
    let d = (p - (vec2f(q) + vec2f(0.15 + 0.7 * r.x, 0.42 + 0.16 * r.y)) * w) / ((8.0 + 15.0 * r.z) * vec2f(1.0, 0.85));
    let l = abs(d.x) + abs(d.y) + rough;
    gem = max(gem, 1.0 - l); slit = max(slit, sat(1.4 - l * 1.3) * sat(1.0 - abs(d.x) * 6.0));
  } }
  let g = smoothstep(0.0, 0.25, gem);
  c = mix(c, vec3f(0.075, 0.066, 0.05), g * 0.86); h += g * 0.12 - slit * 0.4;
  let dash = smoothstep(0.1, 0.5, strokes(p, vec2f(190.0, 40.0), vec2f(74.0, 3.0), 0.34, 31u));
  c = mix(c, vec3f(0.15, 0.145, 0.095), dash * 0.6); h -= dash * 0.1;
  let scar = scars(p0, vec2f(512.0, 512.0), 0.7, 118.0, 41u); let black = max(scar.x, scar.y * 0.85);
  let lump = cells(p0, vec2f(24.0, 30.0), 51u);
  c = mix(c, vec3f(0.03, 0.027, 0.02) + 0.06 * smoothstep(1.0, 9.0, lump.x), black); h = mix(h, 0.3 + 0.5 * smoothstep(1.0, 9.0, lump.x), black);
  let crack = cells(p0 + vec2f(ns2(p0, vec2f(40.0, 90.0), 61u) * 9.0, 0.0), vec2f(190.0, 620.0), 62u);
  let line = (1.0 - smoothstep(0.5, 5.0, crack.x)) * smoothstep(0.55, 1.1, ns(p0, 260.0, 63u));
  c = mix(c, vec3f(0.04, 0.035, 0.025), line * 0.85); h -= line * 0.35;
  return Bark(c, sat(h));
}
// (an entry point a shape: all the kinds in one shader were too much for a Windows driver to compile at once)
fn place(id: vec3u) -> vec2u { return vec2u(id.x, id.y + job.row); }
fn off(at: vec2u) -> bool { return at.x >= job.size || at.y >= job.size; }
fn tile(at: vec2u) -> vec2f { return (vec2f(at) + 0.5) * T / f32(job.size); }
fn put(at: vec2u, b: Bark) { textureStore(into, at, vec4f(max(b.c, vec3f(0.004)) * job.k[0].x, b.h)); }
@compute @workgroup_size(8, 8) fn shape_ridged(@builtin(global_invocation_id) id: vec3u) {
  let at = place(id); if (off(at)) { return; }
  var r = willow(); if (job.kind == 0u) { r = oak(); } else if (job.kind == 3u) { r = lime(); }
  put(at, ridged(tile(at), r));
}
@compute @workgroup_size(8, 8) fn shape_birch(@builtin(global_invocation_id) id: vec3u) { let at = place(id); if (off(at)) { return; } put(at, birch(tile(at))); }
@compute @workgroup_size(8, 8) fn shape_pine(@builtin(global_invocation_id) id: vec3u) { let at = place(id); if (off(at)) { return; } put(at, pine(tile(at))); }
@compute @workgroup_size(8, 8) fn shape_aspen(@builtin(global_invocation_id) id: vec3u) { let at = place(id); if (off(at)) { return; } put(at, aspen(tile(at))); }
