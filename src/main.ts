import { touch } from './crew.ts';
import { T } from './text.ts';
import * as THREE from 'three/webgpu';
import { createTerrain } from './terrain.ts';
import { loadFloorMaps } from './ground/floor.ts';
import { buildAllTrees } from './trees.ts';
import { LoadingScreen } from './loading.ts';
import { LEAF_KINDS } from './forge/leaves.ts';
import { SEED } from './seed.ts';
import { growLeaves, loadLayer } from './textures.ts';
import { quiet, valleyReady } from './valley.ts';
import { mark, markWhen } from './marks.ts';
import { forestRadius, plantForest } from './placement.ts';
import { startWebGPU } from './webgpu-start.ts';
import { SCENE_TITLES, type SceneName } from './scene.ts';
import type { DemoState } from './harness-api.ts';
import { BARK_LAYERS, BARK_SIZE } from './forest/bark-look.ts';
import type { LayerData } from './texture-pixels.ts';

declare global {
  interface Window {
    __demo: DemoState; // (what the harness drives, see harness-api.ts)
  }
}

const params = new URLSearchParams(location.search);
const HARNESS = params.has('harness');
const TREE_COUNT = Number(params.get('trees') ?? (matchMedia('(pointer: coarse)').matches ? 600000 : 1600000));
if (HARNESS) document.body.classList.add('harness');
if (params.get('help') === '1') document.body.classList.add('show-help'); // (the key help under the harness)

// shadowShift: debug offset of the shadow-map centre (harness sweeps)
const demo: DemoState = (window.__demo = { ready: false, error: null, shadowShift: new THREE.Vector3() });
const ui = new LoadingScreen();
demo.loadLog = ui.entries; // (the harness's --load: the boot's timeline)

// ---------------------------------------------------------------- WebGPU first
// Without it (Firefox on Android), nothing starts until the warning's Continue: then a reduced WebGL 2 mode
// (src/webgl/), the same world without the GPU-driven forest (issue #39; it used to grow every tree first, ~2.4 s of a
// phone's work, and then say there's no WebGPU). The adapter is asked for at once, alongside the workers (awaiting it
// first held them back ~0.3 s); a null adapter (a blocklisted GPU) gets the warning when it's known.
// (?nogpu=1: as if the browser had no navigator.gpu; ?webgl=1: the WebGL mode where there is one)
const gpu = params.get('nogpu') === '1' || params.get('webgl') === '1' ? undefined : navigator.gpu;
const adapterReady = gpu?.requestAdapter({ powerPreference: 'high-performance' });

// The scene (src/scene.ts): the forest or the Lucy forest, chosen on the loading screen while the rest loads (WebGPU
// only: the WebGL mode has the forest)
const choice = null as { scene: Promise<SceneName>; how: () => string; open: boolean; cancel: () => void } | null; // (one scene: the valley)
const scene: Promise<SceneName> = (choice?.scene ?? Promise.resolve<SceneName>('forest')).then((s) => {
  demo.sceneName = s;
  if (choice) ui.note(`Scene: ${SCENE_TITLES[s]} (${choice.how()})`);
  return s;
});
// (the forest while the choice is open: most take it, and its planting and everything after it waited out the countdown,
// 12.4 s to the first frame where the harness, which skips it, read 7.5 (dev GPU, --cpu=2). The Lucy forest chosen
// meanwhile reloads the page with ?scene=lucy: its downloads cached, the forest's work dropped)
const loadScene: Promise<SceneName> = choice?.open ? Promise.resolve('forest') : scene;
if (choice?.open)
  void scene.then((s) => {
    if (s !== 'lucy') return;
    const url = new URL(location.href);
    url.searchParams.set('scene', 'lucy');
    location.replace(url);
  });

// ---------------------------------------------------------------- setup
// Everything that needs no GPU starts in workers at once, before the GPU is even ready: the bark and leaf texture
// arrays' layers (src/texture-worker.ts), the forest floor's maps (src/ground/), the planting (src/planting.ts), the
// trees grown with their cluster DAGs (src/trees.ts) and Lucy's download; the planting once the scene is chosen.
const leafTypes: string[] = LEAF_KINDS;
// terrain reaches past the ragged forest edge (trees go out to 1.35 x radius) and the fog (its grids: terrain-worker.ts)
const terrainSize = Math.max(9000, Math.ceil(forestRadius(TREE_COUNT) * 2.7 + 3000));
const t0 = performance.now();
let plantedMs = 0;
const NO_PIXELS: LayerData = { px: new Uint8ClampedArray(0), alphaScales: [], mask: null };
function beginLoading(scene: Promise<SceneName>) {
  mark('script_at');
  markWhen('files_at', valleyReady);
  // (bark: the forge makes it on the card, src/forge/bark.ts; only the models' marble comes from here)
  const barkLayers = BARK_LAYERS.map((t) => (t === 'stone' ? loadLayer(t, BARK_SIZE) : Promise.resolve(NO_PIXELS)));
  const leaves = LEAF_KINDS.map((kind) => growLeaves(kind, 1024, SEED, quiet)), leafLayers = leaves.map((l) => l.layer);
  const planting = scene.then((s) => plantForest(TREE_COUNT, s)).then((p) => ((plantedMs = performance.now() - t0), p));
  const growing = buildAllTrees(ui, (leaf) => leaves[leafTypes.indexOf(leaf)].mask, scene);
  // (the floor may come after the first frame: on a phone it waits for the trees, so that their memory is not needed at once)
  const floorMaps = loadFloorMaps(touch ? growing.catch(() => null) : quiet);
  const terrainReady = createTerrain(terrainSize);
  // (a failure surfaces where it's awaited; meanwhile no unhandled-rejection noise)
  for (const p of [...barkLayers, ...leafLayers, floorMaps.ready, planting, growing, terrainReady]) p.catch(() => {});
  for (const [name, work] of [['leaves_at', Promise.all(leafLayers)], ['planted_at', planting], ['grown_at', growing], ['floor_at', floorMaps.ready], ['land_at', terrainReady]] as const) markWhen(name, work);
  return { barkLayers, leafLayers, floorMaps, planting, growing, terrainReady };
}

type Loading = ReturnType<typeof beginLoading>;

async function start(adapterReady: Promise<GPUAdapter | null>) {
  const loading = beginLoading(loadScene);
  await ui.update(0.02, 'Waking the GPU');
  const adapter = await adapterReady;
  if (!adapter) {
    // (the WebGL mode has only the forest: the choice ends, and a Lucy forest already chosen is loaded again as one: its
    // planting and its denser Lucy; a rare path, so simply all of it)
    choice?.cancel();
    const forest = (await scene) === 'forest' ? loading : beginLoading(Promise.resolve('forest'));
    return webgl('', forest);
  }
  await startWebGPU({ adapter, ui, demo, params, harness: HARNESS, trees: TREE_COUNT, terrainSize, barkTypes: [...BARK_LAYERS], leafTypes, t0, plantedMs: () => plantedMs, scene: loadScene, chosen: scene, ...loading });
}

/** No WebGPU here: say so, with the way to the ordinary page. */
async function webgl(reason: string, _loading?: Loading): Promise<void> {
  demo.error = reason;
  ui.fail(reason, T.noGpu);
}

const fail = (e: unknown): void => {
  console.error(e);
  demo.error = String(e instanceof Error ? (e.stack ?? e) : e);
  ui.fail(e, T.failed);
};
(adapterReady ? start(adapterReady) : webgl('WebGPU is not available in this browser.')).catch(fail);
