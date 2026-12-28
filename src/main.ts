import { audit } from './nanite-lib/startup-audit.ts';
import { falls, fellAt, tooHeavy } from './phone-guard.ts'; // (first: it may ask for a lighter start)
import { touch } from './crew.ts';
import './lean-three.ts';
import { T } from './text.ts';
import { opened, refused, watchStart } from './counter/start.ts';
import { offerMirror } from './slow/mirror.ts';
import * as THREE from 'three/webgpu';
import { createTerrain } from './terrain.ts';
import { loadFloorMaps } from './ground/floor.ts';
import { buildAllTrees } from './trees.ts';
import { LoadingScreen } from './loading.ts';
import { LEAF_KINDS } from './forge/leaves.ts';
import { SEED } from './seed.ts';
import { growLeaves, loadLayer, picturesDone } from './textures.ts';
import { quiet, valleyReady } from './valley.ts';
import { mark, markWhen } from './marks.ts';
import { forestRadius, plantForest } from './placement.ts';
import { startWebGPU } from './webgpu-start.ts';
import type { SceneName } from './scene.ts';
import type { DemoState } from './harness-api.ts';
import { BARK_LAYERS, BARK_SIZE } from './forest/bark-look.ts';
import type { LayerData } from './texture-pixels.ts';

declare global {
  interface Window {
    __demo: DemoState; // (what the harness drives, see harness-api.ts)
  }
}

audit?.modulesDone();
const params = new URLSearchParams(location.search);
const HARNESS = params.has('harness');
const TREE_COUNT = Number(params.get('trees') ?? (touch ? 600000 : 1600000));
if (HARNESS) document.body.classList.add('harness');
if (params.get('help') === '1') document.body.classList.add('show-help'); // (the key help under the harness)

// shadowShift: debug offset of the shadow-map centre (harness sweeps)
const demo: DemoState = (window.__demo = { ready: false, error: null, shadowShift: new THREE.Vector3() });
const ui = new LoadingScreen();
watchStart(() => demo.ready || document.body.classList.contains('is-ready'));
demo.loadLog = ui.entries; // (the harness's --load: the boot's timeline)

// ---------------------------------------------------------------- WebGPU first
// Ask for the adapter alongside the workers. Both legacy switches exercise
// the same failure panel as a browser without WebGPU.
const gpu = params.get('nogpu') === '1' || params.get('webgl') === '1' ? undefined : navigator.gpu;
const adapterReady = gpu?.requestAdapter({ powerPreference: 'high-performance' });
opened(adapterReady);
offerMirror(!!adapterReady && !tooHeavy);

const scene = Promise.resolve<SceneName>('forest');
demo.sceneName = 'forest';

// ---------------------------------------------------------------- setup
// Everything that needs no GPU starts in workers at once, before the GPU is even ready: the bark and leaf texture
// arrays' layers (src/texture-worker.ts), the forest floor's maps (src/ground/), the planting (src/planting.ts), the
// trees grown with their cluster DAGs (src/trees.ts) and the planting.
const leafTypes: string[] = LEAF_KINDS;
// terrain reaches past the ragged forest edge (trees go out to 1.35 x radius) and the fog (its grids: terrain-worker.ts)
const terrainSize = Math.max(9000, Math.ceil(forestRadius(TREE_COUNT) * 2.7 + 3000));
const t0 = performance.now();
let plantedMs = 0;
const NO_PIXELS: LayerData = { px: new Uint8ClampedArray(0), alphaScales: [], mask: null };
function beginLoading() {
  mark('script_at');
  markWhen('files_at', valleyReady);
  // (bark: the forge makes it on the card, src/forge/bark.ts; only the models' marble comes from here)
  const barkLayers = BARK_LAYERS.map((t) => (t === 'stone' ? loadLayer(t, BARK_SIZE) : Promise.resolve(NO_PIXELS)));
  const leaves = LEAF_KINDS.map((kind) => growLeaves(kind, 1024, SEED, quiet)), leafLayers = leaves.map((l) => l.layer);
  const planted = audit?.begin('jobs','plant forest');
  const planting = plantForest(TREE_COUNT).then((p) => ((plantedMs = performance.now() - t0), p));
  if (planted) planting.then(() => planted?.(), () => planted?.('failed'));
  const grown = audit?.begin('jobs','grow trees');
  const growing = buildAllTrees(ui, (leaf) => leaves[leafTypes.indexOf(leaf)].mask);
  if (grown) growing.then(() => grown?.(), () => grown?.('failed'));
  // (the floor may come after the first frame: on a phone it waits for the trees, so that their memory is not needed at once)
  const floorMaps = loadFloorMaps(touch ? growing.catch(() => null) : quiet);
  const terrainReady = createTerrain(terrainSize);
  // (a failure surfaces where it's awaited; meanwhile no unhandled-rejection noise)
  for (const p of [...barkLayers, ...leafLayers, floorMaps.ready, planting, growing, terrainReady]) p.catch(() => {});
  void Promise.allSettled([...barkLayers, ...leafLayers]).then(picturesDone);
  for (const [name, work] of [['leaves_at', Promise.all(leafLayers)], ['planted_at', planting], ['grown_at', growing], ['floor_at', floorMaps.ready], ['land_at', terrainReady]] as const) markWhen(name, work);
  return { barkLayers, leafLayers, floorMaps, planting, growing, terrainReady };
}

async function start(adapterReady: Promise<GPUAdapter | null>) {
  const launch = audit?.enter('launch workers');
  const loading = beginLoading();
  launch?.();
  const endAdapterUi = audit?.enter('adapter UI');
  await ui.update(0.02, 'Waking the GPU');
  endAdapterUi?.();
  const endAdapterJoin = audit?.enter('adapter join');
  const adapter = await adapterReady;
  endAdapterJoin?.();
  if (!adapter) return webgl('');
  await startWebGPU({ adapter, ui, demo, params, harness: HARNESS, trees: TREE_COUNT, terrainSize, barkTypes: [...BARK_LAYERS], leafTypes, t0, plantedMs: () => plantedMs, scene, ...loading });
}

/** No WebGPU here: say so, with the way to the ordinary page. */
async function webgl(reason: string): Promise<void> {
  demo.error = reason;
  refused('no_webgpu');
  offerMirror(false);
  ui.fail(reason, T.noGpu);
}

const fail = (e: unknown): void => {
  console.error(e);
  demo.error = String(e instanceof Error ? (e.stack ?? e) : e);
  refused('failed');
  ui.fail(e, T.failed);
};
if (tooHeavy) refused('too_heavy');
(tooHeavy ? Promise.resolve(ui.fail(`${falls} starts ended at: ${fellAt}`, T.tooHeavy)) : adapterReady ? start(adapterReady) : webgl('WebGPU is not available in this browser.')).catch(fail);
