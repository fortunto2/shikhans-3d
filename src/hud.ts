import { T } from './text.ts';
const N = T.numbers;
// The on-screen numbers: the performance panel (src/perf-panel.js; click copies a report) and the text HUD under it
// (scene counters, quality, toggles). The harness keeps the old first HUD line instead of the panel: it times
// frames itself and reads them from there in screenshots.
import * as THREE from 'three/webgpu';
import { heightAt } from './terrain.ts';
import { PerfPanel, short } from './perf-panel.ts';
import type { FlyControls } from './controls.ts';
import type { NaniteForest } from './forest/forest.ts';
import type { TAA } from './taa.ts';

/** The auto-quality controller's state (src/main.ts). */
export interface AutoQuality {
  /** A GPU that starts near full quality (an Apple desktop's). */
  strong?: boolean;
  phone?: boolean; // (an Apple phone or tablet: starts at tier 3, real shadows and the whole ground from the first frame)
  on: boolean;
  budget: number; // GPU ms
  share?: number; // of a picture's time on this display (0.8)
  maxTau: number;
  remember?: string; // (the storage key for where auto quality settled; unset: it starts at full quality every time)
  holding?: boolean; // (Profile GPU: off, but the low-end tiers stay)
  away?: boolean; // (an ancient world is drawn: its cheap frames say nothing about the valley's, nothing is learned or changed)
  tuning?: boolean; // (a probe set its own budget: it stays)
  prepassWait?: string; // (why the leaf prepass trial isn't running now: src/prepass-trial.ts, for --probe=gpuqueue)
  tier?: number; // past its limit: what has been given up (src/auto-quality.ts)
  minTau?: number; // the finest tau it goes to (1): past that, room in the budget stays unspent (src/webgpu-start.ts)
  scale: number; // resolution scale (of the base pixel ratio)
  gpuMs: number;
  queueMs?: number; // eased: from a frame's submit to its GPU work done (src/webgpu-start.ts's loop)
  queueLog?: number[]; // the last 3000 of them (--probe=gpuqueue)
  queueCount?: number; // how many frames have been done (the log keeps only 3000: --probe=gpuqueue's fps, which read 50 over 60 s)
  renderMs?: number;
  computeMs?: number;
  frameMs?: number; // eased frame time
  mainMs?: number; // eased: the page's own main-thread time per frame (src/webgpu-start.ts's loop)
  underRead?: number; // how much the GPU timers under-read the frames, learned when they fell behind (src/auto-quality.ts)
  behindMs?: number;
  steer?: number[]; // what the last step went by: GPU timers' median, frames behind, submit to done (ms; src/auto-quality.ts) // the GPU cost auto quality took from the frame rate when frames fell behind the display (src/auto-quality.ts)
  busy: boolean;
  busySince?: number; // (when the pending timestamp readback started)
  onSample?: (renderMs: number, computeMs: number) => void; // each raw timestamp sample (src/profile.ts)
  trials?: string[]; // its tier changes and the resolution steps tried, what they saved (src/auto-quality.ts; the report; the harness's autoTest)
  forget?: () => void; // drops the controller's resolution trial state and holds (the harness, between views; a prepass trial's change)
}

export interface HudContext {
  renderer: THREE.WebGPURenderer;
  camera: THREE.PerspectiveCamera;
  controls: FlyControls;
  forest: NaniteForest;
  taa: TAA;
  auto: AutoQuality;
  size: THREE.Vector2; // the scene's pixels
  output: THREE.Vector2; // the canvas's (the TAA upscales to it)
  taaSize?: THREE.Vector2; // the TAA history's (under the output's, past auto quality's tier 1: the output pass upscales it)
  samples: number;
  adapterName: string;
  harness: boolean;
  shadowsOn(): boolean;
}

type ForestStats = Awaited<ReturnType<NaniteForest['readStats']>>;

