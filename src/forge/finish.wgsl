// From a recipe's height and tones to what the page samples: colour with the height in the alpha, and the slopes of two kinds a layer.
struct Job { size: u32, seed: u32, kind: u32, row: u32, k: array<vec4f, 6> };
@group(0) @binding(0) var<uniform> job: Job;
@group(0) @binding(1) var raw: texture_2d<f32>;
@group(0) @binding(2) var into: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(3) var pair: texture_2d<f32>;
fn wrap(p: vec2i) -> vec2i { let n = i32(job.size); return ((p % n) + n) % n; }
fn at(p: vec2i) -> vec4f { return textureLoad(raw, wrap(p), 0); }
fn srgb(c: vec3f) -> vec3f { let v = clamp(c, vec3f(0.0), vec3f(1.0)); return select(1.055 * pow(v, vec3f(1.0 / 2.4)) - 0.055, v * 12.92, v < vec3f(0.0031308)); }
@compute @workgroup_size(8, 8) fn colour(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= job.size || id.y >= job.size) { return; }
  let p = vec2i(id.xy); let o = at(p);
  if (job.kind == 4u) { textureStore(into, p, o); return; }
  // (what lies lower than its surroundings holds dust and shade)
  var round = 0.0; for (var i = 0; i < 8; i++) { let g = f32(i) * 0.7854; round += at(p + vec2i(vec2f(cos(g), sin(g)) * f32(job.size) / 2048.0 * 7.0)).x; }
  let low = clamp((round / 8.0 - o.x) / 6.0, -0.5, 1.0);
  let v = 1.0 + (o.y * 1.25 - o.w - low * 0.05) / 0.54;
  let c = job.k[4].xyz * vec3f(v + o.z / 0.54, v, v - 1.4 * o.z / 0.54);
  textureStore(into, p, vec4f(srgb(vec3f(c.xy, min(c.z, c.x * 0.93))), clamp(1.0 + o.x / job.k[5].x, 0.0, 1.0)));
}
fn slope(t: texture_2d<f32>, p: vec2i) -> vec2f {
  let cell = 2.0 * 1600.0 / f32(job.size); // (mm between the two neighbours)
  let s = vec2f(textureLoad(t, wrap(p - vec2i(1, 0)), 0).x - textureLoad(t, wrap(p + vec2i(1, 0)), 0).x, textureLoad(t, wrap(p + vec2i(0, 1)), 0).x - textureLoad(t, wrap(p - vec2i(0, 1)), 0).x) / cell;
  return s / sqrt(1.0 + dot(s, s)) * 0.5 + 0.5;
}
@compute @workgroup_size(8, 8) fn slopes(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= job.size || id.y >= job.size) { return; }
  let p = vec2i(id.xy); textureStore(into, p, vec4f(slope(raw, p), slope(pair, p)));
}
/** Bark: its own colour, darker in the hollows (which also hold dust), the height in the alpha. */
@compute @workgroup_size(8, 8) fn skin(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= job.size || id.y >= job.size) { return; }
  let p = vec2i(id.xy); let o = at(p); var low = 0.0; let px = f32(job.size) / 1024.0;
  for (var i = 0; i < 8; i++) { let g = f32(i) * 0.7854 + 0.3; let d = vec2f(cos(g), sin(g)) * px; low += max(at(p + vec2i(d * 4.0)).a - o.a, -0.1) * 0.6 + max(at(p + vec2i(d * 11.0)).a - o.a, -0.1) * 0.4; }
  textureStore(into, p, vec4f(srgb(o.rgb * (1.0 - clamp(low / 8.0 * job.k[0].y, -0.12, 0.75))), o.a));
}
