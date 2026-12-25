// Shared by every recipe: a tile is 2048 units wide (0.78 mm each on the rock), everything wraps round its edges.
struct Job { size: u32, seed: u32, kind: u32, row: u32, k: array<vec4f, 6> };
@group(0) @binding(0) var<uniform> job: Job;
const T = 2048.0;

fn pcg(q: vec3u) -> vec3u {
  var v = q * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
/** Three numbers 0..1 of cell `c` of an `n`-cell grid. */
fn rnd(c: vec2i, n: vec2i, salt: u32) -> vec3f {
  let w = vec2u(((c % n) + n) % n);
  return vec3f(pcg(vec3u(w, salt * 977u + job.seed * 7919u))) / 4294967295.0;
}
fn slopeAt(c: vec2i, n: vec2i, salt: u32) -> vec2f { let a = rnd(c, n, salt).x * 6.2831853; return vec2f(cos(a), sin(a)); }
/** Smooth noise of features `s` units wide (x, y), about -2..2, deviation about 1. */
fn ns2(p: vec2f, s: vec2f, salt: u32) -> f32 {
  let n = max(vec2i(round(T / s)), vec2i(1)); let q = p / T * vec2f(n); let i = vec2i(floor(q)); let f = fract(q);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(slopeAt(i, n, salt), f); let b = dot(slopeAt(i + vec2i(1, 0), n, salt), f - vec2f(1.0, 0.0));
  let c = dot(slopeAt(i + vec2i(0, 1), n, salt), f - vec2f(0.0, 1.0)); let d = dot(slopeAt(i + vec2i(1, 1), n, salt), f - vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 4.2;
}
fn ns(p: vec2f, s: f32, salt: u32) -> f32 { return ns2(p, vec2f(s), salt); }
/** The way from `c` to `p`, the short way round the tile. */
fn away(p: vec2f, c: vec2f) -> vec2f { let d = p - c; return d - round(d / T) * T; }
fn turned(d: vec2f, a: f32) -> vec2f { return vec2f(d.x * cos(a) + d.y * sin(a), d.y * cos(a) - d.x * sin(a)); }
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn bell(r: vec3f) -> f32 { return (r.x + r.y + r.z - 1.5) * 2.0; }
