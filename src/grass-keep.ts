import { fieldAt, flowerShare } from './fields/atlas.ts';
import { cropStand } from './fields/crops.ts';
import { cellHash, CLUMP, clumpOf, isRep, leafOf, type KeepRing } from './ground/blade-grid.ts';
export { isRep, ringCapacity, screePocket, type KeepRing } from './ground/blade-grid.ts';
import { emitHerb } from './ground/herb.ts';
import { gpuOnly } from './nanite-lib/gpu/gpu-only.ts';
import { verge } from './road.ts';
import { trampled } from './lake/ford.ts';
import { rushes } from './lake/reeds.ts';
import { cutGullies } from './ground/rib-mask.ts';
import { openGround } from './village/grass.ts';
// The grass's keep test, in compute: one thread per cell of each ring's tiles in view decides whether its blade is
// drawn (density from the canopy cover, the slope and patch noise, tufts, the rings' cross-fade and morph, behind the
// camera) and appends the kept ones with what the vertex shader needs (root, height, width, lean, bend, colour) to the
// ring's list; the ring is one indirect draw of that many blades. It was all in the vertex shader, with every cell's
// blade drawn and the dropped ones collapsed onto their root: the vertex invocations cost, kept or not (x4 the blades
// +0.3-0.5 ms on the dev GPU, the same on the forest floor where nearly every blade is dropped).
import { packFunction } from './wind/pack.ts';
import type { ForestUniforms } from './forest/look.ts';
import * as THREE from 'three/webgpu';
import {
  Fn, If, instanceIndex, uniform, uniformArray, storage, float, vec2, vec3, vec4, int, uint, uvec4, hash, sin,
  cos, mix, clamp, smoothstep, select, sqrt, atomicAdd, atomicStore, atomicLoad,
} from 'three/tsl';
import { minU } from './nanite-lib/index.ts';
import { curve, detailPos } from './planet.ts';
import { noiseAt } from './noise-map.ts';
import { standAt } from './meadow/stands.ts';
import { colonyAt } from './bloom.ts';
import { channel } from './river/map.ts';
import { canopyNode, groundNode, reliefNode, normalNode, steepness } from './ground-map.ts';
import { fallenAt, season } from './autumn.ts';
import { meadowColourAt } from './terrain.ts';
import { rootable } from './ground/stone.ts';
import { floatAsUint, packHalf } from './three-gaps.ts';
import type { Bool, Float, Uint, Vec2, Vec3, Vec4 } from './types.ts';
import { SALT } from './seed.ts';
import { touch } from './crew.ts';

const params = new URLSearchParams(location.search);
const TOUCH = touch; // (fewer blades there, each wider: kept slim enough to read as grass)
/** A blade grows in over this share of its keep chance (`?grassgrow=`, 0 = pops): popping in whole, walking forward
 * showed grass appearing ahead (the user); over 0.3 of it, blades rose within a metre or two of walking, a band of
 * them moving along ahead ("a redraw circle": `--sweep=detail` 53 -> 13 jumps on `meadow`, the same image). */
const GROW = Number(params.get('grassgrow') ?? 0.6);
/** How much the blades gather into tufts where grass is sparse / dense (`?grassclump=sparse,dense`, 0,0 = evenly). */
const [CLUMP_SPARSE, CLUMP_DENSE] = (params.get('grassclump') ?? '0.88,0.19').split(',').map(Number);
/**
 * The share of the blades drawn past THIN_NEAR, live (auto quality's low-end tiers, through `thin` in src/grass.ts, eased): each
 * blade has its own chance, so the same ones stay in every ring, and the kept ones widen so the ground stays covered (`THIN_WIDEN`,
 * by the root of the share the ground read paler). Near the viewer it stays full: evenly, at a sixth, the blades at your feet were
 * chunky; and most blades are further out, a few pixels each. Over a wide band: it moves with the viewer, and over 3-10 m walking
 * showed it (`--sweep=detail` on `meadow` 38 -> 347 jumps; over this, 38). The laptop's Intel Xe2 spent 5.1 of its 17.4 ms on the grass.
 */
