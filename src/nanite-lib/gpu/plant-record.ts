// Valley plants only. Offsets are words, both in the worker's eight
// floats and in the four unsigned words shared by culling and drawing.
const TAU = 2 * Math.PI;
export function packPlant(p: Uint32Array, o: number, a: Float32Array, i: number) {
  const x = Math.round(a[i] * 512) + 8388608, z = Math.round(a[i+2] * 256) + 8388608;
  const y = Math.round(a[i+1] * 256) + 32768, s = Math.round(a[i+3] * 4096);
  const u = Math.round(a[i+4] * 8191) + 8191, v = Math.round(a[i+5] * 8191) + 8191;
  const t = a[i+6], turn = a[i+7] / TAU, level = Math.floor(turn);
  const phase = Math.floor((turn - level) * 2048);
  if (!(x >= 0 && x < 16777216 && z >= 0 && z < 16777216 && y >= 0 && y < 262144 &&
    s >= 0 && s < 16384 && u >= 0 && u <= 16382 && v >= 0 && v <= 16382 &&
    t >= 0 && t < 32 && Number.isInteger(t) && level >= 0 && level < 16))
    throw new RangeError('Plant outside the compact layout at float ' + i);
  p[o] = x | phase << 24;
  p[o+1] = z | t << 24 | (phase >>> 8) << 29;
  p[o+2] = y | s << 18;
  p[o+3] = u | v << 14 | level << 28;
}

export function readPlant(p: Uint32Array, o: number, a: Float32Array, i = 0, b = a, j = i + 4) {
  const x = p[o], z = p[o+1], y = p[o+2], r = p[o+3];
  a[i] = ((x & 0xffffff) - 8388608) / 512;
  a[i+1] = ((y & 0x3ffff) - 32768) / 256;
  a[i+2] = ((z & 0xffffff) - 8388608) / 256;
  a[i+3] = (y >>> 18) / 4096;
  // The basis length encodes competition. Normalizing would erase it.
  b[j] = ((r & 16383) - 8191) / 8191;
  b[j+1] = (((r >>> 14) & 16383) - 8191) / 8191;
  b[j+2] = (z >>> 24) & 31;
  const phase = (x >>> 24) | ((z >>> 29) << 8);
  b[j+3] = ((r >>> 28) + (phase + .5) / 2048) * Math.fround(TAU);
}

/** Consume one owned worker tile. Each destination ends before the next
 * unread record, even when clipping left an oversized backing buffer. */
export function packTile(src: Float32Array): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(src.buffer, src.byteOffset, src.length / 2);
  for (let i = 0; i < src.length; i += 8) packPlant(words, i / 2, src, i);
  const raw = src.buffer as ArrayBufferLike & { transfer?: (n: number) => ArrayBuffer };
  if (!src.byteOffset && raw.transfer) return new Uint32Array(raw.transfer(words.byteLength));
  return words.slice();
}
