// Present-day strip, +z south, 20 m samples. Habitat boundaries, scales,
// thresholds and probabilities are guesses, including extrapolation to other
// hills and dates. The canopy survey is a proxy for forest, not individual trees.
import { colonies } from './colonies.ts';
export const habitats = Object.keys(colonies);
let offset = 0;
const ranges = Object.fromEntries(Object.entries(colonies).map(([name, row], index) => {
  const start = offset;
  offset += row.length;
  return [name, { index, start, count: row.length }];
}));
if (offset > 16) throw new Error('Colony slots exceed four bits');
const W = 641, H = 1681;
function ramp(x: number, lo: number, hi: number) {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}
export function plantZones(h: Uint16Array, atlas: Uint8Array, salt: number, labels?: Uint8Array) {
  if (h.length !== W * H || atlas.length !== 1282 * 2962 * 4) throw new Error('Bad plant survey');
  // Dither competing habitats over neighbouring survey points. Independent
  // draws keep the species choice unrelated to elevation or compass angle.
  let state = 0;
  const draw = () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i, x = Math.max(1, Math.min(W - 2, i)), z = Math.max(1, Math.min(H - 2, j));
    // A changed survey cell must not shift the random sequence downstream.
    state = Math.imul(k + 1, 0x9e3779b1) ^ salt;
    const a = z * W + x, y = h[a] / 64;
    const dx = (h[a-1] - h[a+1]) / 2560, dz = (h[a-W] - h[a+W]) / 2560;
    const slope = Math.sqrt(dx * dx + dz * dz);
    // Nearest canopy >= 4 m within two samples. Ignore the atlas's RGB half.
    let distance2 = 9;
    for (let v = Math.max(-2,-j); v <= Math.min(2,H-1-j); v++)
      for (let u = Math.max(-2,-i); u <= Math.min(2,W-1-i); u++)
        if (atlas[((1281+j+v)*1282+i+u)*4] >= 40) distance2 = Math.min(distance2, u*u + v*v);
    const edge = (distance2 ? .94 : .36) * (1 - ramp(distance2, 1, 5));
    const south = dz - .4 * dx;

    // A lower hill can still have a crown. Compare with the shoulders 200 m
    // away and require a drop in both directions across at least one axis.
    let summit = 0;
    if (y > 125 && i >= 10 && i < W - 10 && j >= 10 && j < H - 10) {
      const across = Math.min(Math.max(h[k-10], h[k+10]), Math.max(h[k-10*W], h[k+10*W]));
      summit = ramp(y, 125, 185) * ramp(y - across / 64, 6, 32) * (1 - ramp(slope, .16, .5));
    }
    // Use a lower transition on sunny faces. Flat high turf stays upper
    // steppe even when the summit is too broad for the prominence test.
    const upper = ramp(y + 30 * south, 115, 200);
    const foot = 1 - ramp(y + 50 * slope, 65, 132);
    const zone = draw() < summit ? ranges.summit : draw() < upper ? ranges.upper :
      draw() < foot ? (draw() < edge ? ranges.verge : ranges.foot) : ranges.middle;
    if (labels) labels[k] = zone.index;
    // Four bits per photo texel, read only at mip zero in colonyKind.
    // Streaming stops at row 1280 and the years pass writes only alpha.
    const { start, count } = zone;
    const id = start + Math.floor(draw() * count), o = ((1281+j)*1282+641+i)*4;
    atlas[o] = (atlas[o] & 254) | (id & 1);
    atlas[o+1] = (atlas[o+1] & 254) | ((id >> 1) & 1);
    atlas[o+2] = (atlas[o+2] & 252) | (id >> 2);
  }
}