export const grassShare = uniform(Number(params.get('grassshare') ?? 1));
/** 0..1: how far the blades and the flowers have come up (src/grass.ts plants them once their shaders are in). */
export const risen = uniform(1);
export const grassThin = { target: grassShare.value };
const THIN_NEAR = [2, 40]; // m: full density to the first, the share from the second
const THIN_WIDEN = 0.6;
export const ARGS = 5; // uints of indexed indirect draw args per ring (index count, instances, first index, base vertex, first instance)
export const BLADE = 2; // uvec4s per kept blade

/** Optional scene distances in metres. The usual walk supplies no mask. */
declare global {
  interface Window {
    pastureAt?: (p: Vec2) => {bare: Float; trail: Float; short: Float};
  }
}

/** Patches of thicker and thinner grass (0..1). */
export const patchAt = (p: Vec2): Float => noiseAt(p.mul(0.045), 0).mul(0.5).add(0.5);

/** Where short turf covers the ground (0..1): everywhere off the roads, thinner under the crowns. `cover`: the canopy's. */
export const turfAt = (p: Vec2, cover: Float, gap = verge(p).gap): Float => smoothstep(-.04, .23, gap).mul(smoothstep(.12, .48, cover).oneMinus());
/** The meadow's usual colour (meadowColourAt over green ground). */
const MEADOW = vec3(0.2, 0.27, 0.088);

export interface KeepContext {
  sunDir: Vec3;
  cover: { texture: THREE.Texture; extent: number }; // canopy cover (r cover, g fallen leaves)
  scale: number; // the rings' radii, x
  counters: ReturnType<typeof makeGrassCounters>;
}

/** Each ring's indirect draw args (ARGS uints a ring; the index count set, the blade count from the keep pass). */
export function makeGrassCounters(indexCounts: number[]) {
  const init = new Uint32Array(indexCounts.length * ARGS);
  indexCounts.forEach((n, k) => (init[k * ARGS] = n));
  const attr = new THREE.IndirectStorageBufferAttribute(init, 1);
  return { attr, atomic: storage(attr, 'uint', init.length).toAtomic() };
}

/** Zeroes every ring's blade count (before the keep passes), and clamps it to the list (after). */
export function countersPasses(c: KeepContext['counters'], caps: number[]) {
  const reset = Fn(() => {
    for (let k = 0; k < caps.length; k++) atomicStore(c.atomic.element(k * ARGS + 1), uint(0));
  })().compute(1, [1]);
  const clampCount = Fn(() => {
    for (let k = 0; k < caps.length; k++) {
      const e = c.atomic.element(k * ARGS + 1);
      atomicStore(e, minU(atomicLoad(e) as unknown as Uint, caps[k]));
    }
  })().compute(1, [1]);
  return { reset, clampCount };
}

/** The ground where a plant stands: its height, and what it is. */
const root = { relief: (p: Vec2): Float => reliefNode(p), soil: (p: Vec2): Vec4 => groundNode(p, 0, false) };
/**
 * The same as functions of one shader. A keep pass asks for them at each place it lists a plant (a blade, a tuft, a leaf), and written
 * out each time they and the wind made the passes so large that building them asked a phone for a gigabyte. Every build of a pass takes
 * its own: three keeps a function's text for good, with the numbers the uniforms had in the first shader that called it.
 */
function rootFunctions(): typeof root {
  const inputs = [{ name: 'p', type: 'vec2' }];
  return {
    relief: Fn(([p]: [Vec2]) => root.relief(p)).setLayout({ name: 'rootHeight', type: 'float', inputs }) as unknown as typeof root.relief,
    soil: Fn(([p]: [Vec2]) => root.soil(p)).setLayout({ name: 'rootSoil', type: 'vec4', inputs }) as unknown as typeof root.soil,
  };
}

/** Ground height and slope (|gradient|) at world xz (ground-map.ts). */
const groundOf = ({ relief, soil }: typeof root) => (p: Vec2) => {
  const substrate = soil(p).toVar(), wet = substrate.z.toVar(), y = relief(p).toVar();
  cutGullies(p, substrate);
  channel(p, y, wet); // One sample for elevation and plant exclusion, after tuft gathering.
  return { y, wet, substrate, slope: steepness(normalNode(p, 0)) };
};

