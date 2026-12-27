import { audit } from './nanite-lib/startup-audit.ts';
import {local,screeAt,paint,waterShare,strength,woodland,corridor} from './years/skin.ts';
import { active, inPatch, onGrid, yearFrame, moving } from './years/index.ts';
import { roadLine } from './road/clearance.ts';
import { carved, makeCourse, receive, setBox } from './river/course.ts';
import { grab } from './grab.ts';
import { centre, NORTH, SOUTH } from './survey.ts';
import { plantRoads } from './plant-roads.ts';
import { HILLS, hill as place, HILL_KEY, setHill, type HillKey } from './hill.ts';
// The country round a hill (hill.ts; exported from the flight page by ../export.py): relief, woodland, water, roads.
// Plain TypeScript, no three.js: the planting workers read it too. Origin: the middle of the hill's square; x east,
// z south, metres. Heights: 1/64 m over the valley's lowest ground.
/** Where the hill's files are. */
export const LAND = HILL_KEY === 'toratau' ? './valley/' : `./valley/${HILL_KEY}/`;
const load = (f: string): Promise<ArrayBuffer> => grab(LAND + f).then((r) => r.arrayBuffer());
export const unpack = (b: ArrayBuffer): Promise<ArrayBuffer> => {
  const end = audit?.begin('decode', 'gzip ' + b.byteLength);
  const p = new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  if (end) p.then(() => end(), () => end('failed'));
  return p;
};
export const HALF = 6400; // m: the known land's half side
export let HILL_HALF = place.half; // (a worker learns it with its files)
export const FAR_HALF = 40000; // m: the coarse country beyond
/** A square grid of 16-bit heights: n points a side, `step` m apart, its middle at the origin; `low` the height of 0. */
export interface Grid { n: number; rows?: number; step: number; h: Uint16Array; low: number }
const grid = (b: ArrayBuffer, half: number, low = 0): Grid => {
  const h = new Uint16Array(b), n = Math.round(Math.sqrt(h.length));
  return { n, step: (half * 2) / (n - 1), h, low };
};
const none = new Uint16Array(4), bytes0 = new Uint8Array(0);
export const WIDE: Grid = { n: 2, step: 1, h: none, low: 0 }, HILL: Grid = { ...WIDE }, FAR: Grid = { ...WIDE };
/** What the carved hill adds to HILL: a point a metre, 1/64 m (ledges, ribs, fallen blocks; ../relief/). */
export const DETAIL = { n: 2401, d: new Int8Array(0) };
/** 10 m points over the known land: canopy height (m), kind (0 grass, 1 scree, 2 rock, 3 wood, 4 water), -, water. */
export const COVER = { n: 1281, step: 10, d: bytes0 };
/** Texels over the known land: metres past the nearest road's edge x 8 + 32 (below 32: on it). */
export const ROAD = { n: 4096, d: bytes0 };
/** Palette codes of the country beyond the strip, 2048 a side over 80 km (land/country.py). */
export const PARCELS = { n: 2048, d: bytes0 };
/**
 * The unpacked files. The page downloads them, a worker gets them from the page (handValley): when each of ten workers fetched its own,
 * Safari, which does not join equal requests, downloaded 50 MB instead of 5 and started 10 s later.
 */
const page = typeof document !== 'undefined', loaded = page ? ['strip.bin', 'hill.bin', 'cover.bin', 'road.bin', 'far.bin', ...(place.carved ? ['detail.bin'] : [])].map(f => f === 'strip.bin' || f === 'far.bin' ? grab('./valley/' + f).then(r => r.arrayBuffer()) : load(f)) : [];
/**
 * When work that needs no download may start. Safari's downloads (HTTP/3) starve while a dozen workers compute: 5 MB took 1.5 s on an idle
 * Mac, 4 s beside ten busy workers and 10 s beside the whole start. There the files come first; other browsers do both at once.
 */
