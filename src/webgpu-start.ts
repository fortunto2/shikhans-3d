import { startMarks } from './marks.ts';
import { daySweep } from './sky/sweep.ts';
import { horizonReady } from './sky/horizon.ts';
import { film } from './light/film.ts';
// The WebGPU mode (src/main.ts starts it once there's an adapter): the renderer and the scene's target, sky and
// terrain, the forest (src/webgpu-forest.ts), the controls, auto quality, the output passes, the frame
// (src/webgpu-frame.ts), the HUD, menu and harness API, then the shaders compiled and the first frame shown.
import { noteUploads } from './free-memory.ts';
import { loadStone } from './ground/stone.ts';
import { loadCloseStone } from './ground/close-stone.ts';
import { forgeBark } from './forge/bark.ts';
import { BARK_LAYERS, BARK_SIZE } from './forest/bark-look.ts';
import { SEED } from './seed.ts';
import { createStones } from './ground/stones.ts';
import { COVER, DETAIL, FAR, HILL, ROAD, WIDE } from './valley.ts';
import * as THREE from 'three/webgpu';
import { vec4, mrt, output as colourOutput } from 'three/tsl';
import { heightAt, terrainForAltitude, type createTerrain } from './terrain.ts';
import { SPAWN } from './road.ts';
import { setupGround } from './ground/setup.ts';
import { VARIANTS, type BuiltTree } from './trees.ts';
import { PHASE2_LAYER } from './nanite-lib/index.ts';
import { LEAF_DITHER } from './nanite-lib/index.ts';
import { createClouds } from './clouds.ts';
import { Rides } from './ride/controller.ts';
import { FlyControls } from './controls.ts';
import { createAutoQuality } from './auto-quality.ts';
import { budgetFor, createPace, refreshRate } from './refresh.ts';
import { strongCard } from './card.ts';
import { TouchControls, isTouchDevice } from './touch.ts';
import { forestRadius, type TreeInstances } from './placement.ts';
import { createLighting } from './lighting.ts';
import { runProfile, type ProfileProgress } from './profile.ts';
import { createPage } from './page.ts';
import { createLook, shared } from './settings.ts';
import { pixels as riverMap } from './river/course.ts';
import { createZoomLog } from './zoom-log.ts';
import { installHarnessApi, type DemoState, type Demo } from './harness-api.ts';
import { gpuBackend, asReceivedShadow } from './three-gaps.ts';
import { TAA } from './taa.ts';
import { createHud } from './hud.ts';
import { createWaypoint } from './waypoint.ts';
import { createCompass } from './compass.ts';
import { GodRays } from './godrays.ts';
import { typeMaskMode } from './type-masks.ts';
import { createMusic } from './music.ts';
import { createTheme } from './theme.ts';
import { createResolution } from './resolution.ts';
import { createSlowFrames } from './slow-frames.ts';
import { createPrepassTrial } from './prepass-trial.ts';
import { createTierSwitches } from './low-tiers.ts';
import { REMEMBER_PREFIX } from './auto-remember.ts';
import { Precompile, warmUp } from './warmup.ts';
import { buildForest } from './webgpu-forest.ts';
import { createFrame } from './webgpu-frame.ts';
import type { AutoQuality } from './hud.ts';
import type { LoadingScreen } from './loading.ts';
import type { FloorMaps } from './ground/floor.ts';
import type { LayerData } from './texture-pixels.ts';
import type { SceneName } from './scene.ts';

export interface WebGPUStart {
  adapter: GPUAdapter;
  ui: LoadingScreen;
  demo: DemoState;
  params: URLSearchParams;
  harness: boolean;
  trees: number;
  terrainSize: number;
  barkTypes: string[];
  leafTypes: string[];
  t0: number;
  plantedMs: () => number;
  barkLayers: Promise<LayerData>[];
  leafLayers: Promise<LayerData>[];
  floorMaps: FloorMaps;
  planting: Promise<TreeInstances>;
  growing: Promise<BuiltTree[]>;
  terrainReady: ReturnType<typeof createTerrain>;
  scene: Promise<SceneName>; // (the scene loaded: src/main.ts)
  chosen?: Promise<SceneName>; // (the person's choice, src/scene.ts: the reveal waits for it; the Lucy forest reloads the page)
}

