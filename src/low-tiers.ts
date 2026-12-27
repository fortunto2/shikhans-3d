// What each low-end tier of auto quality (src/auto-quality.ts) switches: 1-3 coarser and smaller, 4 the lite tier, 5 it with
// the plain ground, which a first visit on a 60-80 Hz display starts at (the AMD PC's reference: a Ryzen 7 5825U's Vega 8 at a 1280x585 CSS window, DPR 3).
import { impMinPx, MIN_PX } from './nanite-lib/index.ts';
import { plainGround } from './terrain.ts';
import { reliefSteps } from './ground/relief.ts';
import { closeSteps, closeSun } from './ground/close-stone.ts';
import { touch } from './crew.ts';

const TOUCH = touch;

/** Blades a square metre at a tier (Infinity: all). Fewer blades are drawn wider: at 2 a steep slope ten metres off stood in triangles. A strong card
 * is slow only for what else runs beside it, and its grass costs tenths of a millisecond: it keeps the thin blades (Rustam's Mac, 26 Dec 2026). */
export const bladesAt = (tier: number, strong: boolean, third: number): number =>
  tier >= 5 ? 0.8 : tier >= 4 ? 1.1 : tier >= 3 ? (strong ? 3 : third) : tier >= 2 ? (TOUCH ? 6 : strong ? 4 : 1.5) : tier >= 1 ? (TOUCH ? 7 : strong ? 5 : 2) : Infinity;

interface TierParts {
  strong: boolean;
  params: URLSearchParams;
  forest: { u: { impostorPx: { value: number } }; shadowTauScale: number };
  grass: { thin(density: number): void };
  res: () => { capOutput(c: number): void; capRatio(c: number): void; capMipBias(c: number): void };
  lighting: { forceFarShadow(on: boolean): void; scaleShadowMap(s: number): void };
  /** (built after the tiers' callback, as `res`: read when a tier is set) */
  rays: () => { enabled: boolean };
  taa: () => { u: { taps5: { value: number } } };
}

