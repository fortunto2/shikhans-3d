import { audit } from './nanite-lib/startup-audit.ts';
import { reference } from './sky/solar.ts';
import { bakeHorizons } from './sky/horizon-bake.ts';
// Bakes one square of the relief finer than it was measured (valley.ts heightAt: smooth between the points), with its
// normals and the shadow the relief throws on itself: the ground's shader then reads heights with a plain bilinear lookup
// and the rest from a mip-mapped picture.
import { grab } from './grab.ts';
import { HILLS, type HillKey } from './hill.ts';
import { WIDE, HALF, relief, valleyReady, unpack, supplyValley } from './valley.ts';

/** The caller also sends its current direction. Fine shade always uses the reference. */
export interface BakeJob { returnStrip?: boolean; n: number; step: number; dz: number; x: number; z: number; sun: [number, number, number] }
/** `normal`: x, y, z packed to bytes, and how deep the point lies in the relief's shadow (SHADE_DEPTH metres = 255). */
export interface Baked { strip?: Uint16Array; h: Float32Array<ArrayBuffer>; normal: Uint8Array<ArrayBuffer> }
const SHADE_DEPTH = 6;

/** The height the shadow reaches over every point: carried from the sun's side across the square, one line after another. */
function shadeTop(h: Float32Array, n: number, step: number, [sx, sy, sz]: [number, number, number]): Float32Array {
  const top = new Float32Array(n * n).fill(-1e4), alongX = Math.abs(sx) >= Math.abs(sz);
  const main = alongX ? sx : sz, drift = (alongX ? sz : sx) / Math.abs(main), back = Math.sign(main);
  const drop = (Math.hypot(1, drift) * step * sy) / Math.hypot(sx, sz);
  const at = (a: number, b: number): number => (alongX ? b * n + a : a * n + b);
  for (let k = 1; k < n; k++) {
    const a = back > 0 ? n - 1 - k : k, from = a + back;
    for (let b = 0; b < n; b++) {
      const q = Math.min(n - 1.001, Math.max(0, b + drift)), i = Math.floor(q), f = q - i, p0 = at(from, i), p1 = at(from, i + 1);
      const high = Math.max(h[p0], top[p0]) * (1 - f) + Math.max(h[p1], top[p1]) * f;
      top[at(a, b)] = high - drop;
    }
  }
  return top;
}

interface FineJob { key: HillKey; n: number; size: number; url: string; wide: ArrayBuffer; far: ArrayBuffer }
export interface FineResult {
  key: HillKey; grid: ArrayBuffer; detail: ArrayBuffer; h: Baked['h'];
  horizons: Uint8Array;
  normals: Uint8Array<ArrayBuffer>[]; kinds: Uint8Array<ArrayBuffer>[];
}

function mips(data: Uint8Array<ArrayBuffer>, width: number) {
  const levels = [data];
  while (width > 1) {
    const n = width >> 1, next = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const a = (y * width + x) * 8, b = a + width * 4;
      for (let c = 0; c < 4; c++) next[(y * n + x) * 4 + c] = (data[a+c] + data[a+4+c] + data[b+c] + data[b+4+c] + 2) >> 2;
    }
    levels.push(next);
    data = next;
    width = n;
  }
  return levels;
}

async function fineSurvey({ key, n, size, url, wide, far }: FineJob) {
  const get = (name: string) => grab(url + name).then(r => r.arrayBuffer()).then(unpack);
  const { carved, half } = HILLS[key];
  const [grid, detail, image] = await Promise.all([get('hill.bin'), carved ? get('detail.bin') : new ArrayBuffer(0),
    grab(url + 'kind.jpg').then(r => r.blob()).then(b => createImageBitmap(b))]);
  const empty = new ArrayBuffer(0);
  supplyValley(key, [wide, grid, empty, empty, far, detail, empty]);
  await valleyReady;
  const step = 2 * half / (n - 1);
  const { h, normal } = bake({ n, step, dz: step, x: 0, z: 0, sun: reference });
  const ctx = new OffscreenCanvas(size, size).getContext('2d')!;
  ctx.drawImage(image, 0, 0, size, size);
  image.close();
  const kinds = mips(new Uint8Array(ctx.getImageData(0, 0, size, size).data.buffer), size);
  const normals = mips(normal, n);
  const horizons = bakeHorizons(240, [2 * half, 2 * HALF]);
  (self as unknown as Worker).postMessage({ key, grid, detail, h, normals, kinds, horizons } satisfies FineResult,
    [grid, detail, h.buffer, horizons.buffer, ...normals.map(a => a.buffer), ...kinds.map(a => a.buffer)]);
}

const run = async (e: MessageEvent<FineJob | BakeJob | { n: number; spans: number[] }>) => {
  if ('key' in e.data) return fineSurvey(e.data);
  await valleyReady;
  if ('spans' in e.data) {
    const start = performance.now();
    const endHorizons = audit?.begin('geometry', 'horizons');
    const pixels = bakeHorizons(e.data.n, e.data.spans);
    endHorizons?.();
    (self as unknown as Worker).postMessage({ pixels, ms: performance.now() - start }, [pixels.buffer]);
    return;
  }
  const endLandMesh = audit?.begin('geometry', 'land mesh');
  const { h, normal } = bake(e.data);
  endLandMesh?.();
  // This one-shot worker is finished with its survey. Pass ownership on.
  const strip = e.data.returnStrip ? WIDE.h : undefined;
  const buffers: Transferable[] = [h.buffer, normal.buffer];
  if (strip) buffers.push(strip.buffer as ArrayBuffer);
  (self as unknown as Worker).postMessage({ h, normal, strip } satisfies Baked, buffers);
};

self.onmessage = e => run(e).catch(error => self.postMessage({ error: String(error) }));

function bake(job: BakeJob): Baked {
  // Keep the reference shadow available even when starting at another hour.
  const { n, step, dz, x: cx, z: cz } = job, half = ((n - 1) * step) / 2;
  const h = new Float32Array(n * n), normal = new Uint8Array(n * n * 4);
  // Every visit must see the same middle surface when fine detail fades.
  const local = half < HALF;
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++)
    h[k] = relief(i * step - half + cx, (j - (n - 1) / 2) * dz + cz, local);
  const top = shadeTop(h, n, step, [reference[0], reference[1], reference[2] * step / dz]);
  for (let j = 0, k = 0; j < n; j++)
    for (let i = 0; i < n; i++, k++) {
      const x = (h[j * n + Math.max(0, i - 1)] - h[j * n + Math.min(n - 1, i + 1)]) / (2 * step);
      const z = (h[Math.max(0, j - 1) * n + i] - h[Math.min(n - 1, j + 1) * n + i]) / (2 * dz);
      const y = 1 / Math.hypot(x, 1, z);
      normal[k * 4] = Math.round((x * y * 0.5 + 0.5) * 255);
      normal[k * 4 + 1] = Math.round(y * 255);
      normal[k * 4 + 2] = Math.round((z * y * 0.5 + 0.5) * 255);
      normal[k * 4 + 3] = Math.round(Math.min(1, Math.max(0, (top[k] - h[k]) / SHADE_DEPTH)) * 255);
    }
  return { h, normal };
}
