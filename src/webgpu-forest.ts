import { followLitter } from './litter-window.ts';
import { followForest } from './forest-window.ts';
import { followLand } from './ground-map.ts';
// The WebGPU mode's forest (src/webgpu-start.ts): the trees' texture arrays, the NaniteForest with its software
// rasterizer, the impostors (quads, splats, shadow quads) baked and their coverage, and the grass, each material
// handed to the precompile (src/warmup.ts) as soon as it's final.
import { endDrawing } from './free-memory.ts';
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraViewMatrix, float, mix, normalView, smoothstep, texture, vec4 } from 'three/tsl';
import { CROWN_BLEED } from './lighting.ts';
import { canopy } from './forest/look.ts';

import { createGrass } from './grass.ts';
import { VARIANTS, isModel, type BuiltTree } from './trees.ts';
import { NaniteForest } from './forest/forest.ts';
import { makeLeafAlpha, LEAF_DITHER } from './nanite-lib/index.ts';
import { bakeImpostors, createAtlas, impostorCoverage, IMPOSTOR_CUT } from './nanite-lib/index.ts';
import { arrayTexture, layerLookup } from './textures.ts';
import { BARK_LAYERS, BARK_SIZE } from './forest/bark-look.ts';
import type { forgeBark } from './forge/bark.ts';
import { gpuTexture, gpuBackend } from './nanite-lib/three-gaps.ts';
import { forestDensity, type TreeInstances } from './placement.ts';
import { asReceivedShadow } from './three-gaps.ts';
import type { createLighting } from './lighting.ts';
import type { setupGround } from './ground/setup.ts';
import type { Precompile } from './warmup.ts';
import type { LoadingScreen } from './loading.ts';
import type { DemoState } from './harness-api.ts';
import { rememberedTier } from './auto-remember.ts';
import type { LayerData } from './texture-pixels.ts';
import type { SceneName } from './scene.ts';
import type { Float, Vec3 } from './types.ts';

export interface ForestSetup {
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  ui: LoadingScreen;
  demo: DemoState;
  params: URLSearchParams;
  harness: boolean;
  TREE_COUNT: number;
  terrainSize: number;
  barkTypes: string[];
  leafTypes: string[];
  t0: number;
  plantedMs: () => number;
  barkLayers: Promise<LayerData>[];
  /** The forged bark (src/forge/bark.ts): it fills the layers barkLayers leave empty. */
  bark: ReturnType<typeof forgeBark>;
  leafLayers: Promise<LayerData>[];
  planting: Promise<TreeInstances>;
  growing: Promise<BuiltTree[]>;
  sceneName: Promise<SceneName>;
  samples: number;
  terrain: THREE.Group;
  ground: ReturnType<typeof setupGround>;
  lighting: ReturnType<typeof createLighting>;
  shadowsOn: () => boolean;
  pre: Precompile;
}

/**
 * The Lucy scene's statues as impostors: one view per elevation shows every statue from the front, so they switch at
 * 0.7 x a tree's size (~14 px tall; `?statuepx=`: 0.4 drew 75M software triangles from 450 m, 9 ms), and their shadows
 * are their geometry's down to a quarter of that (a quad turned to the sun cast every one the same blob, shorter, and
 * switched with the impostor: the user's "shadow in another direction"; `?statueshadowpx=`: at 0, every statue in the
 * shadow map listed its clusters, `slope` 8.6 ms, 4.4 at 0.25, the same image). At their baked size (`?statuesolid=0`:
 * GROW's, a crown's, so 0.81 of the area from 15-45 degrees up: far statues covered 0.8 of what they should and the
 * ground showed through them, up to +3.5/255 on `oblique`). Each has the view of her nearest its facing (STATUE_VIEWS).
 */
const STATUE_VIEWS = Number(new URLSearchParams(location.search).get('statueviews') ?? 8);
const LUCY_IMPOSTORS = { impostorSolid: new URLSearchParams(location.search).get('statuesolid') !== '0', impostorPx: Number(new URLSearchParams(location.search).get('statuepx') ?? 0.7), shadowPx: Number(new URLSearchParams(location.search).get('statueshadowpx') ?? 0.25), shadowTau: Number(new URLSearchParams(location.search).get('statueshadowtau') ?? 2) };