export async function startWebGPU(o: WebGPUStart): Promise<void> {
  const { adapter, ui, demo, params, harness: HARNESS, trees: TREE_COUNT, terrainSize, barkTypes, leafTypes, t0, plantedMs } = o;
  const { barkLayers, leafLayers, floorMaps, planting, growing, terrainReady, scene: sceneName } = o;
  const lim = adapter.limits;
  if (lim.maxStorageBuffersPerShaderStage < 10) throw new Error('GPU supports too few storage buffers per stage.');
  const renderer = new THREE.WebGPURenderer({
    antialias: false, // (the scene renders into its own MSAA target, see sceneRT)
    reversedDepthBuffer: params.get('rdb') === '1', // (breaks the terrain/fog here; off)
    powerPreference: 'high-performance',
    trackTimestamp: true, // GPU time drives the auto quality (and the harness numbers)
    requiredLimits: {
      // (?maxsb=N: pretend the GPU allows only N, to reproduce smaller GPUs' limits)
      maxStorageBuffersPerShaderStage: Math.min(lim.maxStorageBuffersPerShaderStage, Number(params.get('maxsb') ?? Infinity)),
      maxStorageBufferBindingSize: lim.maxStorageBufferBindingSize,
      maxBufferSize: lim.maxBufferSize,
      maxSampledTexturesPerShaderStage: Math.min(lim.maxSampledTexturesPerShaderStage, 32), // (the ground's pictures)
      maxSamplersPerShaderStage: Math.min(lim.maxSamplersPerShaderStage, 32),
    },
  });
  await renderer.init();
  const freeCopies = noteUploads(renderer);
  if (!gpuBackend(renderer).isWebGPUBackend) throw new Error('WebGPU backend unavailable (got WebGL fallback).');
  loadStone(renderer, SEED);
  // the bark and the near rock are made here, while the card has nothing else to do (the page can be walked without it, should it fail)
  let live = false;
  const bark = forgeBark(gpuBackend(renderer).device, BARK_LAYERS.map((k) => (k === 'stone' ? null : k)), BARK_SIZE, SEED);
  bark.catch(() => {}); // (surfaces where the forest takes it)
  const forgeMs: Record<string, number> = {}; // (for the counter)
  let drawnAt = 0, drawnThen = 0; // (the pictures drawn since it was last asked)
  void bark.then((b) => Object.assign(forgeMs, { bark_ms: b.ms, bark_compile_ms: b.compiled }), () => {});
  const rock = bark.then(() => loadCloseStone(renderer, () => live)).catch((e) => { console.error(e); return 'failed'; });
  const ai = adapter.info ?? {};
  ui.note(`WebGPU adapter: ${[ai.vendor, ai.architecture, ai.description].filter(Boolean).join(' ') || 'unknown'}`);
  renderer.setSize(window.innerWidth, window.innerHeight); // (the pixel ratios: src/resolution.ts)
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  // Shadows stay compiled in; turning them "off" zeroes the intensity and skips the shadow pass. Toggling
  // renderer.shadowMap.enabled instead recompiles every shader (a ~10 s freeze).
  renderer.shadowMap.enabled = true;
  let shadowsOn = params.get('shadows') !== '0';
  renderer.shadowMap.type = params.get('shadowfilter') === 'basic' ? THREE.BasicShadowMap : THREE.PCFShadowMap; // (?shadowfilter=basic: one tap)
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.3, 150000);
  // The scene renders into its own MSAA target (the occlusion culling reads its depth between the two tree phases),
  // then a fullscreen pass tone-maps it to the canvas.
  // (two outputs: colour, and the wind's screen motion of the trees for the anti-aliasing, see src/taa.js)
  // MSAA of the scene target (WebGPU has 1 or 4 samples): none under TAA, where the leaves are dithered by coverage
  // (LEAF_DITHER) and TAA averages them; 4x MSAA with its alpha to coverage cost ~2.5 ms on High at 1080p on the
  // user's 4070 Ti. 4 with ?taa=0 or ?leafalpha=a2c, or ?msaa=4.
  const samples = Number(params.get('msaa') ?? (params.get('aa') === '0' || LEAF_DITHER ? 1 : 4)) > 1 ? 4 : 1;
  const sceneRT = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, samples, depthBuffer: true, count: 2 });
  sceneRT.textures[0].name = 'output';
  sceneRT.textures[1].name = 'wind';
  const sceneMRT = mrt({ output: colourOutput, wind: vec4(0) }); // (still everywhere but the trees)
  sceneMRT.setClearColor('wind', 0x000000, 0);
  sceneRT.depthTexture = new THREE.DepthTexture(1, 1, THREE.FloatType);
  // shaders compile ahead, in parallel, each as soon as its material is final (src/warmup.ts); against a 1x1 copy of
  // the target (the same formats: the same pipelines), as the scene's own is resized while they compile
  const compileRT = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, samples, depthBuffer: true, count: 2 });
  compileRT.textures[0].name = 'output';
  compileRT.textures[1].name = 'wind';
  compileRT.depthTexture = new THREE.DepthTexture(1, 1, THREE.FloatType);
  const pre = new Precompile(renderer, scene, camera, compileRT, sceneMRT, params.get('precompile') !== '0');

  const lighting = createLighting(scene, { harness: HARNESS });
  const { sky, sun, sunDir, fogNear, fogFar, follow, farShadowOn, makeFadeShadow } = lighting;

  await ui.update(0.04, 'Raising hills, sky and sun');
  // drawn after the trees, the sky last: what the trees hide is then rejected by its depth before the floor's
  // shader (relief, litter) runs (created first, they were drawn first: over the canopy -0.5 ms, -0.2 elsewhere)
  sky.renderOrder = 2;
  const clouds = createClouds();
  scene.add(clouds.group);
  clouds.group.traverse((o) => o.layers.set(PHASE2_LAYER)); // (transparent: drawn after both tree phases)
  clouds.group.visible = params.get('clouds') !== '0'; // (debug switch)
  pre.add(sky, clouds.group); // (the GPU is idle while the trees grow)
  const terrain = await terrainReady;
  scene.add(terrain);
  terrain.traverse((o) => (o.renderOrder = 1));
  // the ground's shaders compile from here, the slowest (src/ground/setup.ts)
  ui.note(`Terrain horizons ${Math.round(await horizonReady)} ms`);
  const ground = setupGround(terrain, floorMaps, forestRadius(TREE_COUNT), (far) => asReceivedShadow(makeFadeShadow(far)), lighting.skyColour);
  const { cover: density, litter, near: nearGround, floor: floorMat } = ground;
  // the rock that stands out of the hill (src/ground/stones.ts), shown once its shader is compiled
  const stones = createStones((far) => asReceivedShadow(makeFadeShadow(far)), ground.coverMap);
  stones.group.visible = false;
  if (params.get('stones') !== '0') scene.add(stones.group);
  demo.coverMap = density; // (harness: --probe=autumn reads the fallen leaves, and each variant's kind of leaf)
  demo.leafOf = VARIANTS.map((v) => v.leaf);
  demo.litter = litter;
  terrainForAltitude(terrain, 0, true); // (both the detailed and the high ground; the first frame picks one)
  pre.add(terrain);


  const built = await buildForest({
    harness: HARNESS,
    renderer, scene, camera, ui, demo, params, TREE_COUNT, terrainSize, barkTypes, leafTypes, t0, plantedMs, barkLayers, bark, leafLayers, planting, growing,
    sceneName, samples, terrain, ground, lighting, shadowsOn: () => shadowsOn, pre,
  });
  const { forest, grass, instances, buildMs, covered } = built;
  let { passes } = built;

  // camera + controls
  const controls = new FlyControls(camera, renderer.domElement);
  demo.controls = controls;
  camera.position.set(SPAWN.x, heightAt(SPAWN.x, SPAWN.z) + 1.8, SPAWN.z);
  controls.yaw = THREE.MathUtils.degToRad(SPAWN.yaw);
  controls.pitch = THREE.MathUtils.degToRad(7);
  const touch = (HARNESS ? params.get('touch') === '1' : isTouchDevice(params)) ? new TouchControls(controls, renderer.domElement) : null; // (src/touch.js)
  controls.touchMode = Boolean(touch);
  // walking on the ground (double jump flies, landing walks); the harness places its views in the air: flying only
  controls.groundAt = stones.standAt;
  controls.rides = new Rides(controls,scene,ground.coverMap);
  controls.walkEnabled = !HARNESS || params.get('walk') === '1';
  controls.walking = controls.walkEnabled;

  function setShadows(on: boolean): void {
    shadowsOn = on;
    sun.shadow.intensity = on ? 1 : 0;
    farShadowOn.value = on ? 1 : 0;
    sun.shadow.autoUpdate = on;
    sun.shadow.needsUpdate = true; // one last pass (empty when off: the casters are hidden)
    forest.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.castShadow) o.visible = on;
    });
  }
  setShadows(shadowsOn);

  // Auto quality (src/auto-quality.ts): steers tau so the GPU time stays within the budget
  // (a desktop's 5.5 ms leaves ~1.2 ms of the rest of the frame inside a 144 Hz frame: at 8 the user's 4070 Ti sat at
  // ~115 fps; a phone's budget is a 60 fps frame: its GPU is far from a desktop one)
  const fixedBudget = params.get('budget') ?? (isTouchDevice(params) ? '14' : null);
  const strong = !isTouchDevice(params) && strongCard(), share = strong ? 0.9 : 0.8;
  const budget = fixedBudget ? Number(fixedBudget) : budgetFor(refreshRate(), share);
  // (?automin=) In the Lucy forest there's no point in spending the budget on detail past tau 3: 15M triangles on a 2M pixel
  // screen at tau 2.3 (the user), and far statues look the same at 2.3 and 4; `userstill` 8.7M -> 5.1M, `statue`'s pops
  // +12% (--sweep=lod, 715 -> 799), its feathers softer from 4 on. A preset or a manual tau can still go finer.
  const auto: AutoQuality = { on: params.get('auto') === '1' || (params.get('auto') !== '0' && !HARNESS), budget, maxTau: 8, scale: 1, gpuMs: 0, busy: false, strong, share: fixedBudget ? 0.8 : share, phone: isTouchDevice(params) && ai.vendor === 'apple' };
  // (where it settled on this screen and scene: the next visit starts there; ?autoremember=0 never, the harness only with =1)
  if (params.get('autoremember') === '1' || (!HARNESS && params.get('autoremember') !== '0')) {
    void sceneName.then((name) => (auto.remember = `${REMEMBER_PREFIX}${name} ${screen.width}x${screen.height}@${devicePixelRatio} ${budget}`));
  }
  void sceneName.then((name) => (auto.minTau = Number(params.get('automin') ?? (name === 'lucy' ? 3 : 1))));
  // (phones start lower: each step down reallocates the targets and restarts TAA, a hitch the first seconds were full of)
  const startScale = auto.on && isTouchDevice(params) ? 0.72 : 1;
  const setScale = (s: number): void => {
    auto.scale = s;
    res.setScale(s);
  };
  const word = shared(grass, () => rays); // (the tiers and the visitor both turn these)
  // (?autozoom=0: one setting for the zoomed and unzoomed view, as before)
  const autoQuality = createAutoQuality(renderer, auto, forest.u.tau, setScale, () => res.maxScale(), params.get('autozoom') === '0' ? null : controls, createTierSwitches({ params, forest, grass: word.grass, res: () => res, lighting, rays: () => word.rays, taa: () => taa }));
  controls.onZoom = autoQuality.followZoom;
  // (the leaves' prepass timed both ways on this GPU: src/prepass-trial.ts)
  const prepassTrial = createPrepassTrial(auto, forest.leafPrepass, () => controls.zoomTarget > 1, autoQuality.log, () => `${forest.u.tau.value} ${auto.scale} ${auto.tier ?? 0}`);

  // Follow the window size. Checked every frame rather than only on 'resize': a resize that happens while loading
  // (e.g. F11 / fullscreen during the shader compile) fires before any listener exists and left a gap at the bottom.
  // light shafts through the canopy (src/godrays.js; R or ?rays=0), added to the scene before the TAA resolve
  const rays = new GodRays(renderer, sceneRT.depthTexture, sceneRT.texture, sunDir, { enabled: params.get('rays') !== '0' });
  // temporal anti-aliasing (src/taa.js): the output shows its resolved history
  const taa = new TAA(renderer, sceneRT, samples, { enabled: params.get('taa') !== '0', extra: rays.at });
  const typeMasks = typeMaskMode({ renderer, hide: [terrain, grass.group], rays, fogNear, fogFar });
  // (alpha 1: alpha-to-coverage leaves leave alpha < 1 in the target, and the canvas would show the page through)
  const output = new THREE.RenderPipeline(renderer, vec4(forest.u.debug.equal(0).select(film(taa.displayNode), taa.displayNode), 1));
  forest.setDepthSource(sceneRT.depthTexture, samples);
  forest.occlusionOn = params.get('occ') !== '0';

  // the canvas at the display's resolution, the scene at auto quality's (src/resolution.ts; the TAA upscales)
  const res = createResolution(renderer, camera, sceneRT, params, !HARNESS && !isTouchDevice(params) && strongCard());
  if (params.has('tier')) autoQuality.hold(Number(params.get('tier'))); // (a test: src/auto-quality.ts)
  taa.size = res.taa; // (the history at the TAA's size, the output pass upscales it to the canvas)
  if (params.get('taapr')) res.capOutput(Number(params.get('taapr'))); // (the TAA's pixel ratio, as tier 2 sets it: the harness's A/B)
  if (params.get('shadowtauscale')) forest.shadowTauScale = Number(params.get('shadowtauscale')); // (a tier's: the harness's A/B)
  const size = res.render; // (the scene's pixels: what everything but the TAA resolve and the output works in)
  const fitToWindow = (): void => res.fit();
  fitToWindow();
  window.addEventListener('resize', fitToWindow);
  if (startScale < 1) setScale(startScale);

  // ---------------------------------------------------------------- frame
  const music = createMusic(params, HARNESS); // (ez-tree's birdsong, from the first click, tap or key)
  demo.music = music;
  const theme = createTheme(params, HARNESS, music);
  const waypoint = createWaypoint(params.get('waypoint') !== '1');
  const compass = createCompass(waypoint.target, params.get('waypoint') !== '1');
  const frame = createFrame({
    renderer, scene, camera, controls, touch, demo, auto, TREE_COUNT, terrain, forest, clouds, grass, stones, litter, lighting, waypoint, compass, music, res, size,
    sceneRT, sceneMRT, taa, rays, output, typeMasks, fitToWindow, shadowsOn: () => shadowsOn,
  });

  // HUD and performance panel
  const hud = createHud({
    renderer, camera, controls, forest, taa, auto, size, output: res.output, taaSize: res.taa, samples, shadowsOn: () => shadowsOn,
    harness: HARNESS && params.get('perf') !== '1', // (?perf=1: the panel under the harness too)
    adapterName: [ai.vendor, ai.architecture, ai.description].filter(Boolean).join(' ') || 'unknown adapter',
  });
  const updateHud = hud.update;
  demo.perfReport = () => hud.perf?.report();
  const zoomLog = createZoomLog({
    tau: forest.u.tau, scale: () => auto.scale, zoom: controls, forest,
    shadow: () => ({ size: sun.shadow.mapSize.x, half: (sun.shadow.camera as THREE.OrthographicCamera).right }),
  });
  // (the report's slow frames by cause: src/slow-frames.ts)
  const slowFrames = createSlowFrames();
  if (hud.perf) hud.perf.extra = () => [slowFrames.report(), zoomLog.report()].filter(Boolean).join('\n\n');
  demo.hud = hud;
  // GPU profile (src/profile.ts): the panel's PROFILE button, demo.profile() for the harness
  const profile = (progress?: ProfileProgress): Promise<string> => runProfile(
    {
      auto, forest, taa, rays, clouds: clouds.group, grass: grass.group, terrain: [terrain, sky], shadowsOn: () => shadowsOn, setShadows, setScale,
      upscale: { on: () => res.upscale, set: (v) => res.setUpscale(v) },
    },
    (label, i, n, left) => (hud.perf?.status(`PROFILING ${i + 1}/${n}: ${label.toUpperCase()}`), progress?.(label, i, n, left)),
  );
  demo.profile = profile;
  const look = createLook({
    auto, tau: forest.u.tau, wind: forest.u.wind, edges: taa, clouds: clouds.group, own: word.own, hold: autoQuality.hold, setScale, maxScale: () => res.maxScale(), setShadows,
  }, !HARNESS);
  createPage({
    look,
    controls, music, theme, touch: Boolean(touch), harness: HARNESS,
    // (for the counter: what a visitor's card gives, and where the seconds of a slow start went)
    quality: () => {
      const t = performance.now(), n = auto.queueCount ?? 0, fps = drawnAt ? Math.round(((n - drawnThen) * 1000) / (t - drawnAt)) : 0;
      [drawnAt, drawnThen] = [t, n];
      return { drawn_fps: fps, tier: auto.tier ?? 0, scale: +auto.scale.toFixed(2), tau: +forest.u.tau.value.toFixed(1), gpu_ms: +auto.gpuMs.toFixed(1), queue_ms: +(auto.queueMs ?? 0).toFixed(1), screen_hz: refreshRate() };
    },
    steps: () => {
      const at = (start: string): number => +((ui.entries.findLast((e) => e.msg.startsWith(start))?.t ?? 0) / 1000).toFixed(1);
      // (the slowest shaders by name: on a Windows machine something held the start for 40 s before the atlas)
      return { card_at: at('WebGPU adapter'), threads: navigator.hardwareConcurrency || 0, ...startMarks, terrain_at: at('Terrain horizons'), trees_at: at('Trees: grown'), pictures_at: at('Pictures: laid'), bark_at: at('Bark: forged'), ...forgeMs, buffers_at: at('Forest buffers'), ...pre.worst(4), atlas_at: at('Impostor atlas'), compiled_at: at('Compiled the materials'), first_frame_at: at('First frame') };
    },
  });

  // At most a few frames on the GPU (?gpuqueue=N, below): Chrome queued
  // several 40 ms frames on the AMD PC's iGPU, which it shares with Windows' compositor, and the whole PC lagged behind them
  // (the user: the mouse moved in jumps, a button click was skipped).
  // (?gpuqueue=N: at most N frames on the GPU, 0 no limit; default 2: one drawn, one waiting, so the GPU never idles to the
  // next vsync. The AMD PC at 1080p: no limit, frames waited a median 5 s in the queue; 1, 45 ms but 14% fewer frames)
  const maxQueue = Number(params.get('gpuqueue') ?? 2);
  // (?queuepad=ms: a test: Windows tells of finished work a screen's frame late or more)
  const QUEUE_PAD = Number(params.get('queuepad') ?? 0);
  let inFlight = 0;
  const gpuBound = (): boolean => maxQueue > 0; // (always: a GPU that keeps up never has 2 waiting)
  let prev = performance.now();
  // (?simskip=N: skips N of every N+1 display frames, as a GPU behind the display whose timers read low: the harness's test of
  // auto quality's frame-rate signal, src/auto-quality.ts behindMs)
  const SIM_SKIP = Number(params.get('simskip') ?? 0);
  let rafs = 0;
  const pace = createPace(refreshRate);
  const sweep = daySweep(Number(params.get('runday')), msg => ui.note(msg));
  let run = false;
  function loop() {
    if (SIM_SKIP && rafs++ % (SIM_SKIP + 1) !== 0) return;
    const now = performance.now();
    if (!pace(now, auto.gpuMs)) return;
    const skip = inFlight >= maxQueue && maxQueue > 0;
    slowFrames.begin(now, skip, auto.queueMs ?? 0);
    if (skip) return; // (the GPU has its frames: this display frame is skipped)
    const dt = Math.min(0.1, (now - prev) / 1000);
    prev = now;
    if (run) run = sweep();
    if (pre.pending) pre.apart(() => frame(dt)); // (a compile in flight reads the renderer's target: Precompile.after)
    else frame(dt);
    // (from the frame's submit to its GPU work done: past a frame's own GPU time, frames are waiting in the queue, and so is
    // the desktop's compositor behind them. The report's 'gpu queue'; --probe=gpuqueue on the AMD PC)
    const submitted = performance.now(), bound = gpuBound();
    if (bound) inFlight++;
    gpuBackend(renderer).device.queue.onSubmittedWorkDone().then(() => {
      const ms = performance.now() - submitted + QUEUE_PAD;
      auto.queueMs = auto.queueMs ? auto.queueMs * 0.9 + ms * 0.1 : ms;
      (auto.queueLog ??= []).push(ms);
      auto.queueCount = (auto.queueCount ?? 0) + 1;
      if (auto.queueLog.length > 3000) auto.queueLog.shift();
    }).finally(() => {
      if (bound) inFlight--;
    });
    if (!fixedBudget && !auto.tuning) auto.budget = budgetFor(refreshRate(), share);
    autoQuality.step(dt);
    prepassTrial.step(now);
    zoomLog.frame(now, dt);
    hud.frame(now, dt);
    const end = performance.now();
    slowFrames.end(end);
    auto.mainMs = auto.mainMs ? auto.mainMs * 0.9 + (end - now) * 0.1 : end - now;
  }

  // ---------------------------------------------------------------- harness API
  installHarnessApi(demo, {
    renderer, sceneRT, scene, camera, forest, controls, adapter, instances, buildMs, size, auto, frame, loop, setShadows, setScale, updateHud, taa,
    shadowsOn: () => shadowsOn,
    setBenchMs: (m) => hud.setBenchMs(m),
  });

  // Compile everything before revealing (src/warmup.ts): the compiles started ahead, the compute passes, then each
  // group drawn and each GPU stage run once (what wasn't compiled ahead compiles there).
  const tc = performance.now();
  fitToWindow();
  follow(camera, heightAt(camera.position.x, camera.position.z), demo.shadowShift);
  const stages: [string, () => void][] = [
    ['culling', () => forest.update(camera, size, 0, shadowsOn ? sun.shadow.camera : null)],
    ['occlusion', () => forest.occlusion(camera, size.x, size.y)],
    ['software rasterizer', () => forest.rasterize(camera, size.x, size.y)],
    ['the first frame', () => frame(0)],
  ];
  passes += pre.addComputes(() => {
    stages.slice(0, 3).forEach(([, run]) => run());
    grass.update(camera);
  });
  await covered;
  await ui.update(0.84, 'Compiling shaders', false);
  const slowest = await pre.done();
  if (pre.on) ui.note(`Compiled the materials and ${passes} compute passes in parallel (slowest: ${slowest}), waited (${Math.round(performance.now() - tc)} ms)`);
  const byName = (prefix: string): THREE.Object3D[] => forest.group.children.filter((o) => o.name.startsWith(prefix));
  // (compiled ahead, one draw of everything compiles the shadow-map versions and one frame the full-screen passes;
  // else a group and a stage at a time, so the bar moves between the compiles)
  const all = [terrain, sky, clouds.group, ...forest.group.children];
  await warmUp(ui, {
    renderer, scene, camera, target: sceneRT, mrt: sceneMRT, sun, shadowsOn, all,
    stages: pre.on ? stages.slice(-1) : stages,
    groups: pre.on ? [['shadows', all]] : [
      ['terrain and sky', [terrain, sky]],
      ['bark', byName('nanite-bark')],
      ['leaves', byName('nanite-leaves')],
      ['impostors', byName('nanite-impostors')],
      ['software rasterizer resolve', [...byName('nanite-software-resolve'), ...byName('nanite-splat-resolve')]],
      ['clouds', [clouds.group]],
    ],
  });
  ui.note(`First frame ready (${Math.round(performance.now() - tc)} ms)`);
  await o.chosen;
  await ui.reveal();
  // (once the first seconds' uploads are through; what walking, the litter and the views still read stays)
  const freeSoon = (): void => { if (params.get('keepmem') !== '1') setTimeout(() => (demo.freedMB = Number(demo.freedMB ?? 0) + Math.round(freeCopies([instances.a, instances.b, HILL.h, WIDE.h, FAR.h, DETAIL.d, COVER.d, ROAD.d, riverMap]))), 4000); };
  freeSoon();
  if (!HARNESS) renderer.setAnimationLoop(loop), (live = true);
  // the forest floor's shader, the slowest to compile, after the first frame (src/ground/setup.ts): till then the near
  // square has the ground from high up (no litter, relief or cobbles); then once its maps are in too
  const tg = performance.now();
  const proxy = new THREE.Mesh(nearGround.geometry, floorMat); // (the same pipeline as the square's)
  proxy.receiveShadow = nearGround.receiveShadow;
  const floorIn = Promise.all([floorMaps.ready, pre.after(proxy)]).then(([floor]) => {
    nearGround.material = floorMat;
    ui.note(`Forest floor in, ${Math.round(performance.now() - tg)} ms after the first frame (its maps in workers: ${floor.ms.join(' / ')} ms, done ${floor.doneMs} ms in)`);
  });
  // (a phone's memory is at its peak as the page starts: there the loose stones wait until that has gone back)
  const calm = !HARNESS && matchMedia('(pointer: coarse)').matches ? new Promise((r) => setTimeout(r, 4000)) : null;
  const rockIn = floorIn.then(() => calm).then(() => rock).then((said) => { ui.note(`Near rock: ${said}`); demo.rock = said; return stones.ready; }).then(async () => {
    stones.update(camera.position);
    const one = stones.group.children[0] as THREE.Mesh, first = new THREE.Mesh(one.geometry, stones.material);
    first.receiveShadow = true;
    first.frustumCulled = false;
    await pre.after(first);
    stones.group.visible = true;
    freeSoon();
  });
  const debugDay = Number(params.get('runday')) > 0;
  if (HARNESS || debugDay) await rockIn; // (views and screenshots with both)
  else rockIn.catch((e) => console.error(e));
  if (debugDay) {
    if (HARNESS) {
      for (let i = 0; i < 24; i++) await (demo as Demo).renderFrame();
      while (sweep()) await (demo as Demo).renderFrame();
    } else run = true;
  }
  demo.ready = true;
}