/** A ring's inputs, set per frame by src/grass.ts: the grid's corner cell, the tiles in view, the camera's view. */
export function ringInputs(r: KeepRing) {
  const tileValues = Array.from({ length: r.tiles * r.tiles }, () => new THREE.Vector4());
  return {
    origin: uniform(new THREE.Vector2()), // the grid's corner cell (whole cells)
    tileValues,
    tiles: uniformArray<'vec4'>(tileValues, 'vec4'), // the tiles in view: their first cell (xy, from origin)
    count: uniform(0, 'uint'), // listed tiles x S x S
    view: uniform(new THREE.Matrix4()), // the camera's view matrix (blades behind it are dropped)
    ground: root, // how this shader asks for the ground
  };
}
export type RingInputs = ReturnType<typeof ringInputs>;

/** The cell `index` of a ring's listed tiles (S x S cells each): its grid cell, the blade's own cell and random numbers. */
export function bladeSeed(r: KeepRing, inp: RingInputs, index: Uint) {
  const { S } = r, k = r.level ?? r.k;
  const local = index.mod(uint(S * S));
  const ci = vec2(float(local.mod(uint(S))), float(local.div(uint(S)))).add(inp.tiles.element(index.div(uint(S * S))).xy).add(inp.origin);
  const leaf = leafOf(ci, k).toVar(); // (the blade's own cell, in the first ring: see childOf)
  const seed = uint(int(leaf.x).add(1 << 22)).mul(73856093).bitXor(uint(int(leaf.y).add(1 << 22)).mul(19349663)).add(SALT);
  const rnd = (j: number): Float => hash(seed.add(j * 101));
  const at = leaf.add(vec2(rnd(0), rnd(1))).mul(r.cell / 2 ** k).toVar(); // (the blade's place on the ground)
  // The same early rejection clears both blade and flower passes.
  const share = openGround(at).select(mix(float(1), grassShare, smoothstep(THIN_NEAR[0], THIN_NEAR[1], at.sub(detailPos.xz).length())), 0).toVar();
  if ('florets' in r) share.mulAssign(flowerShare(at));
  return { ci, leaf, rnd, at, share };
}
type BladeSeed = ReturnType<typeof bladeSeed>;

/**
 * The blade of a ring's cell (`index`: in the listed tiles, S x S cells each): whether it's drawn (kept, and not
 * behind the camera) and its shape. The compute pass lists the drawn ones (WebGPU); the WebGL mode, which has no
 * compute, runs it in the vertex shader and collapses the rest (src/grass.ts). `seed`: its `bladeSeed`. Call inside a Fn.
 */
