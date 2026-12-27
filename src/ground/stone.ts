import { audit } from '../nanite-lib/startup-audit.ts';
// The hill's limestone, scree and turf up close: seeded tiles laid from three sides over the relief,
// at two sizes, so they hold from arm's length to a kilometre (the mips fade them by the size of a pixel, not by distance).
import * as THREE from 'three/webgpu';
import { If, float, int, max, mix, pow, positionWorld, select, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import type { Float, Vec2, Vec3, Vec4 } from '../types.ts';
import { FAR, forgeFar } from '../forge/far.ts';
import { gpuBackend, gpuTexture } from '../nanite-lib/three-gaps.ts';
import { centre } from '../survey.ts';
import { historyWeight } from '../years/pigment.ts';
import { season } from '../autumn.ts';
import { quarryNode } from './quarry.ts';
import { openness } from '../ground-map.ts';
import { noiseAt } from '../noise-map.ts';
import { CLOSE, SCREE_END, growLichen, layClose, sunward, type Close } from './close-stone.ts';
import { touch } from '../crew.ts';

const tora = centre('toratau'), shakh = centre('shakhtau');
const kush = centre('kushtau');
export function shoulderGrass(p: Vec2, g: Vec4): Float {
  const local = p.sub(vec2(kush.x, kush.z));
  return smoothstep(-240, -60, local.y).mul(smoothstep(1050, 900, local.y))
    .mul(smoothstep(650, 450, local.x.abs())).mul(smoothstep(35, 65, positionWorld.y))
    .mul(smoothstep(.2, .06, g.x));
}

const paleRock = new URLSearchParams(location.search).get('scree') !== '0';
const SIZE = touch ? 512 : 1024;
const COUNT = Object.keys(FAR).length;
const MEAN = { wall: vec3(...FAR.wall.mean), limestone: vec3(...FAR.limestone.mean), scree: vec3(...FAR.scree.mean), sod: vec3(...FAR.sod.mean) };
const tiles = new THREE.StorageArrayTexture(SIZE, SIZE, COUNT * 2);
tiles.colorSpace = THREE.NoColorSpace;
tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
tiles.minFilter = THREE.LinearMipmapLinearFilter;
tiles.generateMipmaps = true;
Object.assign(tiles, { mipmapsAutoUpdate: false }); // the forge filters colour in linear light
tiles.anisotropy = 4;

// Terrain starts before the renderer. Hold its material until the device has filled all the levels.
let ready: () => void, failed: (e: unknown) => void;
export const stoneReady = new Promise<void>((resolve, reject) => { ready = resolve; failed = reject; });
export function loadStone(renderer: THREE.WebGPURenderer, seed: number): void {
  const end = audit?.begin('texture','far stone');
  if (end) stoneReady.then(() => end(), () => end('failed'));
  renderer.initTexture(tiles);
  forgeFar(gpuBackend(renderer).device, gpuTexture(renderer, tiles), seed).then(() => ready(), failed);
}

/** How much the ground is bare rock, before the edge is drawn (over ~0.5 it is): by the map, the slope and a little noise. The grass keeps off by the same. */
const rockRaw = (g: Vec4, slope: Float, n1: Float, n2: Float): Float => g.y.add(smoothstep(0.95, 1.5, slope).mul(g.y.min(0.24))).add(n1.mul(0.44)).add(n2.mul(0.31));
const looseRaw = (g: Vec4, n1: Float, n2: Float): Float => g.w.add(n1.mul(0.4)).add(n2.mul(0.2));
/** What of the ground at `p` grass can root in (compute: no derivatives): bare rock stays clear, isolated damp pockets hold soil. */
export function rootable(p: Vec2, g: Vec4, slope: Float, scree?: Float): Float {
  const n1 = noiseAt(p.mul(0.21), 0).mul(0.5).toVar(), n2 = noiseAt(p.mul(1.3), 0).mul(0.5).toVar();
  const turf = float(1).sub(smoothstep(0.28, 0.33, looseRaw(g, n1, n2)));
  const pocket = smoothstep(.16, .34, n1.sub(n2)).mul(smoothstep(.26, .48, g.w)).mul(.62);
  // Flower pockets can survive loose chips, never the bare rock test.
  const soil = turf.max(pocket);
  return float(1).sub(smoothstep(0.36, 0.44, rockRaw(g, slope, n1, n2))).mul(scree ? soil.max(scree) : soil);
}

const raw = (layer: number, uv: Vec2, u: Vec2, v: Vec2): Vec3 => texture(tiles, uv).depth(int(layer)).grad(u, v).rgb;
/**
 * A tile laid without its repeat: each patch of ground (about a tile and a half wide, by a slow noise over `q`, metres) takes
 * the tile from another place and eases into the next one's. Two reads for one; plain tiling showed as rows and stripes.
 */
const patches = (q: Vec2, size: number): { at: (i: 0 | 1) => Vec2; s: Float } => {
  const l = noiseAt(q.div(size * 1.6), 0).mul(0.75).add(0.5).mul(7).add(20).toVar(), i0 = l.floor().toVar();
  const off = (i: Float): Vec2 => vec2(i.mul(12.9898).sin().mul(43.7585).fract(), i.mul(78.233).sin().mul(43.7585).fract());
  const o = [off(i0).toVar(), off(i0.add(1)).toVar()];
  return { at: (i) => o[i], s: smoothstep(0.3, 0.7, l.fract()).toVar() };
};
const paint1 = (layer: number, uv: Vec2, u: Vec2, v: Vec2): Vec3 => { const t = raw(layer, uv, u, v); return t.mul(t).mul(t.mul(0.305).add(0.695)); }; // (sRGB to linear, near enough)
const paint = (layer: number, uv: Vec2, u: Vec2, v: Vec2, k?: ReturnType<typeof patches>): Vec3 => (k ? mix(paint1(layer, uv.add(k.at(0)), u, v), paint1(layer, uv.add(k.at(1)), u, v), k.s) : paint1(layer, uv, u, v));
const tilt1 = (layer: number, uv: Vec2, u: Vec2, v: Vec2): Vec2 => raw(layer + COUNT, uv, u, v).xy.mul(2).sub(1);
const tilt = (layer: number, uv: Vec2, u: Vec2, v: Vec2, k?: ReturnType<typeof patches>): Vec2 => (k ? mix(tilt1(layer, uv.add(k.at(0)), u, v), tilt1(layer, uv.add(k.at(1)), u, v), k.s) : tilt1(layer, uv, u, v));

/** The picture-laid rock at a point: the wall's face on the upright sides, the limestone's on top, the near relief and lichen over them. */
interface RockAt {
  /** World position with its derivatives, the surface's normal, tan of its slope. */
  w: Vec3; dx: Vec3; dy: Vec3; n: Vec3; slope: Float;
  /** The ground's own noises there: 5 m and 22 m. */
  n1: Float; n3: Float;
  dist: Float;
  /** How much of the ground it is: the share of its tilt added to `lean`. */
  share: Float; lean: Vec3; close?: Close;
}
/** Bare rock's colour (inside a branch: the derivatives are given); adds what its pictures lean to `lean`. */
export function bareRock({ w, dx, dy, n, slope, n1, n3, dist, share: rock, lean, close }: RockAt): Vec3 {
  const p = w.xz, on = close ? close.on : float(0);
  // from which side: the steeper, more of the two upright planes; the beds dip a little
  const b = pow(n.abs(), vec3(6)), s = b.div(b.x.add(b.y).add(b.z)).toVar();
  const dip = (v: Vec3): Float => v.y.add(v.x.add(v.z).mul(0.12)), bed = dip(w).add(n3.mul(2.3)).toVar(), bx = dip(dx).toVar(), by = dip(dy).toVar();
  /** The tiles at one size: their colour over its mean, their tilt into `lean`. */
  const layer = (size: number, k: number, share: Float): Vec3 => {
    const sum = vec3(0).toVar(), f = rock.mul(share).mul(k);
    If(s.x.greaterThan(0.04), () => {
      const uv = vec2(w.z, bed.negate()).div(size), u = vec2(dx.z, bx.negate()).div(size), v = vec2(dy.z, by.negate()).div(size), lay = patches(vec2(w.z, bed), size), t = tilt(0, uv, u, v, lay);
      sum.addAssign(paint(0, uv, u, v, lay).div(MEAN.wall).mul(s.x));
      lean.addAssign(vec3(0, t.y, t.x).mul(s.x).mul(f));
    }).Else(() => { sum.addAssign(vec3(s.x)); });
    If(s.z.greaterThan(0.04), () => {
      const uv = vec2(w.x, bed.negate()).div(size), u = vec2(dx.x, bx.negate()).div(size), v = vec2(dy.x, by.negate()).div(size), lay = patches(vec2(w.x, bed), size), t = tilt(0, uv, u, v, lay);
      sum.addAssign(paint(0, uv, u, v, lay).div(MEAN.wall).mul(s.z));
      lean.addAssign(vec3(t.x, t.y, 0).mul(s.z).mul(f));
    }).Else(() => { sum.addAssign(vec3(s.z)); });
    If(s.y.greaterThan(0.04), () => {
      const uv = p.div(size), u = dx.xz.div(size), v = dy.xz.div(size), lay = patches(p, size), t = tilt(1, uv, u, v, lay);
      sum.addAssign(paint(1, uv, u, v, lay).div(MEAN.limestone).mul(s.y));
      lean.addAssign(vec3(t.x, 0, t.y.negate()).mul(s.y).mul(f));
    }).Else(() => { sum.addAssign(vec3(s.y)); });
    return sum;
  };
  // (near, these pictures are blurred blots of 2 cm a pixel: the close tiles carry the rock there)
  // Bring the smaller distant tile in only after the parallax layer
  // has finished. Three full sets fading at once cost most at 30 m.
  const far = float(1).sub(on).toVar(), rough = vec3(1).toVar();
  const middle = smoothstep(CLOSE, CLOSE * 2.2, dist).toVar();
  const fine = float(1).sub(smoothstep(160, 280, dist)).mul(middle).toVar();
  const calm = (c: Vec3): Vec3 => {
    const l = c.dot(vec3(0.3, 0.5, 0.2)).max(0.02);
    return mix(vec3(l), c, .45).div(l).mul(pow(l, middle.mul(.25).add(.47)));
  };
  If(far.greaterThan(0.01), () => { rough.assign(mix(vec3(1), calm(layer(29, 1.03, far)), far)); });
  If(fine.greaterThan(0.01), () => { rough.mulAssign(mix(vec3(1), calm(layer(3.7, 0.6, fine)).mul(0.6).add(0.4), fine)); });
  // Sample runoff along the local direction of steepest descent. The
  // short steps keep adjacent facets connected around convex corners.
  const run = n.xz.mul(.82).toVar(), at = p.mul(.21).add(vec2(n3, n3.mul(-.53)));
  const vein = noiseAt(at.add(run), 0).add(noiseAt(at.sub(run), 0))
    .mul(.41).add(n1.mul(.39)).toVar();
  const split = float(1).sub(smoothstep(0.002, 0.024, vein.abs())).mul(smoothstep(0.03, 0.28, n3.add(n1)));
  // Dark rills cut the weathered grey surface, fading before they
  // become subpixel. Leave the dry convex faces cream.
  const band = smoothstep(.04, .46, vein.negate().add(n3.mul(.53))).mul(far)
    .mul(smoothstep(.22, .85, slope)).mul(smoothstep(550, 1750, dist).oneMinus()).toVar();
  // (as pale as on Rustam's photograph of 2012, from the same place and with the sun on the same side: forest/photopair.py)
  const lime = mix(vec3(0.5, 0.485, 0.42), vec3(0.82, 0.81, 0.69), n1.add(0.5));
  // Suppress repeated bedding at road distance, keeping the near fractures.
  const weather = smoothstep(115, 340, dist).mul(far).toVar();
  const stone = lime.mul(mix(rough, vec3(1), weather.mul(.54))).mul(float(1).sub(split.mul(.36).mul(on))).toVar();
  stone.mulAssign(mix(vec3(1), vec3(.47, .52, .59), band));
  // Preserve the ochre cast of the small colonies through the handover.
  const oxide = far.mul(middle.oneMinus()).mul(smoothstep(-.25, .37, vein.add(n3)));
  stone.mulAssign(mix(vec3(1), paleRock ? vec3(1, .99, .94) : vec3(1.04, .87, .69), oxide));
  if (close) If(on.greaterThan(0), () => {
    stone.mulAssign(close.colour);
    growLichen(close, stone, w, n, smoothstep(-.58, .12, vein).mul(paleRock ? .10 : .37).add(paleRock ? .17 : .63), dist);
    lean.addAssign(close.lean.mul(rock));
  });
  If(quarryNode(w.xz), () => { stone.mulAssign(vec3(0.74, 0.77, 0.84)); });
  return stone;
}

/**
 * Lays the ground at world xz `p` into `colour` and `lean` (what the tiles add to the relief's normal `n`): the meadow's colour with
 * the turf's grain, bare rock where `g.y` or the slope says so, scree by `g.w`. Inside a Fn, in uniform control flow: the
 * derivatives come first, each kind is then sampled only where it lies. `dist`: from the viewer.
 */
export function layStone(p: Vec2, n: Vec3, slope: Float, g: Vec4, meadow: Vec3, dist: Float, colour: Vec3, lean: Vec3, close?: Close, mottling: Vec3 = vec3(1)): void {
  const w = positionWorld.toVar(), dx = w.dFdx().toVar(), dy = w.dFdy().toVar();
  const n1 = noiseAt(p.mul(0.21)).mul(0.5).toVar(), n2 = noiseAt(p.mul(1.3)).mul(0.5).toVar(), n3 = noiseAt(p.mul(0.045)).mul(0.5).toVar();
  const open = openness(p).toVar();
  const hard = rockRaw(g, slope, n1, n2).toVar(), chips = looseRaw(g, n1, n2).toVar(), on = float(0).toVar();
  if (close) If(dist.lessThan(select(hard.lessThan(0.5), float(SCREE_END), float(CLOSE))).and(max(hard, chips).greaterThan(0.24)), () => {
    layClose(close, w, dx, dy, n, select(hard.lessThan(0.5), float(1), float(0)), dist);
    on.assign(close.on);
  });
  // (near, the edge follows the relief: what stands out of the turf is stone, what lies low is earth)
  const stands = close ? close.height.sub(0.55).mul(on) : float(0), soft = mix(float(0.29), float(0.13), on);
  const rock = smoothstep(float(0.5).sub(soft), float(0.5).add(soft), hard.add(stands.mul(0.53)).add(n2.mul(on).mul(0.12))).toVar();
  const loose = smoothstep(float(0.525).sub(soft.mul(1.2)), float(0.525).add(soft.mul(1.2)), chips.add(stands.mul(0.7))).mul(float(1).sub(rock)).toVar();
  const turf = float(1).sub(rock).sub(loose).max(0).toVar();
  const c = vec3(0).toVar();
  lean.assign(vec3(0));
  const flat = (layer: number, size: number, mean: Vec3, share: Float, k: number): Vec3 => {
    const lay = patches(p, size), u = dx.xz.div(size), v = dy.xz.div(size), t = tilt(layer, p.div(size), u, v, lay);
    lean.addAssign(vec3(t.x, 0, t.y.negate()).mul(share).mul(k));
    return paint(layer, p.div(size), u, v, lay).div(mean);
  };
  const near = float(1).sub(smoothstep(70, 170, dist)).toVar();
  If(turf.greaterThan(0.01), () => {
    const grain = vec3(1).toVar();
    If(near.greaterThan(0), () => { grain.assign(mix(vec3(1), flat(3, 2.1, MEAN.sod, turf.mul(near), 0.35), near.mul(0.6))); });
    // (tufts and dry patches from half a metre to twenty, by the noises: no picture repeats them)
    const tone = n1.mul(0.22).add(n2.mul(0.2)).add(n3.mul(0.26)).toVar();
    const ground = (meadow.mul(mottling).mul(grain).mul(tone.add(1))).mul(mix(vec3(1), vec3(1.16, 1.02, 0.74), smoothstep(0.02, 0.3, tone))).toVar();
    const shoulder = shoulderGrass(p, g).toVar();
    // bare earth where the grass gives way to the stone
    ground.assign(mix(ground, vec3(0.135, 0.108, 0.075).mul(n2.mul(0.5).add(1)), smoothstep(0.3, 0.46, max(hard, chips.sub(0.06))).mul(on).mul(shoulder.oneMinus()).mul(0.8)));
    // Dry steppe over the shallow Toratau soil, grading into the fields.
    // Preserve local luminance variation and leave the blade palette alone.
    const local = p.sub(vec2(tora.x, tora.z)).toVar();
    const north = smoothstep(-30, 115, local.y.negate().add(local.x.min(0).mul(.48))).toVar();
    const reach = local.mul(vec2(1, north.mul(-.49).add(1))).length();
    const upland = smoothstep(52, 155, w.y).toVar();
    const hill = float(1).sub(smoothstep(225, 950, reach)).mul(upland.mul(.37).add(.63));
    const straw = mix(vec3(.89, 1, .44), vec3(1.42, 1.53, .6), n3.add(.5));
    const shade = mix(vec3(.52, .46, .34), vec3(.83, .78, .57), n3.add(.5));
    // (the photographs are of September: a summer slope is a third of the way there)
    ground.assign(mix(ground, mix(straw, shade, north).mul(ground.g), hill.mul(mix(float(0.34), float(1), season))));
    // Keep some grain and blade shade, but lift the dark earth between seams.
    const gold = vec3(.28, .24, .115).mul(n3.mul(.18).add(1));
    const olive = vec3(.31, .305, .12).mul(mottling).mul(tone.add(1));
    ground.assign(mix(ground, mix(gold, olive, near), shoulder.mul(near.mul(.32).add(.26))));
    c.addAssign(ground.mul(turf));
  });
  If(loose.greaterThan(0.01), () => {
    // Sort fine and coarse fractions independently. Offset the two
    // rotations by different low-frequency fields to break parallel rows.
    const fan = smoothstep(1020, 1280, p.sub(vec2(shakh.x,shakh.z)).length()).oneMinus().mul(historyWeight).toVar();
    const foot = smoothstep(20,68,w.y).oneMinus().add(n3.mul(.38)).clamp().toVar();
    const drift = vec2(n3, n1.mul(.32)).mul(fan.oneMinus()).toVar();
    const q = p.add(drift.mul(6)).toVar();
    const uv = vec2(q.x.mul(0.86).add(q.y.mul(0.51)), q.y.mul(0.86).sub(q.x.mul(0.51))).div(11)
      .add(vec2(n3,n1).mul(fan).mul(vec2(.24,.091)));
    const wide = mix(paint(2, uv, dx.xz.div(11), dy.xz.div(11), patches(q, 11)).div(MEAN.scree), vec3(1), on.mul(0.85).max(smoothstep(110, 350, dist).mul(.72)));
    const fines = mix(flat(2, 3.4, MEAN.scree, loose.mul(float(1).sub(on)), 1.12), vec3(1), on);
    const coarse = mix(float(.5), mix(float(.12), float(.64), foot), fan);
    // (cream, not lilac: against the cliffs' the photographs of 2012 have it an eighth poorer in blue, as bright)
    const base = vec3(0.328, 0.322, 0.248);
    const pale = smoothstep(430, 510, p.sub(vec2(tora.x, tora.z)).length()).oneMinus();
    const chip = (paleRock ? mix(base, vec3(.455, .449, .372), pale) : base).mul(mix(fines, wide, coarse)).toVar();
    if (close) If(on.greaterThan(0), () => {
      // Short uphill and downhill samples share the same run, even on
      // a second ridge where the direction to the summit is misleading.
      const q = p.mul(1.17).add(n2.mul(.42)), flow = n.xz.mul(.61);
      const wash = noiseAt(q.add(flow), 0).add(noiseAt(q.sub(flow), 0)).mul(.63).toVar();
      const fine = smoothstep(0.02, 0.47, wash.add(n2.mul(0.46)).sub(stands.mul(0.89))).mul(on).toVar();
      const damp = smoothstep(0.14, 0.6, wash.negate().sub(stands).add(n1)).mul(on);
      chip.mulAssign(mix(close.colour, vec3(0.92, 0.81, 0.65).mul(n2.mul(0.28).add(1)), fine.mul(0.69)));
      chip.mulAssign(vec3(1).sub(vec3(0.57, 0.59, 0.62).mul(damp)));
      growLichen(close, chip, w, n, float(0.12), dist);
      lean.addAssign(close.lean.mul(loose).mul(float(1).sub(fine.mul(0.59))));
    });
    // From afar it lies in runs down the slope, five metres wide, sprinkled with pale blocks. (Even, it was a dull skirt: half the photographs' contrast.)
    const down = n.xz.div(n.xz.length().max(0.05)).mul(0.21).toVar(), at = p.mul(0.21).add(vec2(n3, n3.mul(-.53)));
    const far = dist.mul(0.0015).max(1).log2(); // (the mip of a pixel's own width: from two kilometres they crawled)
    const runs = noiseAt(at.add(down.mul(1.6)), far).add(noiseAt(at.sub(down.mul(1.6)), far)).add(noiseAt(at.add(down.mul(4.8)), far)).add(noiseAt(at.sub(down.mul(4.8)), far)).mul(0.25);
    const blocks = smoothstep(0.17, 0.36, n2).mul(smoothstep(60, 140, dist)).mul(float(1).sub(smoothstep(420, 900, dist)));
    chip.mulAssign(runs.mul(1.02).mul(on.mul(-0.7).add(1)).add(1).add(blocks.mul(0.5)).max(0.4));
    const west = p.sub(vec2(tora.x - 350, tora.z - 57)).length();
    const clay = smoothstep(.858, .99, g.w).mul(float(1).sub(smoothstep(150, 205, west)));
    if (!paleRock) chip.mulAssign(mix(vec3(1), vec3(1.07, .97, .78), clay));
    c.addAssign(chip.mul(loose));
  });
  If(rock.greaterThan(0.01), () => { c.addAssign(bareRock({ w, dx, dy, n, slope, n1, n3, dist, share: rock, lean, close }).mul(rock)); });
  if (close) {
    const bare = float(1).sub(turf).clamp(0, 1).toVar();
    close.sun.assign(mix(float(1), close.sun.mul(sunward(n)), bare));
    close.open.assign(mix(float(1), close.open, bare));
  }
  // Deep cracks keep a cool film beneath the pale outer faces.
  colour.assign(c.mul(mix(vec3(.13, .17, .23), vec3(1.04), open)));
}
