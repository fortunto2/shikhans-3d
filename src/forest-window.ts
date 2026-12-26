import { countryTiles, countryStand } from './country-stands.ts';
import type * as THREE from 'three/webgpu';
import type { NaniteForest } from './forest/forest.ts';
import type { PlantWindow } from './placement.ts';
import type { PlantReply, StartStream } from './plant-worker.ts';
import { forestTiles, TILE, tileGrid, type TilePlants } from './planting.ts';
import { HILL_KEY, type HillKey } from './hill.ts';
import { bounds, centre, folder, keys } from './survey.ts';
import { haste, waits } from './jump.ts';
import { gpuBackend } from './three-gaps.ts';

interface Tile {
  key: HillKey; id: number; x: number; z: number; d: number;
  country?: boolean; resident: boolean; slots: number[];
}

function catalogue(radius: number) {
  const { origin, n } = tileGrid(radius), ids = forestTiles(radius);
  // Beyond the original disc the Belaya winds through dense woods.
  // These extra tiles draw from the same recycling pool as the interior.
  for (let id = 0; id < n * n; id++) {
    const x = origin + (id % n + .5) * TILE, z = origin + (Math.floor(id / n) + .5) * TILE;
    if (Math.hypot(Math.abs(x) + TILE / 2, Math.abs(z) + TILE / 2) > radius) ids.push(n * n + id);
  }
  const tiles: Tile[] = [];
  const initial = new Map<number, Tile>();
  for (const key of keys) {
    const { x, z } = centre(key), { min, max } = bounds(key);
    for (const id of ids) {
      const row = origin + (Math.floor(id / n) % n) * TILE;
      if (row >= max || row + TILE <= min) continue;
      const tile: Tile = { key, id, x: x + origin + (id % n + .5) * TILE, z: z + row + TILE / 2,
        d: Infinity, resident: key === HILL_KEY && id < n * n, slots: [] };
      if (tile.resident) initial.set(id, tile);
      tiles.push(tile);
    }
  }
  countryTiles((id, x, z) => tiles.push({ key: HILL_KEY, id, x, z, d: Infinity,
    country: true, resident: false, slots: [] }));
  return { tiles, initial };
}

// The CPU arrays are also read by the litter and diagnostic paths. Write the
// same records there and to the interleaved storage buffer, before culling.
function write(forest: NaniteForest, renderer: THREE.WebGPURenderer, slot: number, data: Float32Array, first: number, count: number) {
  const { instA, instB, chunks, typeValues } = forest;
  const start = chunks.start[slot];
  const backend = renderer.backend as unknown as { get(a: unknown): { buffer: GPUBuffer } };
  const target = backend.get(forest.inst.value).buffer;
  gpuBackend(renderer).device.queue.writeBuffer(target, start * 32, data.buffer as ArrayBuffer, data.byteOffset + first * 32, count * 32);
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let j = 0; j < count; j++) {
    const i = (first + j) * 8, o = (start + j) * 4;
    for (let k = 0; k < 4; k++) {
      instA[o + k] = data[i + k];
      instB[o + k] = data[i + 4 + k];
    }
    const info = typeValues[data[i + 6]], scale = data[i + 3], r = info.z * scale;
    const x = data[i], y = data[i + 1] + info.w * .5 * scale, z = data[i + 2];
    x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); z0 = Math.min(z0, z - r);
    x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); z1 = Math.max(z1, z + r);
  }
  chunks.box.set([x0, y0, z0, x1, y1, z1], slot * 6);
  chunks.size[slot] = count;
}

