// Where the trees stand: a jittered scatter over the hills with clearings and a ragged edge, and the canopy cover
// map the far-field ground shading uses.
import { hands } from './crew.ts';
import { SALT } from './seed.ts';
import * as THREE from 'three/webgpu';
import { mulberry32 } from './noise.ts';
import { VARIANTS, isBush, isModel } from './trees.ts';
import { AUTUMN } from './autumn.ts';
import type { CoverJob } from './cover.ts';
import { HILL_KEY } from './hill.ts';
import { bounds } from './survey.ts';
import { tileGrid, TILE, forestTiles, type PlantConfig, type TilePlants } from './planting.ts';
import type { SceneName } from './scene.ts';
import type { PlantReply, PlantRequest } from './plant-worker.ts';
import { handValley } from './valley.ts';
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
export function forestDensity({ a, b, trees, modelImpostors }: TreeInstances, map: CoverMap): Promise<void> {
  // the trees come first (copies: the forest keeps its own); the Lucy scene's statues shade the ground too (the
  // forest's dozen don't: the image as it was)
  const n = modelImpostors ? a.length : trees * 4;
  const job: CoverJob = {
    a: a.slice(0, n), b: b.slice(0, n),
    kinds: VARIANTS.map((v) => (isModel(v) ? (modelImpostors ? 3 : 0) : isBush(v) ? 0 : v.leaf === 'pine' ? 2 : 1)),
    N: COVER_RES, extent: map.extent, crown: Number(params.get('crown') ?? 100), // (~60 m² of shade per tree)
    statue: Number(params.get('statueshade') ?? 3.5), // (fitted: topdown700 and slope match the real map within 0.1/255, farall=1)
  };
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./cover-worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<Uint8Array>) => {
      w.terminate();
      (map.texture.image.data as Uint8Array).set(e.data);
      map.texture.needsUpdate = true;
      resolve();
    };
    w.onerror = (e) => reject(workerError('cover-worker', e));
    w.postMessage(job, [job.a.buffer, job.b.buffer]);
  });
}

/** Per tree: `a` = (x, y, z, scale), `b` = (cos, sin of the rotation, type, wind phase + autumn: src/autumn.ts); `radius` of the forest. */
export interface PlantWindow {
  request: PlantRequest;
  runs: { start: number; end: number; tile: number }[];
}
export interface TreeInstances {
  window?: PlantWindow;
  a: Float32Array;
  b: Float32Array;
  radius: number;
  trees: number; // the first `trees` instances are trees, then the bushes, then `statues` models
  statues: number;
  /** The models may be impostors too (the Lucy scene's: a million of them; the forest's dozen never are). */
  modelImpostors: boolean;
}

/** Undergrowth per tree (`?bushes=`; 0.5 on touch screens): instances of the bush variants in the same buffers. */
const BUSHES_PER_TREE = Number(params.get('bushes') ?? (matchMedia('(pointer: coarse)').matches ? 0.5 : 1.5));

/** The Lucy scene's statues (`?lucys=`): 250k of her 4M-triangle copy (lucy4m.nm), 1T triangles at full detail. */
const LUCYS = Number(params.get('lucys') ?? 250000);

/**
 * Plants about `count` trees and BUSHES_PER_TREE as many bushes (src/planting.ts, by tiles in workers: start it early,
 * it runs while the trees grow), then the statues; trees first in the buffers, then bushes, then statues. The Lucy
 * scene (src/scene.ts) plants LUCYS statues over the same land instead, and no trees or bushes.
 */
