import { eyeShade } from './light/wood.ts';
import { resolveEdges } from './sea/edge.ts';
import { pastFrame } from './sea/frame.ts';
import { createBugs } from './life/bugs.ts';
import { fauna } from './life/index.ts';
import { room } from './room/main.ts';
import { canopy, glare, lee } from './light/film.ts';
import { Lee } from './light/lee.ts';
import { followWind } from './wind/shelter.ts';
import { updateWind } from './wind/field.ts';
import { cycle, day, leafBounce, localHour, sunPath } from './sky/hours.ts';
import { airTime } from './sky/mist.ts';
// The WebGPU mode's frame (src/webgpu-start.ts): the camera kept over the world, what follows it (clouds, grass,
// litter, the overlays, fog, the shadow map), the culling, then the scene in two phases (the trees visible last frame,
// then occlusion and the rest), god rays, the TAA resolve and the output.
import * as THREE from 'three/webgpu';
import type { mrt } from 'three/tsl';
import { heightAt, terrainForAltitude } from './terrain.ts';
import { coverAt } from './valley.ts';
import { PHASE2_LAYER } from './nanite-lib/index.ts';
import { partLimbs } from './forest/stems.ts';
import { leafSight, LEAF_GLOW, mipBias } from './nanite-lib/index.ts';
import { viewerPos, detailPos, detailShift } from './planet.ts';
import { MAX_ALTITUDE, forestRadius } from './placement.ts';
import type { NaniteForest } from './forest/forest.ts';
import { rideSounds } from './ride/sound.ts';
import type { FlyControls } from './controls.ts';
import type { TouchControls } from './touch.ts';
import { fleckDrift, type createLighting } from './lighting.ts';
import type { createClouds } from './clouds.ts';
import type { createGrass } from './grass.ts';
import type { Stones } from './ground/stones.ts';
import type { setupGround } from './ground/setup.ts';
import { sign } from './ride/akbuzat/sign.ts';
import type { createWaypoint } from './waypoint.ts';
import type { createCompass } from './compass.ts';
import type { createMusic } from './music.ts';
import type { createResolution } from './resolution.ts';
import type { TAA } from './taa.ts';
import type { GodRays } from './godrays.ts';
import type { DemoState } from './harness-api.ts';

const params = new URLSearchParams(location.search);
const SPLAT_ALTITUDE = Number(params.get('splatalt') ?? 2000); // m above the ground: impostors splatted (src/nanite-lib/gpu/splats.ts)
// the software rasterizer from this high up (m above the ground; ?swalt=0: everywhere): with the splats only, which
// are drawn into its buffer. Its clusters no longer pay anywhere (issue #8: in-page, 1080p High, it cost 0.06-0.73 ms
// from `canopy` to `overview`, 0.04-0.29 zoomed 5x; the splats saved 0.2-0.4 from 2 km up)
const SW_ALTITUDE = Number(params.get('swalt') ?? SPLAT_ALTITUDE);
// occlusion culling below this (m above the ground; ?occalt=): 260 m up it cost 0.24 ms, 8.8 km up 0.4, a phone 9%
const OCC_ALTITUDE = Number(params.get('occalt') ?? 150);

export interface FrameContext {
  chapter?: boolean; // Scripted camera replaces walking and multiplayer input.
  brush?: (dt: number, p: THREE.Vector3, active: boolean) => void;
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: FlyControls;
  touch: TouchControls | null;
  demo: DemoState;
  TREE_COUNT: number;
  terrain: THREE.Group;
  forest: NaniteForest;
  clouds: ReturnType<typeof createClouds>;
  grass: ReturnType<typeof createGrass>;
  stones: Stones;
  litter: ReturnType<typeof setupGround>['litter'];
  lighting: ReturnType<typeof createLighting>;
  waypoint: ReturnType<typeof createWaypoint>;
  compass: ReturnType<typeof createCompass>;
  music: ReturnType<typeof createMusic>;
  res: ReturnType<typeof createResolution>;
  size: THREE.Vector2;
  sceneRT: THREE.RenderTarget;
  sceneMRT: ReturnType<typeof mrt>;
  taa: TAA;
  rays: GodRays;
  auto: { tier?: number };
  output: THREE.RenderPipeline;
  typeMasks: (on: boolean) => void;
  fitToWindow: () => void;
  shadowsOn: () => boolean;
  /** Builds the shaders of something that comes in later, between frames. */
  prepare: (o: THREE.Object3D) => Promise<void>;
}

/** How far the eye opens in the wood's shade. */
const EYE = Number(new URLSearchParams(location.search).get('eye') ?? 1.8);