export function createHud(ctx: HudContext) {
  const { camera, controls, forest, taa, auto, size, samples } = ctx;
  const el = document.getElementById('hud')!; // (index.html)
  let frames = 0, acc = 0, last = performance.now(), fps = 0, ms = 0, shadowTris = 0;
  let gs: ForestStats | null = null;
  let widest = 0;
  const millions = (n: number): string => `${+(n / 1e6).toFixed(2)}M`;
  const agl = () => camera.position.y - heightAt(camera.position.x, camera.position.z);

  const perf = ctx.harness ? null : new PerfPanel(() => ({
    gpu: { render: auto.renderMs ?? 0, compute: auto.computeMs ?? 0, total: auto.gpuMs, budget: auto.budget, queue: auto.queueMs },
    quality: { steps: auto.trials, tau: forest.u.tau.value, auto: auto.on, scale: auto.scale, limited: auto.on && forest.u.tau.value >= auto.maxTau && auto.scale <= 0.5, shadows: ctx.shadowsOn(), guard: forest.mainGuard.scale, tier: auto.tier ?? 0 },
    resolution: { width: size.x, height: size.y, outWidth: ctx.output.x, outHeight: ctx.output.y, taaWidth: ctx.taaSize?.x, taaHeight: ctx.taaSize?.y, msaa: samples, taa: taa.enabled },
    scene: gs && {
      trees: gs.instances + gs.impostors, total: forest.treeCount, bushes: forest.bushCount, statues: forest.statueCount, impostors: gs.impostors,
      clusters: gs.barkClusters + gs.leafClusters, swClusters: gs.swClusters ?? 0,
      tris: gs.barkTris + gs.leafTris, swTris: gs.swTris ?? 0, impostorTris: gs.impostors * 2, shadowTris,
    },
    camera: {
      x: camera.position.x, z: camera.position.z, agl: agl(), zoom: controls.zoom,
      yaw: THREE.MathUtils.radToDeg(controls.yaw), pitch: THREE.MathUtils.radToDeg(controls.pitch),
    },
    adapter: ctx.adapterName,
  }));

  async function update(): Promise<void> {
    gs = await forest.readStats();
    // (the shadow map's casters: on a phone they cost more than the view itself)
    const sh = ctx.shadowsOn() && forest.shadowActive ? await forest.readStats(forest.shadow) : null;
    shadowTris = sh ? sh.barkTris + sh.leafTris + sh.impostors * 2 : 0;
    const tris = gs.barkTris + gs.leafTris;
    const rows = [
      ...(perf ? [] : [[N.fps, `${fps.toFixed(0)}   ${ms.toFixed(2)} ${N.ms}   gpu ${auto.gpuMs.toFixed(2)} ${N.ms}`]]),
      // (short lines: the panel is as wide as the longest; the user: "wasting space")
      [N.plants, `${(gs.instances + gs.impostors).toLocaleString()} ${N.shown} · ${gs.impostors.toLocaleString()} ${N.impostors}`],
      [N.forest, `${millions(forest.treeCount)} ${N.trees} + ${millions(forest.bushCount)} ${N.bushes}`],
      [N.altitude, `${Math.round(agl())} ${T.m} · ${Math.round(controls.velocity.length())} ${N.speed}`],
      [N.clusters, `${(gs.barkClusters + gs.leafClusters + (gs.swClusters ?? 0)).toLocaleString()} (${gs.barkClusters.toLocaleString()} ${N.bark} · ${(gs.swClusters ?? 0).toLocaleString()} ${N.software})`],
      // Count hardware and software clusters plus two triangles per impostor.
      [N.triangles, `${short(tris + (gs.swTris ?? 0) + gs.impostors * 2)} = ${short(tris)} ${N.hw} + ${short(gs.swTris ?? 0)} ${N.sw} + ${short(gs.impostors * 2)} ${N.impostors}`],
      [N.error, `${forest.u.tau.value.toFixed(2)} ${N.px} ${auto.on ? `${T.auto} · ${auto.budget} ${N.ms}` : N.manual}${forest.frozen ? ' · ' + N.frozen : ''}`],
      [N.debug, `${N.modes[forest.u.debug.value]} · ${N.shadows} ${ctx.shadowsOn() ? N.on : N.off} · taa ${taa.enabled ? N.on : N.off} · ${N.prepass} ${forest.leafPrepass.on ? N.on : N.off}`],
    ];
    // (labels in the accent colour, numbers bright: the performance panel's style)
    el.innerHTML = rows.map(([k, v]) => `<i>${k.toUpperCase()}</i>${v.replace(/\d[\d,]*(?:\.\d+)?/g, '<b>$&</b>')}`).join('\n');
    // it only ever grows (numbers changing width moved its left edge: layout shift)
    widest = Math.max(widest, el.offsetWidth);
    el.style.minWidth = `${widest}px`;
  }

  return {
    update,
    /** Per displayed frame. */
    frame(now: number, dt: number): void {
      perf?.frame(now);
      frames++;
      acc += dt;
      if (now - last > 500) {
        fps = frames / acc;
        ms = (acc / frames) * 1000;
        frames = 0;
        acc = 0;
        last = now;
        if (document.body.classList.contains('stats')) update();
      }
    },
    /** The harness's benchmark result, shown in the screenshots' HUD line. */
    setBenchMs(m: number): void {
      ms = m;
      fps = 1000 / m;
    },
    perf,
  };
}