export const quiet: Promise<unknown> = page && 'GestureEvent' in window ? Promise.all(loaded).then(() => {}, () => {}) : Promise.resolve();
/** The canopy and the roads as downloaded, for the ground's picture. Asked once, last: the packed files are let go with it (5 MB). */
export const packedSurface = () => Promise.all(loaded.splice(0).slice(2, 4));
// The atlas was baked against the same strip by land/banks.mjs.
function pageFiles(): Promise<ArrayBuffer[]> {
  const grids = loaded.map(file => file.then(unpack));
  const banks = grab('./valley/banks.bin').then(r => r.arrayBuffer()).then(unpack);
  const river = Promise.all([grids[0], grab('./valley/course.json').then(r => r.arrayBuffer())]).then(([relief, bytes]) => {
    const wide = stripGrid(relief);
    const endRiver = audit?.begin('parse', 'river');
    makeCourse(bytes, (x, z) => wideAt(wide, x, z));
    endRiver?.();
    return banks;
  });
  if (!place.carved) grids.push(Promise.resolve(new ArrayBuffer(0)));
  return Promise.all([...grids, river]);
}
let deliver: (data: ArrayBuffer[]) => void;
export function supplyValley(key: HillKey, data: ArrayBuffer[]) {
  setHill(key);
  HILL_HALF = place.half;
  SPAWN = place.spawn;
  setBox();
  deliver(data);
}
let roadRuns: Uint32Array | undefined;
const files: Promise<ArrayBuffer[]> = page ? pageFiles() : new Promise(resolve => {
  deliver = resolve;
  self.addEventListener('message', (e: MessageEvent<{ valley?: ArrayBuffer[]; hill: HillKey; roadRuns?: Uint32Array }>) => {
    if (!e.data.valley) return;
    e.stopImmediatePropagation();
    roadRuns = e.data.roadRuns;
    supplyValley(e.data.hill, e.data.valley);
  });
});
// Start the local survey and planting without waiting for the additional
// country download. Only the strip and far terrain bakes need this buffer.
const full = page ? Promise.all([files, grab('./valley/country.bin').then(r => r.arrayBuffer()).then(unpack)])
  .then(([local, outer]) => [...local, outer]) : files;
/** Gives a worker that reads this module its copy (`relief`: the heights alone, the bank profile is applied after interpolation); its job may be posted before. */
export const handValley = (w: Worker, relief = false, fine = true, country = false): Promise<void> => (country ? full : files).then(all => {
  // The strip and country are identical across visits. Neither bake needs
  // its own copy of the carved metre grid or the local survey.
  const valley = all.map((b, i) => {
    const needed = !relief || i === 7 || i === 0 || i === 4 || (fine && (i === 1 || i === 5));
    return needed ? b : new ArrayBuffer(0);
  });
  w.postMessage({ hill: HILL_KEY, valley });
});
/** Prepare one snapshot for the initial planting batch. Never change
 * the page's own grids or keep the snapshot in a module-level promise. */
export function plantingSurvey(compact: boolean, remaining: number) {
  if (!compact) return (w: Worker) => handValley(w);
  const snapshot = files.then(all => {
    const valley = all.slice(), roads = plantRoads(new Uint8Array(all[3]));
    if (roads) valley[3] = roads.data.buffer;
    return { hill: HILL_KEY, valley, roadRuns: roads?.offsets };
  });
  return (w: Worker) => snapshot.then(data => {
    // Only the private snapshot can move. The page streams its original.
    const move = --remaining === 0 && data.roadRuns;
    w.postMessage(data, move ? [move.buffer, data.valley[3]] : []);
  });
}

const middle: Grid = { n: 1121, rows: 1561, step: 40, low: -20, h: none };
/** Workers wait for their data here, never in a top-level await that would lose messages. */
export const valleyReady: Promise<void> = full.then(([w, p, c, r, f, d, river, country]) => {
  if (country?.byteLength) {
    if (country.byteLength !== 1121 * 1561 * 2) throw new Error('Bad country grid');
    middle.h = new Uint16Array(country);
  }
  const endValleyGrids = audit?.begin('parse', 'valley grids');
  receive(river);
  Object.assign(WIDE, stripGrid(w));
  Object.assign(HILL, grid(p, HILL_HALF));
  Object.assign(FAR, grid(f, FAR_HALF, -20));
  DETAIL.d = new Int8Array(d);
  COVER.d = new Uint8Array(c);
  endValleyGrids?.();
  ROAD.d = new Uint8Array(r);
});

export let STRIP_REACH = HILL_HALF; // furthest possible stone cell from a visit origin
export const STRIP_HALF = 16800;
export const stripGrid = (b: ArrayBuffer): Grid => ({ n: 641, rows: 1681, step: 20, low: 0, h: new Uint16Array(b) });
export const wideAt = (g: Grid, x: number, z: number) => cubic(g, x + place.at[0], z + place.at[1] + 10400);

