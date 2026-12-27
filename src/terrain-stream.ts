import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { gpuBackend, gpuTexture } from './three-gaps.ts';
import { HILLS, HILL_KEY, type HillKey } from './hill.ts';
import { centre, keys, folder } from './survey.ts';
import { fadeFine, installFine, WIDE, FAR } from './valley.ts';
import { installHorizons } from './sky/horizon.ts';
import { haste, waits } from './jump.ts';
import type { FineResult } from './terrain-worker.ts';

export const fine = uniform(new THREE.Vector4(0, 0, HILLS[HILL_KEY].half, HILLS[HILL_KEY].kindStep));
export const weight = uniform(1);
let pump: ((z: number) => void) | undefined;
export function streamAt(z: number) { pump?.(z); }

// The renderer frees the original CPU copies after upload. Send small row
// ranges straight to the existing allocations, including the normal mip chain.
export function followFine(renderer: THREE.WebGPURenderer, n: number, heights: THREE.Texture, normals: THREE.Texture, kinds: THREE.Texture, kindSize: number) {
  let active = HILL_KEY, selected = HILL_KEY, pending: HillKey | undefined, result: FineResult | undefined;
  let uploading: Generator | undefined, retry = 0;
  const { queue } = gpuBackend(renderer).device;
  function* upload(data: FineResult) {
    const write = function* (t: THREE.Texture, levels: Array<Float32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>>) {
      const texture = gpuTexture(renderer, t);
      for (const [mipLevel, array] of levels.entries()) {
        const width = Math.max(1, texture.width >> mipLevel);
        const rows = Math.max(1, Math.floor(131072 / width));
        for (let y = 0; y < width; y += rows) {
          queue.writeTexture({ texture, mipLevel, origin: [0, y, 0] }, array.buffer,
            { bytesPerRow: width * 4, offset: y * width * 4 }, [width, Math.min(rows, width - y)]);
          if (width > 256) yield;
        }
      }
    };
    yield* write(heights, [data.h]);
    yield* write(normals, data.normals);
    yield* write(kinds, data.kinds);
    const { x, z } = centre(data.key), h = HILLS[data.key];
    installHorizons(data.horizons, data.key === 'toratau');
    installFine(data.key, data.grid, data.detail);
    fine.value.set(x, z, h.half, h.kindStep);
    active = data.key;
    pending = undefined;
    result = undefined;
  }
  function request(key: HillKey) {
    pending = key;
    const worker = new Worker(new URL('./terrain-worker.ts', import.meta.url), { type: 'module' });
    const fail = (message: string) => {
      console.warn('Fine survey', key, message);
      worker.terminate();
      pending = undefined;
      retry = performance.now() + 5000;
    };
    worker.onerror = e => fail(e.message);
    worker.onmessage = ({ data }: MessageEvent<FineResult | { error: string }>) => {
      if ('error' in data) return fail(data.error);
      result = data;
      worker.terminate();
    };
    worker.postMessage({ key, n, size: kindSize, url: new URL(folder(key), document.baseURI).href,
      wide: WIDE.h.buffer, far: FAR.h.buffer });
  }
  waits.push({ name: 'fine survey', ready: () => active === selected && !uploading && !result && weight.value === 1 });
  pump = z => {
    if (uploading) {
      for (let n = haste.on ? 48 : 1; n && uploading; n--) if (uploading.next().done) uploading = undefined;
      return;
    }
    // Kushtau's fine grid extends 600 m farther than Shakhtau's.
    // Switch halfway between edges, leaving room to upload before arrival.
    const gap = (k: HillKey) => Math.abs(centre(k).z - z) - HILLS[k].half;
    const next = selected = keys.reduce((a, b) => gap(a) <= gap(b) ? a : b), step = haste.on ? 1 : .08;
    if (result && result.key !== next) { result = undefined; pending = undefined; }
    const distance = Math.abs(centre(next).z - z);
    if (!pending && next !== active && distance < 4600 && gap(next) + 120 < gap(active)
      && performance.now() >= retry) request(next);
    if (result) {
      weight.value = Math.max(0, weight.value - step);
      if (!weight.value) uploading = upload(result);
    } else weight.value = Math.min(1, weight.value + step);
    // Keep walk and ride collision on the visible surface through a jump.
    fadeFine(weight.value);
  };
}
