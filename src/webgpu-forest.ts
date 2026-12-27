import { audit } from './nanite-lib/startup-audit.ts';
import { floorPictures } from './ground/floor.ts';
import { touch } from './crew.ts';
import { prepareAtlas } from './squeeze/atlas.ts';
import { squeezeFloor } from './squeeze/floor.ts';
import { stack, scores, format } from './squeeze/encode.ts';
import { followLitter } from './litter-window.ts';
import { watchStems } from './forest/stems.ts';
import { followForest } from './forest-window.ts';
import { canopyNode, followLand, countryPicture } from './ground-map.ts';
// The WebGPU mode's forest (src/webgpu-start.ts): the trees' texture arrays, the NaniteForest with its software
// rasterizer, the impostors (quads, splats, shadow quads) baked and their coverage, and the grass, each material
// handed to the precompile (src/warmup.ts) as soon as it's final.
import { endDrawing, releaseBaked } from './free-memory.ts';
import { lowLeaves } from './sound/foliage.ts';
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraViewMatrix, float, mix, normalView, smoothstep, vec4 } from 'three/tsl';
import { CROWN_BLEED } from './lighting.ts';
import { canopy } from './forest/look.ts';

import { createGrass } from './grass.ts';
import { VARIANTS, type BuiltTree } from './trees.ts';
import { NaniteForest } from './forest/forest.ts';
import { installStemWidth } from './forest/stem-width.ts';
import { makeLeafAlpha, LEAF_DITHER, SOFTWARE } from './nanite-lib/index.ts';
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
import { mark } from './marks.ts';
import { rememberedTier } from './auto-remember.ts';
import { bladesAt } from './low-tiers.ts';
import { strongCard } from './card.ts';
import type { LayerData } from './texture-pixels.ts';
import type { Float, Vec3 } from './types.ts';

installStemWidth(NaniteForest.prototype); // (here, not in stems.ts: that closed a circle of imports, a black page)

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
  samples: number;
  terrain: THREE.Group;
  ground: ReturnType<typeof setupGround>;
  lighting: ReturnType<typeof createLighting>;
  shadowsOn: () => boolean;
  pre: Precompile;
}

/** Copies the forged bark into the page's texture array (same texels, read as sRGB) and has its mipmaps made. */
async function layBark(renderer: THREE.WebGPURenderer, into: THREE.DataArrayTexture, from: GPUTexture): Promise<void> {
  renderer.initTexture(into);
  const { device } = gpuBackend(renderer), enc = device.createCommandEncoder({ label: 'bark' }), size = [BARK_SIZE, BARK_SIZE, 1];
  BARK_LAYERS.forEach((kind, z) => kind !== 'stone' && enc.copyTextureToTexture({ texture: from, origin: [0, 0, z] }, { texture: gpuTexture(renderer, into), origin: [0, 0, z] }, size));
  device.queue.submit([enc.finish()]);
  from.destroy();
  (renderer.backend as unknown as { generateMipmaps(t: THREE.Texture): void }).generateMipmaps(into);
  await device.queue.onSubmittedWorkDone();
}

