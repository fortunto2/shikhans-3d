import { release } from './free-memory.ts';
// Where the trees stand: a jittered scatter over the hills with clearings and a ragged edge, and the canopy cover
// map the far-field ground shading uses.
import { hands, touch } from './crew.ts';
import { SALT } from './seed.ts';
import * as THREE from 'three/webgpu';
import { mulberry32 } from './noise.ts';
import { VARIANTS, isBush, isModel } from './trees.ts';
import type { CoverJob } from './cover.ts';
import { HILL_KEY } from './hill.ts';
import { bounds } from './survey.ts';
import { tileGrid, TILE, forestTiles, type PlantConfig, type TilePlants } from './planting.ts';
import type { FarReply, PackedTile, PlantReply, PlantRequest } from './plant-worker.ts';
import type { FarSquare } from './far-wood.ts';
import { plantingSurvey } from './valley.ts';
import { workerError } from './worker-error.ts';

const params = new URLSearchParams(location.search);

/** Scatters trees over the hills: jittered grid, noisy clearings, pines higher up. */
export const TREE_SPACING = 9;
export const MAX_ALTITUDE = 9000;
// webgpu-frame allows travel to twice this radius. Keep the initial planting
// and its density map independent of that boundary.
const INITIAL_RADIUS = 6380;
export const forestRadius = (_count: number): number => 13600;

/**
 * Canopy cover (0..1, red) of the ground on a grid over the forest, for the far-field ground darkening; and the fallen
 * leaves under it (src/ground/floor.ts): green their amount (0..1: the trees' fallOf, weighted by crown), blue their
 * autumn level / 2 (src/autumn.ts); conifers drop a thick mat of needles (level 0). Empty until `forestDensity` fills
 * it: the ground's shader compiles against it from the start (src/warmup.ts).
 */
export interface CoverMap {
  texture: THREE.DataTexture;
  extent: number; // m from the middle to the edge
}

const COVER_RES = 1024;

/** The cover map's texture over a forest of `radius`, empty (see CoverMap). */
export function createCoverMap(radius: number): CoverMap {
  const tex = new THREE.DataTexture(new Uint8Array(COVER_RES * COVER_RES * 4), COVER_RES, COVER_RES);
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return { texture: tex, extent: 6400 };
}

/** Fills the cover map from the trees (cover.ts, in a worker); resolves when it's filled. */
export function forestDensity({ a, b, trees, packed }: TreeInstances, map: CoverMap): Promise<void> {
  const n = trees * 4;
  const job: CoverJob = {
    packed: packed?.slice(0, n), a: a.slice(0, n), b: b.slice(0, n),
    kinds: VARIANTS.map((v) => (isModel(v) || isBush(v) ? 0 : v.leaf === 'pine' ? 2 : 1)),
    N: COVER_RES, extent: map.extent, crown: Number(params.get('crown') ?? 100), // (~60 m² of shade per tree)
  };
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./cover-worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<Uint8Array>) => {
      w.terminate();
      // Blur can spill the last trees into the border. Clamp-to-edge would
      // then extend a narrow shadow all the way to the eastern horizon.
      const pixels = e.data;
      for (let y = 0; y < COVER_RES; y++) {
        const first = y * COVER_RES * 4, last = first + COVER_RES * 4;
        pixels.fill(0, first, first + 4);
        pixels.fill(0, last - 4, last);
      }
      (map.texture.image.data as Uint8Array).set(pixels);
      map.texture.needsUpdate = true;
      resolve();
    };
    w.onerror = (e) => reject(workerError('cover-worker', e));
    w.postMessage(job, job.packed ? [job.packed.buffer] : [job.a.buffer, job.b.buffer]);
  });
}

/** Per tree: `a` = (x, y, z, scale), `b` = (cos, sin of the rotation, type, wind phase + autumn: src/autumn.ts); `radius` of the forest. */
export interface PlantWindow {
  request: PlantRequest;
  runs: { start: number; end: number; tile: number; far?: FarSquare }[];
}
export interface TreeInstances {
  window?: PlantWindow;
  packed?: Uint32Array; // when present a and b are empty
  a: Float32Array;
  b: Float32Array;
  radius: number;
  trees: number; // the first `trees` instances are trees, then the bushes
  statues: number;
  wide?: number; // from this instance on: the woods too far to be planted, a kilometre a run
}

/** Undergrowth per tree (`?bushes=`; 0.5 on touch screens): instances of the bush variants in the same buffers. */
const BUSHES_PER_TREE = Number(params.get('bushes') ?? (touch ? 0.5 : 1.5));

/**
 * Plants about `count` trees and BUSHES_PER_TREE as many bushes (src/planting.ts, by tiles in workers: start it early).
 */
