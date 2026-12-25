// The forge's bench (dev only, forge.html): a tile grown from two seeds, under the hill's low sun, with the numbers of the first.
import { KINDS, LAYERS, RECIPES, forge } from './forge.ts';
const q = new URLSearchParams(location.search), SIZE = Number(q.get('size') ?? 2048), seed = Number(q.get('seed') ?? 1), kind = (q.get('kind') ?? 'reef') as keyof typeof RECIPES;
const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
if (!adapter) throw new Error('no adapter');
const device = await adapter.requestDevice(), lost: string[] = [];
device.addEventListener('uncapturederror', (e) => { lost.push(e.error.message); document.title = 'ERR ' + e.error.message.slice(0, 900); });
const canvas = document.querySelector('canvas')!, ctx = canvas.getContext('webgpu')!, format = navigator.gpu.getPreferredCanvasFormat();
ctx.configure({ device, format });
const recipe = { ...RECIPES[kind] };
for (const k of ['holes', 'cracks', 'whole', 'grain', 'plates', 'shells', 'coils', 'depth', 'top'] as const) if (q.has(k)) recipe[k] = Number(q.get(k));
const all = [seed, Number(q.get('and') ?? seed + 1)].map((n) => ({ n, t: device.createTexture({ size: [SIZE, SIZE, LAYERS], format: 'rgba8unorm', mipLevelCount: Math.log2(SIZE) + 1, usage: 31 & ~16 }) })), ms: number[] = [];
for (const a of all) ms.push((await forge(device, a.t, a.n, undefined, { ...RECIPES, [kind]: recipe })).ms);
/** Which layers hold the kind; `pair`: its slope is in the layer's second pair of channels. */
const K = Object.keys(RECIPES).indexOf(kind), SLOPE = K < KINDS.length ? KINDS.length + (K >> 1) : K, pair = K & 1;
const code = /* wgsl */`
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return V(vec4f(q * 2.0 - 1.0, 0.0, 1.0), vec2f(q.x, 1.0 - q.y)); }
@group(0) @binding(0) var c: texture_2d<f32>; @group(0) @binding(1) var s: texture_2d<f32>; @group(0) @binding(2) var<uniform> z: vec4f;
fn pair(v: vec4f) -> vec2f { return select(v.xy, v.zw, z.w > 0.5); }
fn high(p: vec2i) -> f32 { return textureLoad(c, p, 0).a; }
fn lin(v: vec3f) -> vec3f { return pow(v, vec3f(2.2)); }
@fragment fn fs(v: V) -> @location(0) vec4f {
  let n = vec2f(textureDimensions(c)); let uv = fract(z.xy + v.uv * z.z); let p = vec2i(uv * n); let col = lin(textureLoad(c, p, 0).rgb); let nx = pair(textureLoad(s, p, 0)) * 2.0 - 1.0; let nrm = vec3f(nx, sqrt(max(1.0 - dot(nx, nx), 0.05))); let sun = normalize(vec3f(-0.75, 0.55, 0.45));
  var lit = 1.0; let h0 = high(p); for (var i = 1; i < 28; i++) { let d = f32(i) * 1.3; let q = vec2i(fract(uv + vec2f(sun.x, -sun.y) * d / 2048.0) * n); let r = h0 + d * 0.78 / 40.0 * sun.z / length(sun.xy); lit = min(lit, 1.0 - clamp((high(q) - r) * 14.0, 0.0, 1.0)); }
  let o = col * (vec3f(0.30, 0.34, 0.42) * (0.55 + 0.45 * h0) + vec3f(1.9, 1.72, 1.45) * max(dot(nrm, sun), 0.0) * lit);
  return vec4f(pow(o / (o + 0.55) * 1.35, vec3f(1.0 / 2.2)), 1.0);
}`;
const m = device.createShaderModule({ code }), pipe = device.createRenderPipeline({ layout: 'auto', vertex: { module: m }, fragment: { module: m, targets: [{ format }] } });
const zoom = Number(q.get('zoom') ?? 1), view = (x: number, y: number, w: number, h: number, t: GPUTexture, pass: GPURenderPassEncoder, zx = 0, zy = 0): void => {
  const b = device.createBuffer({ size: 16, usage: 72 }); device.queue.writeBuffer(b, 0, new Float32Array([zx, zy, 1 / zoom, pair]));
  pass.setViewport(x, y, w, h, 0, 1); pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: t.createView({ dimension: '2d', baseArrayLayer: K, arrayLayerCount: 1, mipLevelCount: 1 }) }, { binding: 1, resource: t.createView({ dimension: '2d', baseArrayLayer: SLOPE, arrayLayerCount: 1, mipLevelCount: 1 }) }, { binding: 2, resource: { buffer: b } }] })); pass.draw(3);
};
const enc = device.createCommandEncoder(), W = canvas.width / 2, pass = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }] });
pass.setPipeline(pipe); view(0, 0, W, canvas.height, all[0].t, pass, Number(q.get('x') ?? 0), Number(q.get('y') ?? 0)); view(W, 0, W, canvas.height, all[1].t, pass, Number(q.get('x') ?? 0), Number(q.get('y') ?? 0)); pass.end(); device.queue.submit([enc.finish()]);
/** Mean colour (linear), height quantiles, slopes, and how much of the height's variance each width of feature holds. */
const stats = async (t: GPUTexture): Promise<object> => {
  const n = SIZE, read = async (layer: number): Promise<Uint8Array> => { const b = device.createBuffer({ size: n * n * 4, usage: 9 }), e = device.createCommandEncoder(); e.copyTextureToBuffer({ texture: t, origin: [0, 0, layer] }, { buffer: b, bytesPerRow: n * 4 }, [n, n]); device.queue.submit([e.finish()]); await b.mapAsync(1); return new Uint8Array(b.getMappedRange()); };
  const c = await read(K), s = await read(SLOPE), o = pair * 2, tall = (i: number): number => c[i + 3] / 255, mean = [0, 0, 0], sq = [0, 0, 0], hs: number[] = [], sl: number[] = [];
  for (let i = 0; i < c.length; i += 4 * 7) { for (let k = 0; k < 3; k++) { const v = (c[i + k] / 255) ** 2.2; mean[k] += v; sq[k] += v * v; } hs.push(tall(i)); const a = s[i + o] / 127.5 - 1, b = s[i + o + 1] / 127.5 - 1; sl.push(Math.hypot(a, b) / Math.sqrt(Math.max(1 - a * a - b * b, 0.02))); }
  const N = hs.length; hs.sort((a, b) => a - b); sl.sort((a, b) => a - b); const at = (v: number[], f: number): number => +v[Math.floor(f * (N - 1))].toFixed(2);
  let g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = tall(i * 4) * recipe.depth; const bands: string[] = []; let w = n;
  while (w > 8) { const h = w >> 1, d = new Float32Array(h * h); let v = 0; for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { const i = y * 2 * w + x * 2, m = (g[i] + g[i + 1] + g[i + w] + g[i + w + 1]) / 4; d[y * h + x] = m; v += ((g[i] - m) ** 2 + (g[i + 1] - m) ** 2 + (g[i + w] - m) ** 2 + (g[i + w + 1] - m) ** 2) / 4; } bands.push(Math.sqrt(v / (h * h)).toFixed(2)); g = d; w = h; }
  return { mean: mean.map((v) => +(v / N).toFixed(3)), spread: sq.map((v, k) => +Math.sqrt(v / N - (mean[k] / N) ** 2).toFixed(3)), height: [0.02, 0.25, 0.5, 0.75, 0.98].map((f) => at(hs, f)), slope: [0.5, 0.9, 0.99].map((f) => at(sl, f)), bands };
};
Object.assign(window, { __forge: { ms, tile: await stats(all[0].t), lost } });