/** Catmull-Rom through the grid's points (a straight interpolation shows the grid as facets). */
function cubic(g: Grid, x: number, z: number): number {
  const m = g.n - 1, last = (g.rows ?? g.n) - 1, u = Math.min(m, Math.max(0, x / g.step + m / 2)), v = Math.min(last, Math.max(0, z / g.step + last / 2));
  const i = Math.min(m - 1, Math.floor(u)), j = Math.min(last - 1, Math.floor(v)), f = u - i, t = v - j;
  const row = (r: number): number => {
    const k = Math.min(last, Math.max(0, r)) * g.n;
    const a = g.h[k + Math.max(0, i - 1)], b = g.h[k + i], c1 = g.h[k + i + 1], d = g.h[k + Math.min(m, i + 2)];
    return b + 0.5 * f * (c1 - a + f * (2 * a - 5 * b + 4 * c1 - d + f * (3 * (b - c1) + d - a)));
  };
  const a = row(j - 1), b = row(j), c1 = row(j + 1), d = row(j + 2);
  return (b + 0.5 * t * (c1 - a + t * (2 * a - 5 * b + 4 * c1 - d + t * (3 * (b - c1) + d - a)))) / 64 + g.low;
}
export let fineKey = HILL_KEY;
let focus = { x: 0, z: 0 };
export let fineWeight = 1, reliefVersion = 0, maskVersion = 0;
// Grass bounds key on the survey view. Retain the same storage, and only
// invalidate slower relief consumers once the visitor reaches the new stop.
yearFrame.add(()=>{
  if(fineKey==='shakhtau') HILL.h=HILL.h.subarray();
  if(!moving())reliefVersion++;
});
const maskChanges = new Uint32Array(16);
export function masksChanged(z: number, radius: number, since: number) {
  for (let row = Math.floor((z - radius) / 800); row <= Math.floor((z + radius) / 800); row++)
    if (maskChanges[(row + 8) & 15] > since) return true;
  return false;
}
export function fadeFine(weight: number) { if (weight === 1 && fineWeight !== 1) reliefVersion++; fineWeight = weight; }
export function installFine(key: HillKey, heights: ArrayBuffer, detail: ArrayBuffer) {
  // Both startup messages hold the same two buffers. Workers already
  // have their own copies. Subsequent visits load their own fine survey.
  const dropFine = (all: ArrayBuffer[]) => { all[1] = all[5] = bytes0.buffer; };
  void files.then(dropFine);
  void full.then(dropFine);
  reliefVersion++;
  fineKey = key;
  focus = centre(key);
  HILL_HALF = HILLS[key].half;
  STRIP_REACH = Math.max(Math.abs(focus.x), Math.abs(focus.z)) + HILL_HALF;
  Object.assign(HILL, grid(heights, HILL_HALF));
  DETAIL.d = new Int8Array(detail);
}
/** The hill with its carved detail. */
function hill(x: number, z: number): number {
  if (!DETAIL.d.length) return cubic(HILL, x, z);
  const m = DETAIL.n, u = Math.min(m - 1.001, Math.max(0, x + HILL_HALF)), v = Math.min(m - 1.001, Math.max(0, z + HILL_HALF));
  const i = Math.floor(u), j = Math.floor(v), f = u - i, t = v - j, o = j * m + i, d = DETAIL.d;
  return cubic(HILL, x, z) + ((d[o] * (1 - f) + d[o + 1] * f) * (1 - t) + (d[o + m] * (1 - f) + d[o + m + 1] * f) * t) / 64;
}
const ease = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** How much of the hill's own fine grid counts at (x, z). */
export const hillShare = (x: number, z: number): number => 1 - ease(HILL_HALF - 60, HILL_HALF - 5, Math.max(Math.abs(x), Math.abs(z)));
/** How much of the known land's grid counts there (the coarse country past it). */
export const wideShare = (x: number, z: number): number => 1 - ease(HALF - 500, HALF - 40, Math.max(Math.abs(x + place.at[0]), HALF + NORTH - z - place.at[1], HALF + z + place.at[1] - SOUTH));
/** Sinkholes are cut into the finished ground (src/built/sink.ts does the same in the shader). Workers leave it unset: they plant round them. */
let sunk: ((x: number, z: number) => number) | undefined;
export const sinkWith = (depth: typeof sunk): void => { sunk = depth; };
/** Ground height (m) at world (x, z), as it is drawn. */
export const heightAt = (x: number, z: number): number => sunk ? unsunk(x, z) - sunk(x + place.at[0], z + place.at[1]) : unsunk(x, z);
function unsunk(x: number, z: number): number {
  if (page && countryStep) {
    const edge = Math.max(Math.abs(x + place.at[0]) - HALF, NORTH - z - place.at[1], z + place.at[1] - SOUTH);
    if (edge > -40) {
      const far = bakedCountry(x + place.at[0], z + place.at[1]);
      if (edge >= 0) return carved(x, z, far);
      const near = relief(x, z, false);
      return carved(x, z, near + (far-near)*ease(-40, 0, edge));
    }
  }
  return carved(x, z, relief(x, z, true, fineWeight));
}
// Match heightIn(2) for the camera and tree roots without retaining the
// entire uploaded float texture. Cache just the lattice points in use.
let countryStep = 0;
const tags = new Int32Array(page ? 65536 : 0), values = new Float32Array(tags.length);
export function useCountryStep(step: number) { countryStep = step; }
function lattice(i: number, j: number): number {
  const slot = (i & 255) | ((j & 255) << 8), tag = (i+2048) + (j+2048)*4096;
  if (tags[slot] !== tag) {
    tags[slot] = tag;
    values[slot] = relief(i*countryStep-place.at[0], j*countryStep-place.at[1], false);
  }
  return values[slot];
}
function bakedCountry(x: number, z: number): number {
  const u = Math.max(-FAR_HALF, Math.min(FAR_HALF,x))/countryStep;
  const v = Math.max(-FAR_HALF, Math.min(FAR_HALF,z))/countryStep;
  const i = Math.floor(u), j = Math.floor(v), a = u-i, b = v-j;
  return (lattice(i,j)*(1-a) + lattice(i+1,j)*a)*(1-b) + (lattice(i,j+1)*(1-a) + lattice(i+1,j+1)*a)*b;
}
// The shared elevation model is centred on Toratau even on a northern visit.
// The smaller survey extends to the north edge of the DEM.
function countryAt(x: number, z: number): number {
  x += place.at[0];
  z += place.at[1];
  const t = ease(21600, 22400, Math.max(Math.abs(x), z));
  if (t >= 1 || middle.h === none) return cubic(FAR, x, z);
  const y = cubic(middle, x, z + 8800);
  return t <= 0 ? y : y + (cubic(FAR, x, z) - y) * t;
}
const stripAtShakh = (x:number,z:number) => cubic(WIDE,x+HILLS.shakhtau.at[0],z+HILLS.shakhtau.at[1]+10400);
export function relief(x: number, z: number, fine = true, weight = 1): number {
  if(active) {
    const a=x+place.at[0]-HILLS.shakhtau.at[0], b=z+place.at[1]-HILLS.shakhtau.at[1];
    if(inPatch(a,b)){
      const k=fine && fineKey==='shakhtau'?weight:0;
      const local=k>0?onGrid(a,b,false,hill):0;
      return k===1 ? local : local*k + onGrid(a,b,true,stripAtShakh)*(1-k);
    }
  }
  return surveyHeight(x,z,fine,weight);
}
export function surveyHeight(x: number, z: number, fine = true, weight = 1): number {
  const q = wideShare(x, z);
  if (q < 1) return q <= 0 ? countryAt(x, z) : countryAt(x, z) * (1 - q) + wideAt(WIDE, x, z) * q;
  if (!fine) return wideAt(WIDE, x, z);
  const u = x - focus.x, v = z - focus.z, k = Math.min(weight, hillShare(u, v));
  return k <= 0 ? wideAt(WIDE, x, z) : k >= 1 ? hill(u, v) : wideAt(WIDE, x, z) * (1 - k) + hill(u, v) * k;
}
// A jump can outrun the band worker. Until the new row arrives, never
// use a road or a water mask from the same slot 12.8 km away.
const rows = Array.from({ length: 16 }, (_, i) => i - 8);
export function setRow(slot: number, row: number) { rows[slot] = row; maskChanges[slot] = ++maskVersion; }
function available(z: number) {
  const row = Math.floor(z / 800);
  return !page || rows[(row + 8) & 15] === row;
}
// Workers plant in the source survey. Only the page cycles the rows.
const localZ = (z: number) => page ? z - Math.floor((z + HALF) / (HALF * 2)) * (HALF * 2) : z;
/** One channel of the cover map at (x, z), between its points. */
export function coverAt(x: number, z: number, ch: 0 | 3): number {
  if(active){
    const a=x+place.at[0]-HILLS.shakhtau.at[0],b=z+place.at[1]-HILLS.shakhtau.at[1];
    if(ch===3 && local(paint,a,b,4)>.05)return (local(paint,a,b,1)*255*strength+measuredCover(x,z,ch)*(1-strength))*waterShare;
    if(ch===0){
      const trees=woodland(paint,x+place.at[0],z+place.at[1])*strength*15;
      if(local(paint,a,b,0)>.4)return 0;
      if(local(paint,a,b,4)>.45)return local(paint,a,b,3)*15;
      return Math.max(trees,measuredCover(x,z,ch));
    }
  }
  return measuredCover(x,z,ch);
}
function measuredCover(x:number,z:number,ch:0|3){
  if (!available(z)) return 0;
  const m = COVER.n - 1, u = Math.min(m - 1e-6, Math.max(0, x / COVER.step + m / 2)), v = Math.min(m - 1e-6, Math.max(0, localZ(z) / COVER.step + m / 2));
  const i = Math.floor(u), j = Math.floor(v), f = u - i, t = v - j, o = (j * COVER.n + i) * 4 + ch, d = COVER.d, s = COVER.n * 4;
  return (d[o] * (1 - f) + d[o + 4] * f) * (1 - t) + (d[o + s] * (1 - f) + d[o + s + 4] * f) * t;
}
export const kindAt = (x: number, z: number): number => {
  if(active){
    const a=x+place.at[0]-HILLS.shakhtau.at[0],b=z+place.at[1]-HILLS.shakhtau.at[1];
    const restored=local(paint,a,b,4)>.45;
    if(restored && coverAt(x,z,3)>127)return 4;
    if(local(paint,a,b,0)>.45 || local(paint,a,b,2)>.48)return 2;
    if(screeAt(a,b)>.43)return 1;
    if(restored)return 0;
  }
  if (!available(z)) return 0;
  const m = COVER.n - 1, i = Math.min(m, Math.max(0, Math.round(x / COVER.step + m / 2))), j = Math.min(m, Math.max(0, Math.round(localZ(z) / COVER.step + m / 2)));
  return COVER.d[(j * COVER.n + i) * 4 + 1];
};
/** Metres past the nearest road's edge, below 0 on it (27.8 = that or more). */
export function roadDistance(x: number, z: number): number {
  if(strength>.5){
    const u=x+place.at[0],v=z+place.at[1];
    const a=u-HILLS.shakhtau.at[0],b=v-HILLS.shakhtau.at[1];
    if(!corridor(u,v) || local(paint,a,b,0)>.5 || local(paint,a,b,4)>.5)return 27.8;
  }
  // Keep stones off narrow bends even where the raster misses a path.
  const precise = roadLine?.(x, z);
  if (precise !== undefined && precise < 4) return precise;
  if (!available(z)) return 27.8;
  const m = ROAD.n, u = ((x + HALF) / (HALF * 2)) * m - 0.5, v = ((localZ(z) + HALF) / (HALF * 2)) * m - 0.5;
  if (u < 0 || u >= m - 1 || (!page && (v < 0 || v >= m - 1))) return 27.8;
  const i = Math.floor(u), j = Math.floor(v), f = u - i, t = v - j, o = (j & (m - 1)) * m + i, next = ((j + 1) & (m - 1)) * m + i, d = ROAD.d;
  if (roadRuns) {
    const runs = roadRuns;
    const at = (k: number) => d[runs[k >>> 6] + (k & 63)];
    return ((at(o) * (1 - f) + at(o+1) * f) * (1 - t) + (at(next) * (1 - f) + at(next+1) * f) * t - 32) / 8;
  }
  return ((d[o] * (1 - f) + d[o + 1] * f) * (1 - t) + (d[next] * (1 - f) + d[next + 1] * f) * t - 32) / 8;
}
/** Where a visitor starts: a meadow west of the hill, the evening sun at their back. */
export let SPAWN = place.spawn;