export async function plantForest(count: number, scene: SceneName = 'forest'): Promise<TreeInstances> {
  const lucy = scene === 'lucy';
  // (the Lucy scene's statues as close as the forest's trees, on a disc of their own: 2.9 km for 250k; over the
  // forest's 5.8 km they stood ~20 m apart, the user: "can we have them denser?")
  const radius = INITIAL_RADIUS;
  const of = (f: (i: number) => boolean) => VARIANTS.map((_, i) => (f(i) ? i : -1)).filter((i) => i >= 0);
  const pine = (i: number) => VARIANTS[i].preset.startsWith('Pine');
  const cfg: PlantConfig = {
    radius, salt: SALT, autumn: AUTUMN, heights: VARIANTS.map((v) => v.height), names: Object.fromEntries(VARIANTS.map((v, i) => [v.preset, i])),
    pine: of((i) => pine(i) && !isBush(VARIANTS[i])),
    leaf: of((i) => !pine(i) && !isBush(VARIANTS[i]) && !isModel(VARIANTS[i])),
    bushEvergreen: of((i) => isBush(VARIANTS[i]) && VARIANTS[i].leaf === 'pine'),
    bushLeafy: of((i) => isBush(VARIANTS[i]) && VARIANTS[i].leaf !== 'pine'),
    treeDensity: 0, bushDensity: 0,
    statue: of((i) => isModel(VARIANTS[i])), statueStep: 0,
  };
  // (the densities for these are worked out in the workers: src/plant-worker.ts)
  const want = lucy ? { trees: 0, bushes: 0, statues: LUCYS } : { trees: count, bushes: Math.round(count * BUSHES_PER_TREE), statues: 0 };

  // the tiles dealt out in turn (the middle first), so each worker gets a share of the dense ones
  // Skip whole rows owned by a neighbour before starting the workers.
  // Boundary tiles still run their full seed sequence before clipping.
  const { n, origin } = tileGrid(radius), { min, max } = bounds(HILL_KEY);
  const tiles = forestTiles(radius).filter(id => {
    const z = origin + Math.floor(id / n) * TILE;
    return lucy || (z < max && z + TILE > min);
  });
  // A strip worker carries the whole shared height grid and sparse bank atlas.
  const small = matchMedia('(pointer: coarse)').matches || params.get('touch') === '1';
  const nWorkers = Math.min(hands(7), small ? 2 : 7);
  const planted = new Map<number, TilePlants>();
  await Promise.all(Array.from({ length: nWorkers }, (_, w) => new Promise<void>((resolve, reject) => {
    const worker = new Worker(new URL('./plant-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<PlantReply>) => {
      if ('tile' in e.data) planted.set(e.data.tile, e.data);
      else {
        worker.terminate();
        if ('error' in e.data) reject(new Error(e.data.error));
        else resolve();
      }
    };
    worker.onerror = (e) => reject(workerError(`plant-worker ${w + 1}/${nWorkers}`, e));
    handValley(worker).catch(reject);
    worker.postMessage({ cfg, want, tiles: tiles.filter((_, k) => k % nWorkers === w) } satisfies PlantRequest);
  })));

  // in tile order, whichever worker finished first: the same forest every time
  const order = [...planted.keys()].sort((p, q) => p - q).map((t) => planted.get(t)!);
  const statueA: number[] = [], statueB: number[] = [];
  const statues = 0;
  const count8 = (kind: 'trees' | 'bushes' | 'statues') => order.reduce((n, p) => n + p[kind].length / 8, 0);
  const nTrees = count8('trees'), nBushes = count8('bushes'), nGrid = count8('statues');
  const total = nTrees + nBushes + nGrid + statues;
  const a = new Float32Array(total * 4), b = new Float32Array(total * 4);
  const runs: PlantWindow['runs'] = [];
  let k = 0;
  for (const kind of ['trees', 'bushes', 'statues'] as const)
    for (const p of order) {
      const src = p[kind];
      if (!lucy && src.length) runs.push({ start: k, end: k + src.length / 8, tile: p.tile });
      // (plain copies: a subarray per instance was 5M short-lived objects, ~0.2 s of the main thread)
      for (let i = 0; i < src.length; i += 8, k++) {
        const o = k * 4;
        a[o] = src[i]; a[o + 1] = src[i + 1]; a[o + 2] = src[i + 2]; a[o + 3] = src[i + 3];
        b[o] = src[i + 4]; b[o + 1] = src[i + 5]; b[o + 2] = src[i + 6]; b[o + 3] = src[i + 7];
      }
    }
  a.set(statueA, k * 4);
  b.set(statueB, k * 4);
  const window = lucy ? undefined : { request: { cfg, want, tiles: [] }, runs };
  return { a, b, window, radius, trees: nTrees, statues: nGrid + statues, modelImpostors: lucy };
}