export async function buildForest(o: ForestSetup) {
  const { renderer, scene, camera, ui, demo, params, TREE_COUNT, terrainSize, barkTypes, leafTypes, t0, plantedMs, barkLayers, bark, leafLayers, planting, growing, samples, terrain, shadowsOn, pre } = o;
  const { cover: density, litter, groundFar } = o.ground;
  const { sun, sunDir, fogNear, fogFar, fogColour, skyCapture, cubeCam, makeFadeShadow, treeFarShadow, farShadowOn } = o.lighting;
  // The colour survey is static. The near map and terrain normals are
  // streamed later via queue.writeTexture and must keep their formats.
  const endCountryTexture = audit?.enter('country texture');
  if (!gpuTexture(renderer, countryPicture) && stack(renderer, countryPicture)) ui.note('Squeezed country');
  endCountryTexture?.();
  const endTreesJoin = audit?.enter('trees join');
  const trees = await growing;
  endTreesJoin?.();
  const buildMs = performance.now() - t0;
  const endPicturesUi = audit?.enter('pictures UI');
  await ui.update(0.77, 'Pressing leaves and bark into texture arrays');
  endPicturesUi?.();

  ui.note('Trees: grown');
  const compress = format(gpuBackend(renderer).device);
  const wood: LayerData[] | undefined = compress ? [] : undefined;
  const leaves: LayerData[] | undefined = compress ? [] : undefined;
  const endPictureArrays = audit?.enter('picture arrays');
  const [barkTex, leafTex] = await Promise.all([arrayTexture(barkLayers, BARK_SIZE, wood), arrayTexture(leafLayers, 1024, leaves)]);
  endPictureArrays?.();
  const endLeafUpload = audit?.enter('leaf upload');
  barkTex.colorSpace = leafTex.colorSpace = THREE.SRGBColorSpace;
  leafTex.wrapS = leafTex.wrapT = THREE.ClampToEdgeWrapping;
  if (stack(renderer, leafTex, { layers: leaves, cutout: true })) ui.note('Squeezed leaves ' + gpuTexture(renderer, leafTex).format);
  ui.note('Pictures: laid');
  endLeafUpload?.();
  const endBarkJoin = audit?.enter('bark join');
  const forged = await bark;
  endBarkJoin?.();
  const endBarkUpload = audit?.enter('bark upload');
  if (!stack(renderer, barkTex, { layers: wood, forged: { texture: forged.texture, skip: BARK_LAYERS.indexOf('stone') } })) {
    await layBark(renderer, barkTex, forged.texture);
  }
  endBarkUpload?.();
  if (params.has('squeezecheck')) {
    const values = await scores();
    if (values.length > leafTypes.length + barkTypes.length) ui.note('PSNR country ' + values.shift());
    ui.note('PSNR leaves ' + values.slice(0, leafTypes.length).join(' '));
    ui.note('PSNR bark ' + values.slice(leafTypes.length).join(' '));
  }
  ui.note(`Bark: forged in ${forged.ms} ms, ${forged.compiled} of them compiling`);

  const endPlantingUi = audit?.enter('planting UI');
  await ui.update(0.8, `Scattering ${TREE_COUNT.toLocaleString()} trees`);
  endPlantingUi?.();
  let ts = performance.now();
  const lap = (label: string): void => {
    ui.note(`${label} (${Math.round(performance.now() - ts)} ms)`);
    ts = performance.now();
  };
  const endPlantingJoin = audit?.enter('planting join');
  const instances = await planting;
  endPlantingJoin?.();
  lap(`Planted ${((instances.packed ?? instances.a).length / 4).toLocaleString()} trees and bushes in workers, done ${Math.round(plantedMs())} ms in; waited`);
  const endDensityLaunch = audit?.enter('density launch');
  const densityReady = forestDensity(instances, density); // (in a worker, while the forest is built)
  canopy.at = (p) => canopyNode(density, p, 0).r.min(1);
  const barkIndex = VARIANTS.map((v) => barkTypes.indexOf(v.bark));
  const leafIndex = VARIANTS.map((v) => leafTypes.indexOf(v.leaf));
  endDensityLaunch?.();
  const endForestBuffers = audit?.enter('forest buffers');
  const forest = new NaniteForest(renderer, trees, instances, {
    bark: barkTex,
    leaf: leafTex,
    barkLayerOf: layerLookup(barkIndex),
    leafLayerOf: layerLookup(leafIndex),
    alphaToCoverage: samples > 1 && params.get('a2c') !== '0',
    leafDither: samples === 1 && LEAF_DITHER,
  });
  endForestBuffers?.();
  const endForestPasses = audit?.enter('forest passes');
  lap('Forest buffers and passes');
  // (Lucy, whenever she's downloaded: her coarse copy first, unless she's in already, then the whole of her)
  for (const t of trees) {
    let whole = false;
    t.later?.coarse.then((c) => whole || forest.fillType(c));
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
  // The first frame is at walking height. Queue the high-altitude
  // rasterizers alongside the detailed floor after reveal.
  const aerial = pre.on && Number(params.get('swalt') ?? params.get('splatalt') ?? 2000) > 10;
  const late = aerial ? forest.leafPrepass.deferAuto() : [];
  if (!SOFTWARE || aerial) {
    forest.sw.idle = true;
    forest.sw.resolveMesh!.visible = false;
  }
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
  const atlas = createAtlas(VARIANTS.length, false);
  const finishAtlas = prepareAtlas(renderer, atlas);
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
  if (!SOFTWARE || aerial) splatMesh.visible = false;
  pre.add(impostorMesh, splatMesh, impostorShadow);
  const sp = forest.splats;
  if (SOFTWARE && !aerial) passes += pre.addComputes(() => [sp.args, sp.depthPass, sp.idPass].forEach((p) => p && renderer.compute(p)));
  endForestPasses?.();
  const endLitter = audit?.enter('litter');
  lap('Software rasterizer');
  // Windowed forests already have a neighbourhood indexer. Mark the
  // initial population as changed so its first low frame builds local buckets.
  if (!instances.window) litter.plant(instances);
  endLitter?.();
  const endGrass = audit?.enter('grass');
  lap('Litter map');
  // grass around the viewer (src/grass.ts)
  const grass = createGrass({
    cover: density, u: forest.u, receivedShadow: asReceivedShadow(makeFadeShadow(groundFar, undefined, CROWN_BLEED)), sunDir, renderer,
    // (thin from the start where the last visit needed the low-end tiers: auto quality's thinning still tests every cell)
    // (not on a strong card: one busy evening left its next visits a thin grass of wedges for good)
    dense: !touch && strongCard() ? Infinity : bladesAt(Math.min(3, rememberedTier(o.params, o.harness)), false, 1.5),
    late: pre.on,
  });
  demo.grass = grass;
  if (!pre.on) scene.add(grass.group);
  scene.add(forest.group);
  endGrass?.();
  lap('Grass');

  const endAtlasUi = audit?.enter('atlas UI');
  await ui.update(0.82, 'Baking far-field impostors and the sky');
  endAtlasUi?.();
  const endSkyCapture = audit?.enter('sky capture');
  pre.apart(() => cubeCam.update(renderer, skyCapture));
  endSkyCapture?.();
  const bakePx = Number(params.get('bakepx') ?? forest.u.impostorPx.value);
  const tb = performance.now();
  const endAtlasBake = audit?.enter('atlas bake');
  pre.apart(() => bakeImpostors(renderer, atlas, trees, {
    bark: barkTex,
    leaf: leafTex,
    barkLayers: barkIndex,
    leafLayers: leafIndex,
    leafAlpha: makeLeafAlpha(leafTex, attribute('uv', 'vec2')),
  }, forest.look, bakePx));
  endAtlasBake?.();
  const bakeMs = performance.now() - tb;
  if (instances.packed) {
    for (const t of trees) if (!t.later) t.low = lowLeaves(t); // (what a walker brushes against)
    releaseBaked(trees);
  }
  const endCoverage = audit?.begin('atlas','coverage total');
  const coverage = impostorCoverage(renderer, atlas, IMPOSTOR_CUT);
  if (endCoverage) coverage.then(() => endCoverage(), () => endCoverage("failed"));
  for (const t of [atlas.renderTarget, atlas.normalsTarget]) endDrawing(renderer, t);
  finishAtlas();
  // (?impcovside= / ?impcovtop=: a factor per variant instead of VARIANTS' impCov, to calibrate)
  const covParam = (k: 0 | 1, name: string) => params.get(name)?.split(',').map(Number) ?? VARIANTS.map((v) => v.impCov[k]);
  const [covSide, covTop] = [covParam(0, 'impcovside'), covParam(1, 'impcovtop')];
  forest.impostorsBaked(atlas, VARIANTS.map((_, k): [number, number] => [covSide[k], covTop[k]]));
  forest.splats.enabled.value = forest.splats.wanted && impostorMesh.visible ? 1 : 0;
  // Frame sizes are final at bake. Only the first draw needs the
  // coverage scales, so let the remaining shader builds overlap readback.
  const covered = Promise.all([densityReady, coverage.then(() => {
    ui.note(`Impostor atlas: ${atlas.frames.length} tiles; baked at ${bakePx}px (bake ${Math.round(bakeMs)} ms, read back ${Math.round(atlas.coverage.ms?.readback ?? 0)} ms, coverage ${Math.round(atlas.coverage.ms?.work ?? 0)} ms)`);
  })]);
  followLand(renderer, density.texture);
  watchStems(forest);
  if (instances.window) {
    const changed = followLitter(forest, litter, instances);
    changed(camera.position.x, camera.position.z);
    followForest(renderer, forest, instances.window, changed);
  }
  /** The first frame is out: the grass's shaders, then the grass itself. */
  const sow = async (): Promise<void> => {
    if (!pre.on) return;
    // One pass at a time on a phone, two elsewhere: each holds up to a hundred megabytes while it is written, and all at once were a gigabyte.
    const left = [...grass.passes], some = async (): Promise<void> => { for (let p = left.shift(); p; p = left.shift()) await renderer.compileComputeAsync(p); };
    await Promise.all([pre.after(grass.group), some(), touch ? null : some()]);
    scene.add(grass.group);
    grass.plant(o.harness);
    mark('grass_at');
  };
  const afterReveal = async (floor: THREE.Mesh) => {
    const maps = floorPictures.get(o.ground.floor);
    if (maps && format(gpuBackend(renderer).device)) {
      await maps.ready;
      squeezeFloor(renderer, maps);
      if (params.has('squeezecheck')) ui.note('PSNR floor ' + await scores());
    }
    if (!aerial) return pre.after(floor);
    const sw = forest.sw;
    // Use detached meshes. The altitude switch owns the real meshes' visibility.
    const copies = [...(SOFTWARE ? [sw.resolveMesh!, splatMesh] : []), ...late].map((m) => {
      const proxy = new THREE.Mesh(m.geometry, m.material);
      proxy.receiveShadow = m.receiveShadow;
      proxy.frustumCulled = false;
      return proxy;
    });
    const jobs = (SOFTWARE ? [sw.args, sw.clear, sw.depthPass, sw.idPass, sp.args, sp.depthPass, sp.idPass] : [])
      .map((pass) => pass && renderer.compileComputeAsync(pass));
    return Promise.all([pre.after(floor, ...copies), ...jobs]).finally(() => forest.leafPrepass.resumeAuto());
  };
  return { forest, grass, instances, buildMs, covered, passes, sow, afterReveal };
}
