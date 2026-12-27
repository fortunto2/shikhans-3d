import { plantZones } from './plant-zones.ts';
import { audit } from './nanite-lib/startup-audit.ts';
import { grab } from './grab.ts';

// The page reuses its compressed road and cover downloads. Decode them
// here so the UI never has to copy or pack a 4096-square texture.
interface Job { salt: number; url: string; root: string; size: number; road: ArrayBuffer; cover: ArrayBuffer }
export interface Surface { atlas: Uint8Array<ArrayBuffer>; near: Uint8Array<ArrayBuffer> }
const unpack = async (b: ArrayBuffer) => {
  const end = audit?.begin('decode','surface gzip');
  const bytes = new Uint8Array(await new Response(
  new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  end?.();
  return bytes;
};

async function masks(root: string, cover: ArrayBuffer) {
  const [bytes, d] = await Promise.all([grab(root + 'surface.bin').then(r => r.arrayBuffer()).then(unpack), unpack(cover)]);
  if (bytes.length !== 641 * 1681 * 7 || d.length !== 1281 * 1281 * 4) throw new Error('Unexpected valley surface dimensions');
  const data = new Uint8Array(1282 * 2962 * 4);
  for (let j = 0, k = 0; j < 1281; j++) for (let i = 0; i < 1281; i++, k += 4) {
    const o = (j * 1282 + i) * 4;
    data[o] = Math.min(255, d[k] * 10);
    data[o + 1] = d[k + 1] === 2 ? 255 : 0;
    data[o + 2] = d[k + 3];
    data[o + 3] = d[k + 1] === 1 ? 255 : 0;
  }
  for (let j = 0; j < 1281; j++) {
    const end = (j * 1282 + 1280) * 4;
    data.copyWithin(end + 4, end, end + 4);
  }
  for (let j = 0, k = 0; j < 1681; j++) for (let i = 0; i < 641; i++) {
    const o = ((1281 + j) * 1282 + i) * 4;
    for (let c = 0; c < 4; c++) data[o + c] = bytes[k++];
    // The coarse terrain outlives individual crowns. Tint its summer
    // picture with the measured canopy before mip filtering, so distant
    // woods still read as stands when no instance tile is resident.
    const h = Math.min(1, Math.max(0, (data[o] - 20) / 90));
    const shade = h * h * (3 - 2 * h);
    const rgb = o + 641 * 4;
    data[rgb] = Math.round(bytes[k++] * (1 - .56 * shade));
    data[rgb+1] = Math.round(bytes[k++] * (1 - .47 * shade));
    data[rgb+2] = Math.round(bytes[k++] * (1 - .51 * shade));
  }
  return data;
}

async function colour(url: string, size: number, road: ArrayBuffer) {
  const [img, d] = await Promise.all([grab(url + 'colour.jpg').then(r => r.blob()).then(b =>
    size < 4096 ? createImageBitmap(b, { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' })
      .catch(() => createImageBitmap(b)) : createImageBitmap(b)), unpack(road)]);
  if (d.length !== 4096 * 4096) throw new Error('Unexpected road dimensions');
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, size, size);
  img.close();
  const rgba = new Uint8Array(ctx.getImageData(0, 0, size, size).data.buffer);
  const stride = 4096 / size;
  for (let j = 0, a = 3; j < size; j++) for (let i = 0; i < size; i++, a += 4) rgba[a] = d[(j * 4096 + i) * stride];
  return rgba;
}
// Download and decode while the strip terrain worker still uses the survey.
let receiveStrip: (h: Uint16Array) => void;
const strip = new Promise<Uint16Array>(resolve => { receiveStrip = resolve; });
const bake = async ({ url, root, size, road, cover, salt }: Job) => {
  const [atlas, near] = await Promise.all([masks(root, cover), colour(url, size, road)]);
  plantZones(await strip, atlas, salt);
  (self as unknown as Worker).postMessage({ atlas, near } satisfies Surface, [atlas.buffer, near.buffer]);
};
self.onmessage = ({ data }: MessageEvent<Job | Uint16Array>) => {
  if (data instanceof Uint16Array) receiveStrip(data);
  else bake(data).catch(error => self.postMessage({ error: String(error) }));
};
self.onmessageerror = () => self.postMessage({ error: 'Cannot decode surface job' });
