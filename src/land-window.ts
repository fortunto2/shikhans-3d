import * as THREE from 'three/webgpu';
import { touch } from './crew.ts';
import { uniform } from 'three/tsl';
import { gpuBackend, gpuTexture } from './three-gaps.ts';
import { HILL_KEY, hill } from './hill.ts';
import { centre, closest, folder, NORTH, SOUTH } from './survey.ts';
import { COVER, ROAD, setRow } from './valley.ts';
import { haste, waits } from './jump.ts';
import type { Band, BandJob } from './band-worker.ts';

// 16 rows of 800 m span exactly the old map. Sampling is periodic, while
// the bounds clip to the contiguous rows actually resident round the eye.
export const extent = uniform(new THREE.Vector2(-6400, 6400));
export let advanceLand: (z: number) => void = () => {};
const slot = (row: number) => ((row + 8) % 16 + 16) % 16;

export function followBands(renderer: THREE.WebGPURenderer, near: THREE.DataTexture, what: THREE.Texture, canopy: THREE.Texture) {
  const params = new URLSearchParams(location.search);
  const trees = Number(params.get('trees') ?? (touch ? 600000 : 1600000));
  const factor = trees / 1600000 * Number(params.get('crown') ?? 100) / 100;
  const rows = Array.from({ length: 16 }, (_, i) => i - 8);
  const { queue } = gpuBackend(renderer).device;
  let worker: Worker | undefined, busy = false, retry = 0, upload: Generator | undefined;
  let last = Infinity;
  function* send(band: Band) {
    const i = slot(band.row);
    setRow(i, rows[i] = Infinity);
    const put = function* (t: THREE.Texture, a: Band['colour'], width: number, height: number) {
      const texture = gpuTexture(renderer, t);
      const batch = Math.max(1, Math.floor(131072 / width));
      for (let y = 0; y < height; y += batch) {
        queue.writeTexture({ texture, origin: [0, i * height + y, 0] }, a.buffer,
          { offset: y * width * 4, bytesPerRow: width * 4 }, [width, Math.min(height - y, batch)]);
        if (width * height >= 131072) yield;
      }
      if (!i && t === what) queue.writeTexture({ texture, origin: [0, 1280, 0] }, a.buffer, {}, [width, 1]);
      // Coarse levels span several slots. Filter the complete, updated image.
      if (t.generateMipmaps) (renderer.backend as unknown as { generateMipmaps(t: THREE.Texture): void }).generateMipmaps(t);
    };
    yield* put(near, band.colour, near.image.width, near.image.width / 16);
    yield* put(what, band.mask, 1282, 80);
    yield* put(canopy, band.canopy, 1024, 64);
    ROAD.d.set(band.road, i * 256 * 4096);
    COVER.d.set(band.cover, i * 80 * 1281 * 4);
    if (!i) COVER.d.set(band.cover.subarray(0, 1281 * 4), 1280 * 1281 * 4);
    setRow(i, rows[i] = band.row);
  }
  function request(row: number) {
    if (!worker) {
      worker = new Worker(new URL('./band-worker.ts', import.meta.url), { type: 'module' });
      const fail = (message: string) => {
        console.warn('Land band', message);
        worker?.terminate();
        worker = undefined;
        busy = false;
        retry = performance.now() + 5000;
      };
      worker.onerror = e => fail(e.message);
      worker.onmessage = ({ data }: MessageEvent<Band | { error: string }>) => {
        if ('error' in data) return fail(data.error);
        busy = false;
        upload = send(data);
      };
    }
    const key = row >= -8 && row < 8 ? HILL_KEY : closest((row + .5) * 800);
    // Fitted against 49 central tiles per hill at 1.6M trees. Yuraktau
    // plants the same count in a smaller wooded area.
    const density = (key === 'yuraktau' ? 10 : 5.5) * factor;
    worker.postMessage({ ...centre(key), density, row, width: near.image.width, url: new URL(folder(key), document.baseURI).href } satisfies BandJob);
    last = Infinity;
    busy = true;
  }
  waits.push({ name: 'land', ready: (_, z) => [-1, 0, 1].every(d => { const row = Math.floor(z / 800) + d; return rows[slot(row)] === row; }) });
  advanceLand = z => {
    const eye = Math.floor(z / 800);
    if (upload) {
      for (let n = haste.on ? 24 : 1; n && upload; n--) if (upload.next().done) upload = undefined;
    } else if (busy || last === eye || performance.now() < retry) return;
    let lo = eye, hi = eye;
    while (rows[slot(lo - 1)] === lo - 1) lo--;
    while (rows[slot(hi)] === hi) hi++;
    extent.value.set(lo * 800, hi * 800);
    if (upload) return;
    for (let distance = 0; distance <= 6; distance++) {
      for (const row of [eye - distance, eye + distance]) {
        const abs = (row + .5) * 800 + hill.at[1];
        if (abs < NORTH - 400 || abs > SOUTH + 400 || rows[slot(row)] === row) continue;
        request(row);
        return;
      }
    }
    last = eye;
  };
}