/** The frame function: `frame(dt)` advances the world by dt seconds and draws it. */
export function createFrame(c: FrameContext): (dt: number) => void {
  const beam = sign(c.controls);
  const { renderer, scene, camera, controls, touch, demo, TREE_COUNT, terrain, forest, clouds, grass, stones, litter, waypoint, compass, music, res, size, sceneRT, sceneMRT, taa, rays, output, typeMasks, fitToWindow, shadowsOn } = c;
  const { sun, fogNear, fogFar, follow, fitShadowMap, shadowFarOnly } = c.lighting;
  // Refresh the fog and reflection capture only when the slider actually moves.
  const ahead = new THREE.Vector3();
  const capturedSun = c.lighting.sunDir.clone();
  const lees = new Lee();
  let time = 0;
  const valley = c.chapter ? null : room(controls, scene, music, c.prepare), together = valley?.frame;
  const sounds = rideSounds(controls,music);
  const bugs = createBugs(c);
  const animals = fauna(c);
  let spatial:ReturnType<typeof resolveEdges>|undefined;
  const past=c.chapter ? null : pastFrame(controls,(world,eye)=>{
    spatial??=resolveEdges(renderer,sceneRT);
    renderer.setRenderTarget(sceneRT);
    renderer.setMRT(sceneMRT);
    eye.layers.set(0);
    renderer.render(world,eye);
    renderer.setRenderTarget(null);
    renderer.setMRT(null);
    spatial.render();
    taa.reset=true;
  },c.prepare);
  return function frame(dt: number): void {
    fitToWindow();
    time += dt;
    airTime.value = time;
    updateWind(time, localHour.value, forest.u.wind.value);
    // Slide the sun-space pattern with the same gust frequencies as the canopy.
    const sway = forest.u.wind.value * THREE.MathUtils.smoothstep(c.lighting.sunDir.y, 0.32, 0.75);
    fleckDrift.value.set(0.12 * Math.sin(1.1*time) + 0.04 * Math.sin(2.97*time), 0.05 * Math.cos(1.1*time)).multiplyScalar(sway);
    touch?.update();
    if (past?.(dt, time)) {
      // (the eye is out of the wood; the others hear where one went)
      renderer.toneMappingExposure = 0.98 * cycle.exposure;
      if (demo.ready) valley?.away(dt);
      return;
    }
    if (together) {
      if (controls.flight) controls.flight.update();
      else controls.update(dt);
      if (demo.ready) together(dt);
      partLimbs(camera.position,controls.eye,controls.walking);
      if (!controls.flight) controls.follow(dt);
    }
    if (controls.cut) {
      controls.cut = false;
      taa.reset = true;
    }
    leafSight.value.copy(c.chapter ? camera.position : controls.sight);
    followWind(camera.position.x, camera.position.z);
    sounds(dt);
    const mode = controls.rides?.state?.manner;
    c.brush?.(dt, camera.position, demo.ready && music.on && (controls.walking || mode === 'bike' || mode === 'horse'));
    animals(dt);
    // stay above the ground
    const gy = heightAt(camera.position.x, camera.position.z) + 0.6;
    if (camera.position.y < gy) camera.position.y = gy;
    // stay over the world: below the edge of space, and over the forest's land
    camera.position.y = Math.min(camera.position.y, MAX_ALTITUDE);
    const lim = forestRadius(TREE_COUNT) * 2;
    camera.position.x = THREE.MathUtils.clamp(camera.position.x, -lim, lim);
    camera.position.z = THREE.MathUtils.clamp(camera.position.z, -lim, lim);
    viewerPos.value.copy(camera.position);
    detailPos.value.copy(camera.position).add(detailShift);
    rays.rich = !touch && (c.auto.tier ?? 0) < 3 && forest.u.debug.value === 0;
    clouds.update(time, camera, rays.rich, scene, coverAt(camera.position.x, camera.position.z, 0) * THREE.MathUtils.smoothstep(18 - camera.position.y + gy, 0, 12));
    // the eye opens in the wood's shade and closes on the meadow, over about a second
    const cx = camera.position.x, cz = camera.position.z;
    let shade = 0;
    for (const [i, j] of [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]]) shade += Math.min(1, coverAt(cx + i, cz + j, 0) / 9) / 5;
    shade *= Math.max(0, 1 - Math.max(0, camera.position.y - gy - 8) / 10);
    shade = eyeShade(shade, sunPath.value.y);
    canopy.value += (shade - canopy.value) * (demo.ready ? 1 - Math.exp(-dt) : 1);
    // (and in the shade of a hill, for as long as one is near its ground)
    const hidden = lees.update(camera.position, camera.getWorldDirection(ahead), sunPath.value, heightAt) * (1 - THREE.MathUtils.smoothstep(camera.position.y - gy, 60, 220)) * day.value;
    lee.value += (hidden - lee.value) * (demo.ready ? 1 - Math.exp(-dt * 0.9) : 1);
    const want = (0.98 + EYE * shade * shade) * cycle.exposure;
    renderer.toneMappingExposure += (want - renderer.toneMappingExposure) * (demo.ready ? 1 - Math.exp(-dt * (want > renderer.toneMappingExposure ? 0.85 : 1.45)) : 1);
    // A low sun in the frame: a phone held upright is half sky, a wide window a third.
    const facing = THREE.MathUtils.smoothstep(camera.getWorldDirection(ahead).dot(sunPath.value), 0.1, 0.85), low = 1 - THREE.MathUtils.smoothstep(sunPath.value.y, 0.25, 0.5);
    const held = facing * low * day.value * THREE.MathUtils.clamp(1.35 - 0.55 * camera.aspect, 0.4, 1);
    glare.value += (held - glare.value) * (demo.ready ? 1 - Math.exp(-dt * 1.45) : 1);
    grass.update(camera);
    bugs(time, camera.position.y - gy);
    stones.update(camera.position);
    litter.update(camera.position, camera.position.y - heightAt(camera.position.x, camera.position.z));
    camera.updateMatrixWorld();
    waypoint.update(camera);
    beam();
    compass.update(camera);
    taa.jitter(camera, size.x, size.y); // (this frame's sub-pixel offset, before anything is culled or drawn)
    LEAF_GLOW.value = leafBounce();
    mipBias.value = taa.enabled ? res.mipBias() : 0; // (textures for the output's pixels: the TAA upscales)

    // view distance: the higher you fly, the further you see (fog thins), up to just inside the terrain's edge
    const altitude = Math.max(0, camera.position.y - gy);
    music.setAltitude(altitude); // (birdsong: fades out as you climb)
    terrain.userData.update(camera);
    terrainForAltitude(terrain, altitude); // (coarser ground from high up)
    // the software rasterizer only from SW_ALTITUDE up (down to 70% of it: no flipping at one height; see sw.idle)
    if (SW_ALTITUDE > 0) forest.sw.idle = altitude < (forest.sw.idle ? SW_ALTITUDE : SW_ALTITUDE * 0.7);
    forest.splats.idle = altitude < (forest.splats.idle ? SPLAT_ALTITUDE : SPLAT_ALTITUDE * 0.7); // (likewise)
    // occlusion culling only up to OCC_ALTITUDE (to 130% of it): from above little hides anything and its passes cost
    forest.u.occlusion.value = forest.occlusionOn && altitude < OCC_ALTITUDE * (forest.u.occlusion.value ? 1.3 : 1) ? 1 : 0;
    fogFar.value = Math.min(90000, 38000 + altitude * 14); // (the hills stand 5 to 21 km apart and see each other on a clear evening)
    fogNear.value = Math.min(9000, 150 + altitude * 1.5);
    typeMasks(forest.u.debug.value === 4); // (debug 4: src/type-masks.ts)
    forest.u.maxDist.value = 26000; // (the far woods: the last hill stands 21 km from the first)

    fitShadowMap(size.x * size.y); // (before follow: it snaps the map to its texels)
    follow(camera, gy, demo.shadowShift);
    if (!capturedSun.equals(c.lighting.sunDir)) {
      capturedSun.copy(c.lighting.sunDir);
      c.lighting.cubeCam.update(renderer, c.lighting.skyCapture);
    }
    // (from high up the average shadow everywhere, no shadow pass: lighting.ts FAR_TEXEL)
    const castShadows = shadowFarOnly() ? false : shadowsOn();
    sun.shadow.autoUpdate = castShadows;

    forest.shadowLodHeight = Math.round(window.innerHeight * res.basePR); // (the scene's height at scale 1, renderer.ts)
    forest.update(camera, size, time, castShadows ? sun.shadow.camera : null);
    // phase 1: terrain, sky and the trees visible last frame (+ the shadow map)
    renderer.setRenderTarget(sceneRT);
    renderer.setMRT(sceneMRT);
    camera.layers.set(0);
    renderer.render(scene, camera);
    // phase 2: HZB from that depth, cull the rest and the impostors against it, draw what's visible (+ the clouds)
    forest.occlusion(camera, size.x, size.y);
    forest.rasterize(camera, size.x, size.y); // (the tiny clusters both phases listed, into the visibility buffer)
    const autoClear = renderer.autoClear, shadowAuto = sun.shadow.autoUpdate;
    renderer.autoClear = false;
    sun.shadow.autoUpdate = false;
    camera.layers.set(PHASE2_LAYER);
    renderer.render(scene, camera);
    camera.layers.set(0);
    sun.shadow.autoUpdate = shadowAuto;
    renderer.autoClear = autoClear;
    renderer.setMRT(null);
    rays.render(camera, size.x, size.y);
    taa.resolve(camera, camera.position);
    renderer.setRenderTarget(null);
    output.render();
    controls.flight?.drawn();
  };
}
