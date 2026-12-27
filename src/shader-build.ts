import { audit } from './nanite-lib/startup-audit.ts';
// WGSL allows 8192 bytes of module-wide (`private`) variables and as many again in a function. three declares every variable of a
// fragment shader module-wide; Chrome lets that pass, Safari refuses the shader: the hill's ground (11.7 KB) was not drawn on an
// iPhone at all, the trees stood in the sky. What is over the line moves into main(), the only function that reads it.
import type * as THREE from 'three/webgpu';

const LINE = 7000; // (three's own output and varyings come on top)
const BYTES: Record<string, number> = { bool: 4, f32: 4, i32: 4, u32: 4, 'vec2<f32>': 8, 'vec2<i32>': 8, 'vec2<u32>': 8, 'mat3x3<f32>': 48, 'mat4x4<f32>': 64 };
type Stage = { vars: string; flow: string };

/** `vars` as three wrote them (a `var<private> name : type;` a line), split into the module's and main's own. */
export function splitVars(vars: string): { module: string; own: string } {
  let used = 0;
  const module: string[] = [], own: string[] = [];
  for (const line of vars.split('\n')) {
    const type = /^var<private> \w+ : (.+);$/.exec(line)?.[1];
    if (type) used += BYTES[type] ?? 16;
    if (type && used > LINE) own.push(line.replace('<private>', ''));
    else module.push(line);
  }
  return { module: module.join('\n'), own: own.join('\n\t') };
}

// three builds the shaders it is asked for side by side, in turns on the one main thread: a hundred half-done builders, each with its
// whole graph, held 400 MB at an iPhone's start. In a line a builder is gone before the next one starts, and the first pipelines reach the GPU sooner.
const AT_ONCE = Number(new URLSearchParams(location.search).get('builders') ?? 1);
let building = 0;
const waiting: (() => void)[] = [];
/** What each shader's text took to write, ms (the counter gets the sum: src/webgpu-start.ts). */
export const written: { name: string; ms: number }[] = [];
if (import.meta.env?.DEV) Object.assign(self, { __written: written }); // (forest/shaderlist.py)
async function inLine<T>(name: string, job: () => Promise<T>): Promise<T> {
  const queued = audit?.begin('shaderQueue', name);
  if (building >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  else building++;
  queued?.();
  const writtenEnd = audit?.begin('shaderBuild', name);
  const from = performance.now();
  try {
    return await job();
  } finally {
    writtenEnd?.();
    written.push({ name, ms: performance.now() - from });
    const next = waiting.shift(); // (it takes this one's place)
    if (next) next();
    else building--;
  }
}

/** Safari has no scheduler.yield, and three then waits for a whole frame nine times a shader (8 s of a start in a line): a message comes back
 * at once, with input and painting served in between. */
function yieldAtOnce(): void {
  const page = self as unknown as { scheduler?: { yield?: () => Promise<void> } };
  if (page.scheduler?.yield) return;
  const { port1, port2 } = new MessageChannel(), back: (() => void)[] = [];
  port1.onmessage = () => back.shift()?.();
  page.scheduler = { yield: () => new Promise((go) => (back.push(go), port2.postMessage(0))) };
}

/** three asks for a target's formats when a shader is ready, not when it is ordered; a resize in between (auto quality) has just thrown the
 * target's textures away, the format reads undefined and the pipeline is refused. A texture's format never changes: the last one known holds. */
function rememberFormats(backend: unknown): void {
  const utils = (backend as { utils: { getTextureFormatGPU(t: object): string | undefined } }).utils;
  const read = utils.getTextureFormatGPU, known = new WeakMap<object, string>();
  utils.getTextureFormatGPU = function (texture) {
    const format = read.call(this, texture);
    if (format) known.set(texture, format);
    return format ?? known.get(texture);
  };
}

/** Called once before `renderer`'s first shader. */
export function tameShaders(renderer: THREE.WebGPURenderer): void {
  yieldAtOnce();
  rememberFormats(renderer.backend);
  const backend = renderer.backend as unknown as { createNodeBuilder(...a: unknown[]): { _getWGSLFragmentCode(s: Stage): string; buildAsync(): Promise<unknown> } };
  const make = backend.createNodeBuilder;
  backend.createNodeBuilder = function (...a) {
    const builder = make.apply(this, a), write = builder._getWGSLFragmentCode, build = builder.buildAsync;
    builder.buildAsync = function () {
      const o = a[0] as { name?: string; type?: string; material?: { type?: string } } | null;
      return inLine(o?.name || o?.material?.type || o?.type || 'compute', () => build.call(this));
    };
    builder._getWGSLFragmentCode = function (stage) {
      const { module, own } = splitVars(stage.vars);
      return write.call(this, own ? { ...stage, vars: module, flow: `${own}\n\t${stage.flow}` } : stage);
    };
    return builder;
  };
}
