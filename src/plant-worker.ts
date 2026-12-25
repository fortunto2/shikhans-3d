// A startup batch or a persistent worker for the next part of the valley.
import { densityFor, plantTile, tryBush, tryStatue, tryTree, type PlantConfig, type TilePlants } from './planting.ts';
import { valleyReady, unpack, supplyValley } from './valley.ts';
import { HILLS, HILL_KEY, type HillKey } from './hill.ts';
import { grab } from './grab.ts';
import { bounds } from './survey.ts';

export interface PlantRequest {
  cfg: PlantConfig;
  tiles: number[];
  want: { trees: number; bushes: number; statues: number };
}
export interface StartStream extends PlantRequest {
  key: HillKey; url: string; x: number; z: number;
  root: string;
}
export type PlantReply = TilePlants | { done: true } | { error: string };

async function survey(job: StartStream) {
  const load = (name: string) => grab(job.url + name).then(r => r.arrayBuffer()).then(unpack);
  const shared = (name: string) => grab(job.root + name).then(r => r.arrayBuffer()).then(unpack);
  const [hill, cover, road, detail, wide, river, far] = await Promise.all([load('hill.bin'), load('cover.bin'), load('road.bin'),
    HILLS[job.key].carved ? load('detail.bin') : new ArrayBuffer(0), shared('strip.bin'), shared('banks.bin'), load('far.bin')]);
  supplyValley(job.key, [wide, hill, cover, road, far, detail, river]);
}

let config: PlantConfig, dx = 0, dz = 0;
// Clip after scattering. Skipping candidates in the overlap would shift
// every subsequent random draw, even in the middle of the original forest.
function owned(data: Float32Array) {
  const { min, max } = bounds(HILL_KEY);
  let end = 0;
  for (let i = 0; i < data.length; i += 8) {
    if (data[i + 2] < min || data[i + 2] >= max) continue;
    if (end !== i) data.copyWithin(end, i, i + 8);
    data[end] += dx;
    data[end + 2] += dz;
    end += 8;
  }
  return end === data.length ? data : data.slice(0, end);
}

const scope = self as unknown as { onmessage: (e: MessageEvent<PlantRequest | StartStream | number>) => Promise<void>; postMessage(msg: PlantReply, transfer?: Transferable[]): void };
scope.onmessage = async ({ data }) => {
  try {
    if (typeof data !== 'number') {
      if ('key' in data) {
        dx = data.x;
        dz = data.z;
        await survey(data);
      }
      await valleyReady;
      const { cfg, want } = data;
      if (want.statues) cfg.statueStep = 1 / Math.sqrt(densityFor(cfg, want.statues, tryStatue, 5));
      else {
        cfg.treeDensity = densityFor(cfg, want.trees, tryTree, 42);
        cfg.bushDensity = cfg.bushEvergreen.length + cfg.bushLeafy.length ? densityFor(cfg, want.bushes, tryBush, 7) : 0;
      }
      config = cfg;
    }
    for (const t of typeof data === 'number' ? [data] : data.tiles) {
      const r = plantTile(config, t);
      r.trees = owned(r.trees);
      r.bushes = owned(r.bushes);
      scope.postMessage(r, [r.trees.buffer, r.bushes.buffer, r.statues.buffer]);
    }
    if (typeof data !== 'number') scope.postMessage({ done: true });
  } catch (err) {
    scope.postMessage({ error: String(err instanceof Error ? (err.stack ?? err) : err) });
  }
};