export async function plantForest(count: number): Promise<TreeInstances> {
  const radius = INITIAL_RADIUS;
  const of = (f: (i: number) => boolean) => VARIANTS.map((_, i) => (f(i) ? i : -1)).filter((i) => i >= 0);
  const pine = (i: number) => VARIANTS[i].preset.startsWith('Pine');
  const cfg: PlantConfig = {
    clearLane: globalThis.document?.documentElement?.dataset?.chapter === 'hold', // Keep the opening ride clear of trees.
    radius, salt: SALT, heights: VARIANTS.map((v) => v.height), names: Object.fromEntries(VARIANTS.map((v, i) => [v.preset, i])),
    pine: of((i) => pine(i) && !isBush(VARIANTS[i])),
    leaf: of((i) => !pine(i) && !isBush(VARIANTS[i]) && !isModel(VARIANTS[i])),
    bushEvergreen: of((i) => isBush(VARIANTS[i]) && VARIANTS[i].leaf === 'pine'),
    bushLeafy: of((i) => isBush(VARIANTS[i]) && VARIANTS[i].leaf !== 'pine'),
    treeDensity: 0, bushDensity: 0,
  };
  // (the densities for these are worked out in the workers: src/plant-worker.ts)
  const want = { trees: count, bushes: Math.round(count * BUSHES_PER_TREE) };

  // the tiles dealt out in turn (the middle first), so each worker gets a share of the dense ones
  // Skip whole rows owned by a neighbour before starting the workers.
  // Boundary tiles still run their full seed sequence before clipping.
  const { n, origin } = tileGrid(radius), { min, max } = bounds(HILL_KEY);
  const tiles = forestTiles(radius).filter(id => {
    const z = origin + Math.floor(id / n) * TILE;
    return z < max && z + TILE > min;
  });
  // Raw-array diagnostic probes request keepmem. Keep the general layout
  // there and for models, whose payload is paint rather than wind phase.
  const compact = touch && params.get('pack') !== '0' && params.get('keepmem') !== '1' && !VARIANTS.some(isModel);
  const nWorkers = Math.min(hands(7), touch ? 2 : 7);
  const sendSurvey = plantingSurvey(compact, nWorkers);
  const stride = compact ? 4 : 8;
  const planted = new Map<number, TilePlants | PackedTile>();
  let wood: FarReply | undefined;
  await Promise.all(Array.from({ length: nWorkers }, (_, w) => new Promise<void>((resolve, reject) => {
    const worker = new Worker(new URL('./plant-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<PlantReply<TilePlants | PackedTile>>) => {
      if ('tile' in e.data) planted.set(e.data.tile, e.data);
      else if ('far' in e.data) wood = e.data;
      else {
        worker.terminate();
        if ('error' in e.data) reject(new Error(e.data.error));
        else resolve();
      }
    };
    worker.onerror = (e) => reject(workerError(`plant-worker ${w + 1}/${nWorkers}`, e));
    sendSurvey(worker).catch(reject);
    const far = !w && params.get('farwood') !== '0' ? { url: new URL('./valley/farwood.bin', document.baseURI).href, every: touch ? 2 : 1 } : undefined;
    worker.postMessage({ compact, cfg, want, far, tiles: tiles.filter((_, k) => k % nWorkers === w) } satisfies PlantRequest);
  })));

  // in tile order, whichever worker finished first: the same forest every time
  const order = [...planted.keys()].sort((p, q) => p - q).map((t) => planted.get(t)!);
  const countPlants = (kind: 'trees' | 'bushes') => order.reduce((n, p) => n + p[kind].length / stride, 0);
  const nTrees = countPlants('trees'), nBushes = countPlants('bushes');
  const near = nTrees + nBushes, total = near + (wood ? wood.far.length / stride : 0);
  const packed = compact ? new Uint32Array(total * 4) : undefined;
  const a = new Float32Array(compact ? 0 : total * 4), b = new Float32Array(a.length);
  const runs: PlantWindow['runs'] = [];
  let k = 0;
  const put = (src: Float32Array | Uint32Array): void => {
    if (packed) {
      packed.set(src, 4 * k);
      k += src.length / stride;
      return release(src);
    }
    // (plain copies: a subarray per instance was 5M short-lived objects, ~0.2 s of the main thread)
    for (let i = 0; i < src.length; i += 8, k++) {
      const o = k * 4;
      a[o] = src[i]; a[o + 1] = src[i + 1]; a[o + 2] = src[i + 2]; a[o + 3] = src[i + 3];
      b[o] = src[i + 4]; b[o + 1] = src[i + 5]; b[o + 2] = src[i + 6]; b[o + 3] = src[i + 7];
    }
  };
  for (const kind of ['trees', 'bushes'] as const)
    for (const p of order) {
      const src = p[kind];
      if (src.length) runs.push({ start: k, end: k + src.length / stride, tile: p.tile });
      put(src);
    }
  if (wood) {
    for (const far of wood.squares) runs.push({ start: near + far.start, end: near + far.end, tile: -1, far });
    put(wood.far);
  }
  const window = { request: { cfg, want, tiles: [] }, runs };
  return { a, b, packed, window, radius, trees: nTrees, statues: 0, wide: near };
}