/** The tier callback auto quality calls on every tier change. */
export function createTierSwitches({ strong, params, forest, grass, res, lighting, rays, taa }: TierParts): (tier: number) => void {
  // (?outratio=) From tier 1 the output stays within this many pixels per scene pixel, along each axis: an AMD iGPU on a DPR 3
  // screen upscaled 960x439 to 3840x1755, 4x, and its TAA and output passes were ~26 of its 44 ms. Past 2x a TAA at 18 fps
  // can't fill the output's pixels anyway (each gets a near sample every ratio^2 frames)
  const OUT_RATIO = Number(params.get('outratio') ?? 2);
  // (?outtier2=) the cap on the output's pixel ratio from tier 2: FullHD at the AMD PC's window (the user asked for it; 1 per
  // CSS px, 1280x585 stretched 3x, read "blurry"). A 1920x877 output costs that PC ~1.7 ms of GPU timers over 1280x585
  const OUT_TIER2 = Number(params.get('outtier2') ?? 1.5);
  // (?miptier=) the mip bias cap from tier 1: textures half a mip level finer than the scene's pixels at most, not log2 of the
  // upscale: on the AMD PC the finer mips were most of the cost of upscaling, and at 0.5 the image looks the same
  const MIP_TIER = Number(params.get('miptier') ?? 0.5);
  // (tier 3 keeps real shadows from a quarter-size map, down to 256: the average far shadow it used to switch to made the
  // forest flat and evenly lit, "no quality" (the user on the AMD PC). There 256 cost +0.3..0.5 ms, 512 +0.8..1.1, and
  // looked nearly alike: softer dapples. ?farshadowtier=3: the old)
  const FAR_SHADOW_TIER = Number(params.get('farshadowtier') ?? Infinity);
  const CLOSE_STEPS = closeSteps.value, CLOSE_SUN = closeSun.value;
  const RELIEF_STEPS = reliefSteps.value; // (its own: ?relief=, 0 on touch)
  const GRASS_TIER3 = Number(params.get('grasstier3') ?? (TOUCH ? 5 : 1.5)); // (blades per m² at tier 3)
  // the lite tier (4): what was left at the spawn on the AMD PC at a FullHD output, GPU timers 17.7 -> ~12 ms at 1357x620
  // (the plain ground ~1.7, grass and god rays ~1.2, impostors from 4x the size ~0-4 over the canopy, no finer mips ~1)
  const IMP_LITE = Number(params.get('implite') ?? 4), impPxBase = forest.u.impostorPx.value;
  const liteOff = { rays: false };
  const MID = Math.min(IMP_LITE, 60 / impPxBase);
  const TAPS = params.get('taataps'); // (5: the cross)
  // (?liteground=plain: the plain ground near the camera too at tier 4; else the detailed floor without its relief, and the plain
  // ground from tier 5: the last 0.6-0.8 ms at the AMD PC's spawn, 57.6 -> 60 fps)
  const LITE_PLAIN = params.get('liteground') === 'plain';
  return (tier) => {
    // (-1, a strong card with room to spare: real trees further out, a shadow map of twice the side)
    impMinPx.value = tier >= 2 ? 6 : tier >= 1 ? 4 : MIN_PX;
    // (never none: a steppe without grass is a lawn. The far blades go first, the ones at the feet stay)
    grass.thin(bladesAt(tier, strong, GRASS_TIER3));
    const rs = res();
    // (a phone's canvas and history keep one size on every tier: each step dropped the history and the whole picture jumped, five times in
    // the first ten seconds, forest/blink.py; 1.5 reads blurred on a screen that dense and close)
    rs.capOutput(TOUCH && tier < 4 ? (tier >= 1 ? 2 : Infinity) : tier >= 2 ? OUT_TIER2 : Infinity);
    rs.capRatio(tier >= 1 && !TOUCH ? OUT_RATIO : Infinity);
    rs.capMipBias(tier >= 4 ? 0 : tier >= 1 ? MIP_TIER : Infinity);
    plainGround.on = tier >= 5 || (tier >= 4 && LITE_PLAIN) || params.get('plainground') === '1';
    // (from tier 1 trees under ~60 px are pictures: over the wood 38 ms -> 22 at 2160x1350 on an M5, hardly seen)
    forest.u.impostorPx.value = impPxBase * (tier >= 4 ? IMP_LITE : tier >= 1 ? MID : tier < 0 ? 0.6 : 1);
    // (hidden by the tier, shown again by it: a switch the menu turned off stays off)
    const r = rays();
    if (tier >= 4 && r.enabled) (r.enabled = false), (liteOff.rays = true);
    else if (tier < 4 && liteOff.rays) (r.enabled = true), (liteOff.rays = false);
    // (the TAA's neighbourhood over the cross only with ?taataps=5: it saved ~0.2-0.5 ms at a FullHD output on the AMD PC, and the far
    // trees flickered twice as much turning, `--dolly --step=0 --turn=0.02` at tier 5: 4688 / 6193 events vs 2344 / 3707, the
    // user's "flickers in the back")
    taa().u.taps5.value = TAPS === '5' ? 1 : 0;
    lighting.forceFarShadow(tier >= FAR_SHADOW_TIER);
    lighting.scaleShadowMap(tier >= 4 ? 0.25 : tier >= 2 ? 0.5 : tier < 0 ? 2 : 1);
    forest.shadowTauScale = tier >= 4 ? 3 : tier >= 2 ? 2 : 1; // (casters as coarse as the map: src/nanite-lib/gpu/renderer.ts)
    // (the floor's parallax relief in 8 steps, not 32: 2.2 of 39 ms on the AMD PC at 1080p; it only shows up close)
    closeSteps.value = tier >= 4 ? 0 : Math.min(CLOSE_STEPS, tier >= 3 ? 6 : tier >= 2 ? 10 : tier >= 1 ? 16 : 32);
    closeSun.value = tier >= 4 ? 0 : Math.min(CLOSE_SUN, tier >= 2 ? 4 : tier >= 1 ? 6 : 12);
    reliefSteps.value = tier >= 4 ? 0 : tier >= 1 ? Math.min(RELIEF_STEPS, 8) : RELIEF_STEPS;
  };
}
