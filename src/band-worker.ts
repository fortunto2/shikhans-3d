// Reproject an 800 m band into the visit's lattice. Only one source survey
// is decoded at a time. The page asks for the next band after uploading this one.
import { autumnAt, fallOf } from './autumn-cpu.ts';
import { grab } from './grab.ts';

export interface BandJob { density: number; autumn: number; url: string; row: number; x: number; z: number; width: number }
export interface Band {
  row: number; road: Uint8Array<ArrayBuffer>; cover: Uint8Array<ArrayBuffer>;
  colour: Uint8Array<ArrayBuffer>[]; mask: Uint8Array<ArrayBuffer>[]; canopy: Uint8Array<ArrayBuffer>;
}
async function read(url: string) {
  const r = await grab(url);
  return new Uint8Array(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
let previous = '', road: Uint8Array, cover: Uint8Array, picture: Blob;

function pyramid(data: Uint8Array<ArrayBuffer>, width: number, rows: number) {
  const levels = [data];
  while (!(rows & 1)) {
    const next = new Uint8Array(width * rows);
    for (let y = 0, o = 0; y < rows; y += 2) for (let x = 0; x < width; x += 2) {
      const a = (y * width + x) * 4, b = a + width * 4;
      for (let c = 0; c < 4; c++) next[o++] = (data[a+c] + data[a+4+c] + data[b+c] + data[b+4+c] + 2) >> 2;
    }
    data = next;
    levels.push(next);
    width >>= 1; rows >>= 1;
  }
  return levels;
}

const bake = async ({ data }: MessageEvent<BandJob>) => {
  const { row, width, url, x, z } = data;
  if (previous !== url) {
    [road, cover, picture] = await Promise.all([read(url + 'road.bin'), read(url + 'cover.bin'), grab(url + 'colour.jpg').then(r => r.blob())]);
    previous = url;
  }
  const left = Math.round(-x / 3.125), top = Math.round((row * 800 - z + 6400) / 3.125);
  const distance = new Uint8Array(4096 * 256).fill(255);
  for (let j = 0; j < 256; j++) {
    if (j + top < 0 || j + top >= 4096) continue;
    const from = (j + top) * 4096;
    distance.set(road.subarray(from + Math.max(0, left), from + 4096 + Math.min(0, left)), j * 4096 + Math.max(0, -left));
  }
  const rows = width / 16;
  const image = await createImageBitmap(picture, left, top, 4096, 256, { resizeWidth: width, resizeHeight: rows });
  const ctx = new OffscreenCanvas(width, rows).getContext('2d')!;
  ctx.fillStyle = '#889158';
  ctx.fillRect(0, 0, width, rows);
  ctx.drawImage(image, 0, 0);
  image.close();
  const rgb = new Uint8Array(ctx.getImageData(0, 0, width, rows).data.buffer), scale = 4096 / width;
  for (let j = 0, a = 3; j < rows; j++) for (let i = 0; i < width; i++, a += 4)
    rgb[a] = distance[(j * 4096 + i) * scale];
  const raw = new Uint8Array(1281 * 80 * 4), packed = new Uint8Array(1280 * 80 * 4);
  const ix = Math.round(-x / 10), iz = Math.round((row * 800 - z + 6400) / 10);
  for (let j = 0; j < 80; j++) for (let i = 0; i <= 1280; i++) {
    if (i + ix < 0 || i + ix > 1280 || j + iz < 0 || j + iz > 1280) continue;
    const src = ((j + iz) * 1281 + i + ix) * 4, dest = (j * 1281 + i) * 4;
    for (let c = 0; c < 4; c++) raw[dest+c] = cover[src+c];
    if (i === 1280) continue;
    const p = (j * 1280 + i) * 4;
    packed[p] = Math.min(255, cover[src] * 10);
    packed[p+1] = cover[src+1] === 2 ? 255 : 0;
    packed[p+2] = cover[src+3];
    packed[p+3] = cover[src+1] === 1 ? 255 : 0;
  }
  const canopy = shade(data);
  const colour = pyramid(rgb, width, rows), mask = pyramid(packed, 1280, 80);
  (self as unknown as Worker).postMessage({ row, road: distance, cover: raw, colour, mask, canopy } satisfies Band,
    [raw.buffer, distance.buffer, canopy.buffer, ...colour.map(a => a.buffer), ...mask.map(a => a.buffer)]);
};
self.onmessage = e => bake(e).catch(error => self.postMessage({ error: String(error) }));

// Approximate coverPixels before the trees themselves arrive. Crown area
// follows squared height above the shrub layer. The two 5-cell box passes
// in cover.ts are one triangular filter. Read a halo across band boundaries.
function shade({ x, z, row, density, autumn }: BandJob) {
  const out = new Uint8Array(1024 * 64 * 4);
  const area = new Float32Array(1032 * 72), horizontal = new Float32Array(1024 * 72);
  for (let j = 0; j < 72; j++) for (let i = 0; i < 1032; i++) {
    const u = ((i - 3.5) * 12.5 - x) / 10, v = ((j - 3.5) * 12.5 + row * 800 - z + 6400) / 10;
    if (u < 0 || v < 0 || u >= 1280 || v >= 1280) continue;
    const a = Math.floor(u), b = Math.floor(v), f = u - a, t = v - b, k = (b * 1281 + a) * 4;
    const h = (cover[k] * (1-f) + cover[k+4] * f) * (1-t) + (cover[k+5124] * (1-f) + cover[k+5128] * f) * t;
    area[j * 1032 + i] = Math.max(0, h - 2) ** 2;
  }
  for (let j = 0; j < 72; j++) for (let i = 0; i < 1024; i++) {
    let sum = 0;
    for (let d = -4; d <= 4; d++) sum += (5 - Math.abs(d)) * area[j * 1032 + i + d + 4];
    horizontal[j * 1024 + i] = sum / 25;
  }
  for (let j = 0; j < 64; j++) for (let i = 0; i < 1024; i++) {
    let sum = 0;
    for (let d = -4; d <= 4; d++) sum += (5 - Math.abs(d)) * horizontal[(j + d + 4) * 1024 + i];
    const k = (j * 1024 + i) * 4;
    const turn = autumnAt((i + .5) * 12.5 - 6400 - x, (j + .5) * 12.5 + row * 800 - z, .5, autumn);
    out[k] = Math.round(255 * Math.tanh(sum / 25 * density / 255));
    out[k+1] = out[k] ? Math.min(255, 10 + 255 * fallOf(turn)) : 0;
    out[k+2] = out[k] ? 127.5 * turn : 0;
  }
  return out;
}