export function bladeOf(ctx: KeepContext, r: KeepRing, inp: RingInputs, { ci, rnd, at, share }: BladeSeed) {
  const { cell, radius, inner } = r, k = r.turf ? 0 : r.k;
  const ground = groundOf(inp.ground);
  const coverAt = (p: Vec2) => canopyNode(ctx.cover, p, 0);
  const patch = patchAt(at);
  // (leave closed stands to the separate broadleaf herb ring, thin at the lip)
  const cv = coverAt(at);
  const road = verge(at), { gap } = road;
  const flat = smoothstep(.03, .34, gap).mul(smoothstep(.14, .5, cv.r).oneMinus()).mul(float(1).sub(fallenAt(cv.g, cv.b).mul(1.4).min(1).mul(cv.r).mul(0.85))).mul(mix(0.74, 1, smoothstep(0.05, 0.45, patch))).toVar();
  // the tuft: how much blades gather into it (where grass is sparse; dense, it's an even carpet: pulled together,
  // a meadow was tufts with bare ground between), faded out by ~44 m, where a ring's cells get as big as tufts (by
  // the distance along the ground: from high up there's nothing left to see anyway); its blades are pulled a
  // little towards its centre
  const tuft = clumpOf(at);
  const near = float(1).sub(smoothstep(23 * ctx.scale, 44 * ctx.scale, at.sub(detailPos.xz).length()));
  const clumpy = (r.turf ? float(0) : mix(CLUMP_SPARSE, CLUMP_DENSE, smoothstep(0.1, 0.6, flat)).mul(near)).toVar();
  const xz = mix(at, tuft.centre, clumpy.mul(0.3)).toVar();
  const g = ground(xz);
  const d = vec3(xz.x, g.y, xz.y).sub(detailPos).length(); // (3D: flying up, the grass thins out evenly)
  // the hand-over, over the inner ring's last 20%: each blade there is drawn by one ring or the other (by its own
  // chance `swap`); the outermost ring fades out to nothing over its own last 20%
  const fadeIn = k === 0 ? float(1) : smoothstep(inner * 0.8, inner, d);
  const fadeOut = float(1).sub(smoothstep(radius * 0.8, radius, d));
  const swap = rnd(11);
  // (rooted where the blade ends up, not where its cell is: a blade pulled half a metre onto the stone stands in nothing)
  const substrate = g.substrate;
  const soil = rootable(xz, substrate, steepness(normalNode(xz, 0)));
  // Only isolated fans grow in pockets at the scree margin. Keep bare
  // walls clear and sample at the final root, after gathering the tuft.
  const stones = smoothstep(0.08, 0.34, substrate.w.max(substrate.y)).toVar();
  const pocket = smoothstep(0.52, 0.89, cellHash(tuft.cell, 51)).mul(stones)
    .mul(float(1).sub(smoothstep(0.34, 0.64, substrate.y))).mul(near);
  const stand = standAt(xz, 0), rush = rushes(substrate.z.min(g.wet), stand.tall);
  const field = fieldAt(xz), crop = cropStand(field, gap, cv.r, g.wet, g.slope);
  const density = crop.density.mul(rush.density(flat.mul(float(1).sub(smoothstep(0.3, 0.5, g.wet)))).mul(soil.max(pocket.mul(0.65))).mul(float(1).sub(smoothstep(0.48, 0.93, g.slope)))).toVar();
  // the same share of blades, gathered: where it's sparse a share of whole tufts (each kept by its own chance),
  // full ones; in a tuft kept more near its centre, none past its edge (x1.7: the mean of `inTuft` over a cell
  // is ~0.6)
  const dn = tuft.d.div(mix(0.3, 0.5, cellHash(tuft.cell, 37)).mul(CLUMP)).toVar();
  const inTuft = float(1).sub(smoothstep(0.35, 1.05, dn));
  const tuftShare = density.mul(3).clamp(1e-3, 1);
  const tufted = select(cellHash(tuft.cell, 61).lessThan(tuftShare), density.div(tuftShare).mul(inTuft).mul(1.7), float(0));
  // thinning towards the next ring across this one, to its blades only (1 / m^2 of them, wider by m), so where they
  // hand over (the last 20%) both have the same blades
  const m = r.nextCell ? mix(1, 2, smoothstep(k === 0 ? 3 : inner, radius * 0.8, d)) : float(1);
  const thin = r.nextCell ? select(isRep(ci, k), float(1), float(4).div(m.mul(m)).sub(1).div(3).clamp(0, 1)) : fadeOut;
  const under = r.turf ? turfAt(at, cv.r, gap).mul(crop.density) : float(1); // (the bristles stand between the tufts too)
  let worn = trampled(xz, dn.sub(0.7).clamp(-1, 1));
  const pasture = globalThis.window?.pastureAt?.(xz);
  let clearGround: Float = float(1);
  if (pasture) {
    const trail = r.turf ? pasture.bare.add(.26) : pasture.trail;
    clearGround = smoothstep(0, .37, pasture.bare);
    worn = worn.max(float(1).sub(smoothstep(-.25, 1.95, trail.add(dn.mul(.24)))));
  }
  const uncut = pasture && smoothstep(0, 3, pasture.short.add(dn.mul(.18)));
  const keep = (r.turf ? under.mul(float(1).sub(smoothstep(0.3, 0.5, g.wet))).mul(soil).mul(float(1).sub(smoothstep(0.55, 1, g.slope))).mul(float(1).sub(smoothstep(radius * 0.5, radius, d))) : mix(density, tufted, clumpy).mul(thin)).mul(share).mul(clearGround).mul(float(1).sub(worn.mul(0.98))).toVar();
  let drawn: Bool = rnd(2).lessThan(keep);
  if (k > 0) drawn = drawn.and(swap.greaterThanEqual(float(1).sub(fadeIn)));
  if (r.nextCell) drawn = drawn.and(swap.lessThan(fadeOut));
  const base = vec3(xz.x, g.y.sub(0.04), xz.y).toVar();
  // (and those behind the camera: decided per blade, at the root)
  const behind = inp.view.mul(vec4(curve(base), 1)).z.greaterThan(1);
  // the blade (the compute pass computes it for the drawn ones only: its uses are inside an If)
  // how far it's grown: from nothing where it's just kept to full size a share GROW of the chance further in, so
  // the blades that come and go with the distance rise out of the ground and sink back instead of popping
  const grown = GROW > 0 ? clamp(keep.sub(rnd(2)).div(keep.mul(GROW).max(1e-4)), 0, 1) : float(1);
  // the blade: height (the tuft's and its own), width (wider in the outer rings: same covered fraction)
  const lush = smoothstep(0.3, 0.8, patch);
  // (lower where the flowers stand thick: src/bloom.ts)

  const fescue = smoothstep(0.64, 0.92, cellHash(tuft.cell, 93)).mul(near);

  const meadow = float(1).sub(cv.r.max(stones).min(1));
  const vergeHeight = select(road.gravel.and(road.r.lessThan(.65)), float(.18), select(road.track.and(road.r.lessThan(.65)), float(.35), mix(.48, 1, smoothstep(.12, .85, gap))));
  const ditch = road.asphalt.and(road.side.greaterThan(0));
  const lushBank = select(ditch, float(1).add(float(1).sub(smoothstep(.65, 1.7, gap)).mul(.32)), float(1));
  let height = crop.height(rush.stalk(vergeHeight.mul(lushBank).mul(mix(0.42, 0.83, rnd(3)).mul(smoothstep(.16, .48, cv.r).mul(-.56).add(1))).mul(stones.mul(0.32).add(1).mul(float(1).sub(pocket.mul(0.19)))).mul(mix(0.94, 0.54, colonyAt(xz, 0).mul(float(1).sub(smoothstep(0.1, 0.35, cv.r))))).mul(mix(0.88, 1.16, lush)).mul(mix(0.76, 1.17, cellHash(tuft.cell, 41))).mul(mix(1, stand.height, meadow)).mul(grown), rnd(3), grown), grown, rnd(3));
  // Let the wider touch blades recover gradually as the ground wash takes over.
  // The same tuft gets the same fade on both sides of a ring handover.
  const fade = TOUCH
    ? smoothstep(16, 47.5, d.add(cellHash(tuft.cell, 37).sub(.5).mul(8)))
    : smoothstep(8, 24, d);
  const grazed = select(field.crop.equal(5), crop.share, float(0)).mul(fade.oneMinus()).toVar();
  const crown = inTuft.mul(.72).add(cellHash(tuft.cell, 41).mul(.28)).toVar();
  height = height.mul(mix(1, mix(.76, 1.93, crown).mul(mix(.82, 1.18, rnd(17))), grazed));
  if (uncut) height = mix(height.min(mix(.14, .26, rnd(16))), height, uncut);
  const envelope = float(cell * (TOUCH ? 0.4 : 0.5)).mul(m).mul(sqrt(grown)).div(share.pow(THIN_WIDEN)).min(height.mul(mix(TOUCH ? 0.2 : 0.12, TOUCH ? 0.16 : 0.085, smoothstep(5, 18, d)))); // (a blade is never a stake: at a fifth of its height a slope ten metres off stood in triangles, Rustam, 26 Dec 2026; between them the ground wears the grass's colour)
  const reed = stand.tall.mul(meadow).max(rush.reed);
  const width = mix(envelope.min(mix(0.004, 0.009, rnd(16))), envelope, smoothstep(1.25, 10.5, d)).mul(reed.mul(0.35).add(1));
  // leaning away from the tuft's centre (a fan), its own way where there's no tuft
  const yaw = rnd(4).mul(6.2832);
  const out = at.sub(tuft.centre);
  const fan = mix(clumpy, .64, grazed);
  const lean = mix(vec2(sin(yaw).negate(), cos(yaw)), out.div(out.length().max(1e-4)), fan.mul(smoothstep(0.02, 0.1, out.length()))).normalize();
  const soilTone = meadowColourAt(xz, g.slope, 0, field).toVar();
  // A basal layer fills open ground even between the taller seed-bearing tufts.
  let basal = crop.share.oneMinus().mul(smoothstep(0.08, 0.65, under)).mul(float(1).sub(smoothstep(0.1, 0.55, cv.r)));
  basal = basal.add(grazed.mul(.24));
  if (uncut) basal = basal.mul(mix(.12, 1, uncut));
  if (r.turf) return {
    drawn: drawn.and(behind.not()), base: base.add(vec3(0, 0.03, 0)), height: mix(
      mix(0.035, 0.075, rnd(3)).add(basal.mul(mix(0.18, 0.42, rnd(17)))).mul(grown),
      mix(.086,.143,rnd(3)).mul(crop.row).mul(grown.sqrt()),crop.cut),
    width: mix(0.005, 0.011, rnd(16)).mul(d.mul(0.17).add(1)).mul(crop.cut.mul(.10).add(1)), lean,
    tilt: rnd(9).mul(0.75).add(0.08), bendK: mix(0.2, 1.3, rnd(5)), flutter: rnd(6).mul(0.99), through: float(1).sub(cv.r.mul(0.85)).mul(0.5),
    tip: mix(soilTone, stand.colour, basal.mul(0.72)).mul(mix(vec3(0.72, 0.8, 0.8), vec3(1.42, 1.28, 1.1), rnd(10))).min(1), rootDark: mix(.23,.66,crop.cut).add(grazed.mul(.32)),
  };
  // an arc: tilted at the root (the tuft's outer blades most), bending further along it
  const tilt = mix(0.04, 0.48, clamp(dn, 0, 1).mul(clumpy)).add(rnd(9).mul(0.29));
  const bendK = mix(0.13, 1.32, rnd(5)).mul(float(1).sub(reed.mul(0.57))).mul(float(1).sub(fescue.mul(0.42)));
  // colour: lighter and a little yellow at the tip, patches and tufts of drier grass
  const dry = stones.mul(0.48).add(smoothstep(0.15, 0.62, g.slope).mul(0.21)).add(smoothstep(240, 380, g.y).mul(0.25)).add(smoothstep(0.55, 0.9, noiseAt(xz.mul(0.11).add(17), 0).mul(0.5).add(0.5)).mul(0.6)).add(rnd(7).mul(0.25)).add(cellHash(tuft.cell, 53).sub(0.5).mul(0.3)).clamp(0, 1);
  // each blade its own green, from blue-green to yellow-green (one green for all read as a flat carpet)
  // (and by what grows there: fescue in blue-green tufts, fresh meadow grass, yellow-green young shoots, in patches of ten metres; a tuft in
  // six is last year's straw; under the trees it is deep green and never dry)
  const wood = smoothstep(0.15, 0.6, cv.r), sort = noiseAt(xz.mul(0.09).add(211), 0).mul(0.42).add(cellHash(tuft.cell, 71).sub(0.5).mul(0.5));
  const hue = rnd(8).mul(0.6).add(0.2).add(sort).clamp(0, 1), straw = select(cellHash(tuft.cell, 83).greaterThan(0.82), float(0.65), float(0)).mul(near);
  const green = mix(mix(mix(vec3(0.18, 0.31, 0.145), vec3(0.24, 0.42, 0.1), smoothstep(0, 0.5, hue)), vec3(0.44, 0.55, 0.13), smoothstep(0.55, 1, hue)), vec3(0.2, 0.37, 0.09), wood.mul(0.55));
  let tip = mix(mix(green, vec3(0.16, 0.235, 0.145), fescue), mix(vec3(0.32, 0.261, 0.19), vec3(0.61, 0.47, 0.26), rnd(14)), dry.add(straw).add(pocket.mul(0.26)).min(1).mul(float(1).sub(wood.mul(0.75)))).mul(mix(0.65, 1.25, rnd(10)));
  // A dense tuft shades its neighbours below the tips. Let this wash
  // out before the distant rings take their tint from the ground.
  tip = mix(tip, stand.colour.mul(mix(0.58, 1.55, rnd(10))), meadow.mul(mix(0.31, 0.91, smoothstep(0, 0.46, rnd(15)))));
  // Damp banks and the shade below trees hold their green longest.
  const cure = season.mul(wood.mul(-0.55).add(0.77)).mul(g.wet.oneMinus());
  tip = mix(tip, mix(vec3(0.32, 0.30, 0.12), vec3(0.55, 0.39, 0.19), dry).mul(mix(0.54, 1.38, rnd(10))), cure);
  // At low sun the next metre of reeds can shade this edge. Shorter
  // blades also catch less skylight inside the stand.
  const sunward = standAt(xz.add(ctx.sunDir.xz.mul(1.35)), 0);
  const lee = smoothstep(0.02, 0.4, sunward.height.sub(stand.height))
    .mul(float(1).sub(smoothstep(0.15, 0.62, ctx.sunDir.y)));
  const exposed = smoothstep(0.34, 0.78, height.div(stand.height));
  const shelter = mix(0.74, 1.14, exposed).mul(float(1).sub(lee.mul(0.41)));
  tip = rush.colour(tip, rnd(10)).mul(mix(1, shelter, meadow));
  const crowd = smoothstep(0.14, 0.67, density).mul(near);
  tip = tip.mul(mix(vec3(1), vec3(0.86, 0.89, 0.92), crowd.mul(inTuft.mul(0.43).add(0.57))));
  // what grows: mostly blades; in patches feather grass with silver plumes (2) and the ears of wheatgrass, brome and fescue (1), straw, grey-green or
  // russet; the flowers have rings of their own (src/flowers.ts)
  const open = float(1).sub(smoothstep(0.1, 0.35, cv.r)), pick = rnd(12);
  const plume = smoothstep(0.02, 0.3, noiseAt(xz.mul(0.021).add(31), 0)).mul(0.024).mul(open);
  const ears = smoothstep(-0.35, 0.35, noiseAt(xz.mul(0.027).add(77), 0)).mul(0.06).add(0.01).add(reed.mul(0.095)).mul(k < 4 ? 1 : 0).mul(open);
  const sp = crop.ear(select(pick.lessThan(plume), float(2), select(pick.greaterThan(float(1).sub(ears)), float(1), float(0))), pick).toVar();
  const ripe = noiseAt(xz.mul(0.05).add(140), 0).mul(0.7).add(rnd(13)).toVar();
  const petal = mix(mix(vec3(0.34, 0.4, 0.19), vec3(0.56, 0.47, 0.26), smoothstep(0.1, 0.55, ripe)), vec3(0.42, 0.29, 0.22), smoothstep(0.7, 1.15, ripe)).mul(mix(0.8, 1.2, rnd(10)));
  // Ripe seed heads darken in groups, leaving the silver plumes bright.
  const spent = season.mul(smoothstep(0.57, 0.94, ripe)).mul(0.88);
  const ear = mix(mix(petal, vec3(0.31, 0.122, 0.051), reed.mul(0.85)), vec3(0.115, 0.057, 0.024), spent);
  tip = select(sp.equal(2), vec3(0.80, 0.76, 0.62).mul(mix(0.85, 1.1, rnd(10))), select(sp.equal(1), ear, tip));
  // The same blade can be emitted by either ring during a handover.
  // Distance, rather than the ring number, must set its tint.
  // (grass on a pale, dry field is itself pale and dry: blade and ground share the picture's tone)
  // Thinned fields expose isolated dark roots from above. Move
  // towards the average blade earlier as fewer neighbours remain.
  const aerial = smoothstep(2.5, 11, detailPos.y.sub(g.y)).mul(smoothstep(6, 18, d));
  const wash = smoothstep(18 * ctx.scale, 95 * ctx.scale, d).max(aerial);
  tip = mix(tip.mul(mix(vec3(1), soilTone.div(MEADOW).clamp(0.75, 1.7), 0.7)), soilTone.mul(mix(1.08, 1.22, aerial)), wash.mul(mix(0.68, 0.82, aerial)));
  tip = mix(crop.colour(tip, soilTone, rnd(10)), tip, grazed.mul(.48));
  // sun through the blade, less under the canopy (in its shade, which the shadow map gives the surface light
  // only, a glow would stay); the root's darkening: deepest in a dense tuft
  let through: Float = float(1).sub(cv.r.mul(0.85)).mul(float(1).sub(wash.mul(0.72)));
  let rootDark: Float = mix(mix(0.58, 0.14, density.mul(mix(1, inTuft, clumpy))), 0.94, wash);
  // the outermost ring's blades turn to the ground's own colour, unshaded, as they thin out, so the grass ends
  // in the plain ground rather than at a line (paler tips and darker roots than the ground: the user)
  if (r.toGround) {
    const far = smoothstep(r.toGround[0], r.toGround[1], d);
    tip = mix(tip, soilTone, far);
    through = through.mul(float(1).sub(far));
    rootDark = mix(rootDark, 1, far);
  }
  // From above, sparse tall ribbons read as isolated black marks.
  const stalk = height.mul(mix(select(sp.equal(2), float(1.36), select(sp.equal(1), float(1.32), float(1))),1,crop.share));
  rootDark = mix(rootDark, mix(.68, .49, crown), grazed);
  return {
    drawn: drawn.and(behind.not()), base, height: stalk.min(rush.reed.mul(0.18).add(1.32)).mul(mix(1, 0.32, aerial)),
    width: mix(width, width.min(height.mul(.054)), grazed).mul(crop.cut.mul(.35).add(1)), lean,
    tilt: tilt.mul(crop.upright.oneMinus()),
    bendK: bendK.mul(crop.upright.oneMinus()).mul(select(sp.equal(1), float(0.3), float(1))),
    flutter: rnd(6).mul(0.99).add(sp.mul(2)), through, tip, rootDark: mix(rootDark,.63,crop.cut),
  };
}

