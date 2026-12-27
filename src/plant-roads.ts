// The live road field changes as the visitor moves. Only planting
// workers see an immutable snapshot. Most runs of 64 samples are all
// 254 (open ground), so let them point at a single copy of that run.
export function plantRoads(source: Uint8Array) {
  if (source.length !== 4096 * 4096) return;
  const words = new Uint32Array(source.buffer, source.byteOffset, source.length / 4);
  const offsets = new Uint32Array(source.length / 64);
  let size = 64;
  for (let i = 0; i < words.length; i += 16) {
    for (let j = i; j < i + 16; j++) {
      if (words[j] === 0xfefefefe) continue;
      offsets[i >>> 4] = size;
      size += 64;
      break;
    }
  }
  if (size + offsets.byteLength >= source.length) return;
  const data = new Uint8Array(size);
  data.fill(254, 0, 64);
  const dst = new Uint32Array(data.buffer);
  for (let i = 0; i < offsets.length; i++) {
    if (!offsets[i]) continue;
    const start = offsets[i] >>> 2;
    for (let j = 0; j < 16; j++) dst[start + j] = words[16*i + j];
  }
  return { offsets, data };
}