/** Copies the forged bark into the page's texture array (same texels, read as sRGB) and has its mipmaps made. */
async function layBark(renderer: THREE.WebGPURenderer, into: THREE.DataArrayTexture, from: GPUTexture): Promise<void> {
  renderer.initTexture(into);
  const { device } = gpuBackend(renderer), enc = device.createCommandEncoder({ label: 'bark' }), size = [BARK_SIZE, BARK_SIZE, 1];
  BARK_LAYERS.forEach((kind, z) => kind !== 'stone' && enc.copyTextureToTexture({ texture: from, origin: [0, 0, z] }, { texture: gpuTexture(renderer, into), origin: [0, 0, z] }, size));
  device.queue.submit([enc.finish()]);
  (renderer.backend as unknown as { generateMipmaps(t: THREE.Texture): void }).generateMipmaps(into);
  await device.queue.onSubmittedWorkDone();
  from.destroy();
}

export async function buildForest(o: ForestSetup) {
  const { renderer, scene, camera, ui, demo, params, TREE_COUNT, terrainSize, barkTypes, leafTypes, t0, plantedMs, barkLayers, bark, leafLayers, planting, growing, sceneName, samples, terrain, shadowsOn, pre } = o;
  const { cover: density, litter, groundFar } = o.ground;
  const { sun, sunDir, fogNear, fogFar, fogColour, skyCapture, cubeCam, makeFadeShadow, treeFarShadow, farShadowOn } = o.lighting;
  const grown = await growing;
  // the Lucy scene's statues become impostors far off like trees (a million of them, src/scene.ts): Lucy's coarse copy
  // is waited for (the file's first ~0.4 MB, #63) and her tile baked from it; the rest of her comes in later (the
  // forest's dozen are never impostors, and come in later whole)
  const lucy = (await sceneName) === 'lucy';
  // (past the shadow map, and from high up everywhere, receivers fade to an average: the trees' canopy self-shade,
  // 0.35 of the sun. The statues have no canopy, their normals shade their far side: with it they went darker past a
  // circle round the viewer, the map's edge, the user's "a circle where statues gain their brightness")
  if (lucy && !params.has('treeshade')) treeFarShadow.value = 1;
  const trees = lucy ? await Promise.all(grown.map(async (t) => (t.later ? { ...(await t.later.coarse), later: t.later, noImpostor: false, ...LUCY_IMPOSTORS } : t))) : grown;
  const buildMs = performance.now() - t0;
  await ui.update(0.77, 'Pressing leaves and bark into texture arrays');

  ui.note('Trees: grown');
  const [barkTex, leafTex] = await Promise.all([arrayTexture(barkLayers, BARK_SIZE), arrayTexture(leafLayers, 1024)]);
  barkTex.colorSpace = leafTex.colorSpace = THREE.SRGBColorSpace;
  leafTex.wrapS = leafTex.wrapT = THREE.ClampToEdgeWrapping;
  ui.note('Pictures: laid');
  const forged = await bark;
  await layBark(renderer, barkTex, forged.texture);
  ui.note(`Bark: forged in ${forged.ms} ms, ${forged.compiled} of them compiling`);

  await ui.update(0.8, (await sceneName) === 'lucy' ? 'Raising the statues' : `Scattering ${TREE_COUNT.toLocaleString()} trees`);
  let ts = performance.now();
  const lap = (label: string): void => {
    ui.note(`${label} (${Math.round(performance.now() - ts)} ms)`);
    ts = performance.now();
  };
  const instances = await planting;
  lap(`Planted ${(instances.a.length / 4).toLocaleString()} trees, bushes and statues in workers, done ${Math.round(plantedMs())} ms in; waited`);
  const covered = forestDensity(instances, density); // (in a worker, while the forest is built)
  canopy.at = (p) => texture(density.texture, p.div(density.extent * 2).add(0.5)).level(float(0)).r.min(1);
  const forest = new NaniteForest(renderer, trees, instances, {
    bark: barkTex,
    leaf: leafTex,
    barkLayerOf: layerLookup(VARIANTS.map((v) => barkTypes.indexOf(v.bark))),
    leafLayerOf: layerLookup(VARIANTS.map((v) => leafTypes.indexOf(v.leaf))),
    alphaToCoverage: samples > 1 && params.get('a2c') !== '0',
    leafDither: samples === 1 && LEAF_DITHER,
  });
  lap('Forest buffers and passes');
  // (Lucy, whenever she's downloaded: her coarse copy first, unless she's in already, then the whole of her)
  for (const t of grown) {
    let whole = false;
    if (!lucy) t.later?.coarse.then((c) => whole || forest.fillType(c));
    t.later?.tree.then((full) => ((whole = true), forest.fillType(full)));
  }
  forest.u.tau.value = Number(params.get('tau') ?? 1);
  forest.u.maxDist.value = fogFar.value; // beyond the fog a tree is invisible: don't even cull its clusters
  forest.u.debug.value = Number(params.get('debug') ?? 0);
  if (params.get('wind') === '0') forest.u.wind.value = 0;
  forest.group.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.castShadow) (o.material as THREE.NodeMaterial).receivedShadowNode = asReceivedShadow(makeFadeShadow(treeFarShadow, undefined, CROWN_BLEED));
  });
  // software-rasterized tiny clusters: shaded per pixel from the visibility buffer, with the same shadows and fog
  forest.group.add(forest.sw.buildResolveMesh({
    fadeShadow: (pos: Vec3) => makeFadeShadow(treeFarShadow, pos, CROWN_BLEED),
    fog: (pos: Vec3, viewZ: Float) => ({ color: fogColour(pos), factor: smoothstep(fogNear, fogFar, viewZ) }),
  }));
  pre.add(forest.group); // (compiling while the ground and the impostors are made)
  // and the culling's compute passes (a dry run; the instance passes' compile is the slowest after the ground's)
  let passes = pre.addComputes(() => {
    forest.update(camera, new THREE.Vector2(1920, 1080), 0, shadowsOn() ? sun.shadow.camera : null);
    forest.rasterize(camera, 1920, 1080);
    const rt = forest.main.retest; // (the occlusion's retests: as slow to compile, and they don't need its depth yet)
    if (rt?.treesPass && rt.clustersPass) renderer.compute([rt.treesPass, rt.clustersPass]);
    const B = forest.main.sets[1]; // (phase 2's cluster pass)
    renderer.compute([B.clampDispatch, B.clusters, B.clampDraw]);
  });
  // the impostors (quads, splats, shadow quads): built and compiled now, against the atlas before it's baked
  // (createAtlas: the bake and the coverage fill it in place)
  // (the Lucy scene has no trees: no tiles for them, and for Lucy STATUE_VIEWS round her)
  const atlas = createAtlas(VARIANTS.length, false, lucy ? VARIANTS.map((v) => (isModel(v) ? STATUE_VIEWS : 0)) : undefined);
  const impostorMesh = forest.buildImpostorMesh(atlas, VARIANTS.map((v) => v.impGain));
  impostorMesh.receiveShadow = true;
  // an impostor looks the map up on its sun side (the neighbours' shadows), its own crown's shade is the average
  // and not the same all over it: less on the side to the sun, more behind, so each crown of a far wood reads by itself
  const crownShade = (): Float => mix(float(0.25), float(0.9), smoothstep(-0.28, 0.72, (normalView as unknown as Vec3).dot(cameraViewMatrix.mul(vec4(forest.u.sunDir, 0)).xyz))).mul(treeFarShadow.mul(2));
  (impostorMesh.material as THREE.NodeMaterial).receivedShadowNode = asReceivedShadow(Fn(([shadow]: [Float]) => {
    const s = crownShade().toVar();
    return makeFadeShadow(s, undefined, CROWN_BLEED)(shadow.mul(mix(float(1), s, farShadowOn)));
  }));
  demo.atlas = atlas; // (for probes: the atlas can be read back and dumped)
  demo.renderer = renderer;
  impostorMesh.visible = params.get('imp') !== '0'; // (debug switch)
  if (params.has('imppx')) forest.u.impostorPx.value = Number(params.get('imppx'));
  forest.group.add(impostorMesh);
  // tiny impostors splatted in compute (src/nanite-lib/gpu/splats.ts), shaded as the impostor material: same shadow and fog
  const splatMesh = forest.splats.build(atlas, {
    shadow: (pos: Vec3) => Fn(([shadow]: [Float]) => {
      const s = crownShade().toVar();
      return makeFadeShadow(s, pos, CROWN_BLEED)(shadow.mul(mix(float(1), s, farShadowOn)));
    }),
    fadeShadow: (pos: Vec3) => makeFadeShadow(treeFarShadow, pos, CROWN_BLEED),
    fog: (pos: Vec3, viewZ: Float) => ({ color: fogColour(pos), factor: smoothstep(fogNear, fogFar, viewZ) }),
  });
  forest.group.add(splatMesh);
  const impostorShadow = forest.buildImpostorShadowMesh(atlas);
  impostorShadow.visible = impostorMesh.visible;
  forest.group.add(impostorShadow);
  pre.add(impostorMesh, splatMesh, impostorShadow);
  const sp = forest.splats;
  passes += pre.addComputes(() => [sp.args, sp.depthPass, sp.idPass].forEach((p) => p && renderer.compute(p)));
  lap('Software rasterizer');
  litter.plant(instances);
  lap('Litter map');
  // grass around the viewer (src/grass.ts)
  const grass = createGrass({

    cover: density, u: forest.u, receivedShadow: asReceivedShadow(makeFadeShadow(groundFar, undefined, CROWN_BLEED)), sunDir, renderer,
    // (thin from the start where the last visit needed the low-end tiers: auto quality's thinning still tests every cell)
    dense: [Infinity, 2, 1.5, 1.5][Math.min(3, rememberedTier(o.params, o.harness))],
  });
  demo.grass = grass;
  scene.add(grass.group);
  scene.add(forest.group);
  pre.add(grass.group);
  passes += pre.addComputes(() => grass.update(camera));
  lap('Grass');

  await ui.update(0.82, 'Baking far-field impostors and the sky');
  pre.apart(() => cubeCam.update(renderer, skyCapture));
  const tb = performance.now();
  pre.apart(() => bakeImpostors(renderer, atlas, trees, {
    bark: barkTex,
    leaf: leafTex,
    barkLayers: VARIANTS.map((v) => barkTypes.indexOf(v.bark)),
    leafLayers: VARIANTS.map((v) => leafTypes.indexOf(v.leaf)),
    leafAlpha: makeLeafAlpha(leafTex, attribute('uv', 'vec2')),
  }, forest.look, Number(params.get('bakepx') ?? forest.u.impostorPx.value))); // (the default switch size, before ?imppx=)
  const bakeMs = performance.now() - tb;
  await impostorCoverage(renderer, atlas, IMPOSTOR_CUT);
  for (const t of [atlas.renderTarget, atlas.normalsTarget]) endDrawing(renderer, t);
  // (?impcovside= / ?impcovtop=: a factor per variant instead of VARIANTS' impCov, to calibrate)
  const covParam = (k: 0 | 1, name: string) => params.get(name)?.split(',').map(Number) ?? VARIANTS.map((v) => v.impCov[k]);
  const [covSide, covTop] = [covParam(0, 'impcovside'), covParam(1, 'impcovtop')];
  forest.impostorsBaked(atlas, VARIANTS.map((_, k): [number, number] => [covSide[k], covTop[k]]));
  forest.splats.enabled.value = forest.splats.wanted && impostorMesh.visible ? 1 : 0;
  ui.note(`Impostor atlas: ${atlas.frames.length} tiles; trees under ${forest.u.impostorPx.value}px tall become 2-triangle quads (bake ${Math.round(bakeMs)} ms, read back ${Math.round(atlas.coverage.ms?.readback ?? 0)} ms, coverage ${Math.round(atlas.coverage.ms?.work ?? 0)} ms)`);
  followLand(renderer, density.texture);
  if (instances.window) followForest(renderer, forest, instances.window, followLitter(forest, litter, instances));
  return { forest, grass, instances, buildMs, covered, passes };
}