export function followForest(renderer: THREE.WebGPURenderer, forest: NaniteForest, { request, runs }: PlantWindow, changed: (x: number, z: number) => void) {
  const { chunks } = forest, groups = chunks.partition(runs);
  if (!groups) {
    console.warn('Forest streaming disabled: chunk partition exceeded capacity');
    waits.push({ name: 'forest capacity', ready: () => false });
    return;
  }
  const capacity = chunks.size.slice(), free: number[] = [];
  const { tiles, initial } = catalogue(request.cfg.radius);
  groups.forEach((slots, i) => initial.get(runs[i].tile)!.slots.push(...slots));
  const reach = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).get('touch') === '1' ? 2100 : 3050;
  let x = Infinity, z = Infinity, wanted: Tile[] = [], victims: Tile[] = [];
  let worker: Worker | undefined, region: HillKey | undefined, busy = false;
  let loading: Tile | undefined, ready: TilePlants | undefined, first = 0;
  let stand: ReturnType<typeof countryStand> | undefined;
  let retry = 0;
  function fail(reason: string) {
    console.warn('Forest window', reason);
    worker?.terminate();
    if (loading) release(loading);
    worker = region = loading = ready = undefined;
    stand = undefined;
    busy = false;
    x = Infinity;
    retry = performance.now() + 5000;
  }
  function open(key: HillKey) {
    worker?.terminate();
    region = key;
    busy = true;
    worker = new Worker(new URL('./plant-worker.ts', import.meta.url), { type: 'module' });
    worker.onerror = e => fail(e.message);
    worker.onmessage = ({ data }: MessageEvent<PlantReply>) => {
      if ('error' in data) return fail(data.error);
      if ('tile' in data) { ready = data; first = 0; }
      busy = false;
    };
    worker.postMessage({ ...request, key, ...centre(key), url: new URL(folder(key), document.baseURI).href,
      root: new URL('./valley/', document.baseURI).href } satisfies StartStream);
  }
  function release(tile: Tile) {
    for (const slot of tile.slots) {
      chunks.size[slot] = 0;
      free.push(slot);
    }
    tile.slots.length = 0;
    tile.resident = false;
  }
  // Queue membership changes while a request is in flight. A failed allocation
  // stays unsatisfied until the next capacity change (a new set of victims).
  waits.push({ name: 'forest', ready: (ex, ez) => Math.abs(x - ex) + Math.abs(z - ez) < 200 &&
      tiles.every(t => t.resident || (t.x - ex) ** 2 + (t.z - ez) ** 2 > 1000 ** 2) });
  const priority = (t: Tile) => Math.floor(Math.sqrt(t.d) / 1200) * 10000 + (t.key === region ? 0 : 5000) + Math.sqrt(t.d);
  let starved = false;
  forest.streamInstances = eye => {
    const moved = Math.abs(x - eye.x) + Math.abs(z - eye.z);
    // After exhausting the pool, even a short step can make a victim eligible.
    if (moved > 128 || (starved && moved > 0 && tiles.some(t => t.resident && t.slots.length &&
      (eye.x - t.x) ** 2 + (eye.z - t.z) ** 2 > (reach + 300) ** 2))) {
      starved = false;
      x = eye.x; z = eye.z;
      wanted = []; victims = [];
      for (const tile of tiles) {
        tile.d = (x - tile.x) ** 2 + (z - tile.z) ** 2;
        if (tile.d < reach ** 2 && !tile.resident && tile !== loading) wanted.push(tile);
        if (tile.d > (reach + 300) ** 2 && tile.resident && tile.slots.length) victims.push(tile);
      }
      // The worker holds one survey. Finish the current batch instead of
      // reloading both sets for every pair of neighbouring boundary tiles.
      wanted.sort((a, b) => priority(b) - priority(a));
      victims.sort((a,b) => a.d - b.d);
    }
    if (busy || performance.now() < retry) return;
    if (stand) {
      const row = stand.next();
      if (!row.done) return;
      stand = undefined;
      ready = row.value;
      first = 0;
    }
    if (ready && loading) {
      if (loading.d > (reach + 300) ** 2) release(loading);
      else {
        const trees = ready.trees.length / 8, total = trees + ready.bushes.length / 8;
        const until = performance.now() + (haste.on ? 12 : .8);
        while (first < total) {
          if (!free.length && victims.length) release(victims.pop()!);
          if (!free.length) break;
          const slot = free.pop()!, count = Math.min(capacity[slot], (first < trees ? trees : total) - first);
          write(forest, renderer, slot, first < trees ? ready.trees : ready.bushes, first < trees ? first : first - trees, count);
          loading.slots.push(slot);
          first += count;
          if (performance.now() > until) return;
        }
        loading.resident = first === total;
        if (loading.resident) { if (!loading.country || total) changed(loading.x, loading.z); }
        else { release(loading); starved = true; }
      }
      loading = ready = undefined;
    }
    while (wanted.length && wanted.at(-1)!.resident) wanted.pop();
    const next = wanted.at(-1);
    if (!next) return;
    if (next.country) {
      loading = wanted.pop();
      stand = countryStand(request.cfg, next.id, next.x, next.z);
      return;
    }
    if (region !== next.key) {
      open(next.key);
      wanted.sort((a, b) => priority(b) - priority(a)); // regroup without retrying exhausted tiles
      return;
    }
    loading = wanted.pop();
    busy = true;
    worker!.postMessage(next.id);
  };
}
