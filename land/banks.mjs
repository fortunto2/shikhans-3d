// Run after strip.py with node --experimental-strip-types land/banks.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { course, makeCourse, X, Z, STEP, W, H, ROWS, SIDE } from '../src/river/course.ts';
globalThis.self = { addEventListener() {} };
const { stripGrid, wideAt } = await import('../src/valley.ts');
const root = 'public/valley/';
const bytes = name => Uint8Array.from(readFileSync(root + name)).buffer;
const wide = stripGrid(Uint8Array.from(gunzipSync(bytes('strip.bin'))).buffer);
makeCourse(bytes('course.json'), (x,z) => wideAt(wide,x,z));
const clamp = x => Math.max(0, Math.min(1, x));
function ease(x) { const a = clamp(x); return a * a * (3 - 2 * a); }
let pixels;
export function bake() {
  pixels = new Uint8Array(W * H * 4).fill(255);
  const best = new Float32Array(W * H).fill(Infinity);
  for (let i = 1; i < course.length; i++) {
    const a = course[i - 1], b = course[i], dx = b.x - a.x, dz = b.z - a.z, r = Math.max(a.radius, b.radius) + 42;
    for (let j = Math.floor((Math.min(a.z, b.z) - r - Z) / STEP); j <= (Math.max(a.z, b.z) + r - Z) / STEP; j++)
      for (let k = Math.floor((Math.min(a.x, b.x) - r - X) / STEP); k <= (Math.max(a.x, b.x) + r - X) / STEP; k++) {
        const u = X + k * STEP - a.x, v = Z + j * STEP - a.z, t = clamp((u * dx + v * dz) / (dx * dx + dz * dz));
        const d2 = (u - dx * t) ** 2 + (v - dz * t) ** 2, o = j * W + k;
        if (d2 >= best[o]) continue;
        best[o] = d2;
        const s = i - 1 + t, side = Math.sign(dx * v - dz * u);
        const cut = ease(.5 - side * (a.turn + (b.turn - a.turn) * t) * .85 + .16 * Math.sin(s * 1.2));
        const d = Math.sqrt(d2) - a.radius - (b.radius - a.radius) * t + side * (Math.sin(s * 1.7) + .65 * Math.sin(s * .89));
        const level = Math.round((a.level + (b.level - a.level) * t) * 1024);
        pixels[o * 4] = Math.round(clamp((d + 20) / 51) * 255);
        pixels[o * 4 + 1] = Math.round(cut * 255);
        pixels[o * 4 + 2] = level >> 8;
        pixels[o * 4 + 3] = level & 255;
      }
  }
  return pixels.buffer;
}

bake();
// One guard row and column per tile for bilinear filtering. The first
// ROWS rows hold tile coordinates. Empty blocks share tile (0,0).
const atlas = new Uint8Array(SIDE * SIDE * 4).fill(255);
let slot = 1;
for (let j=0; j<H; j+=32) for (let i=0; i<W; i+=32) {
  let live = false;
  for (let y=0; y<=32; y++) for(let x=0; x<=32; x++)
    if (pixels[4*((j+y)*W+i+x)] < 255) live = true;
  const id = live ? slot++ : 0, col = id % Math.floor(SIDE/33), row = Math.floor(id / Math.floor(SIDE/33));
  const k = 4*(j/32*SIDE+i/32);
  atlas[k] = col; atlas[k+1] = row;
  if (!live) continue;
  for (let y=0; y<=32; y++) {
    const from = ((j+y)*W+i)*4;
    atlas.set(pixels.subarray(from,from+132), ((ROWS+row*33+y)*SIDE+col*33)*4);
  }
}
console.log(slot, 'tiles');
writeFileSync(root+'banks.bin',gzipSync(atlas));