/**
 * A ring's keep pass: a thread per cell of the tiles listed in `tiles` (`count` = listed tiles x S x S), appending
 * the kept blades to the list. Wind and arc share three words (wind/pack.ts).
 */
export function buildKeepPass(ctx: KeepContext, r: KeepRing, cap: number, u: Pick<ForestUniforms, 'wind' | 'time' | 'prevTime'>) {
  const inputs = ringInputs(r);
  const listAttr = gpuOnly(cap * BLADE * 4, 4);
  const list = storage(listAttr, 'uvec4', cap * BLADE);
  const ctr = ctx.counters.atomic.element(r.k * ARGS + 1);

  const pass = Fn(() => {
    const inp: RingInputs = { ...inputs, ground: rootFunctions() }, words = packFunction(u);
    If(instanceIndex.lessThan(inp.count), () => {
      const seed = bladeSeed(r, inp, instanceIndex);
      const emit = (b: ReturnType<typeof bladeOf>) => {
        If(b.drawn, () => {
          const slot = atomicAdd(ctr, uint(1)).toVar();
          If(slot.lessThan(uint(cap)), () => {
            const bits = floatAsUint;
            list.element(slot.mul(BLADE)).assign(uvec4(bits(b.base.x), bits(b.base.y), bits(b.base.z), packHalf(vec2(b.height, b.width))));
            list.element(slot.mul(BLADE).add(1)).assign(words(b));
          });
        });
      };
      // Skip meadow terrain and tuft work in closed wood. Test only
      // a sparse subset of the second ring's roots for woodland herbs.
      const gap = canopyNode(ctx.cover, seed.at, 0).r.lessThan(.5);
      If(seed.rnd(2).lessThan(seed.share).and(gap), () => emit(bladeOf(ctx, r, inp, seed)));
      if (!r.turf && r.k < 3) {
        // One set of rooted plants through the first two rings, then
        // only the representatives shared with the third ring.
        const chance = seed.share.mul((r.cell * (r.k === 0 ? 2 : 1)) ** 2 * (r.k === 2 ? 5 : 20));
        const keep = seed.rnd(2).lessThan(chance).and(gap.not());
        const eligible = r.k === 0 ? keep.and(isRep(seed.ci, 0)) : r.k === 2
          ? keep.and(seed.at.sub(detailPos.xz).length().lessThan(r.inner * 1.3)) : keep;
        If(eligible, () => emitHerb(r, inp, seed, emit));
      }
    });
  })().compute(r.tiles * r.tiles * r.S * r.S, [64]);

  return { pass, listAttr, ...inputs };
}
