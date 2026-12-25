// The hill's limestone, scree and turf up close: seeded tiles laid from three sides over the relief,
// at two sizes, so they hold from arm's length to a kilometre (the mips fade them by the size of a pixel, not by distance).
import * as THREE from 'three/webgpu';
import { If, float, int, max, mix, pow, positionWorld, select, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import type { Float, Vec2, Vec3, Vec4 } from '../types.ts';
import { FAR, forgeFar } from '../forge/far.ts';
import { gpuBackend, gpuTexture } from '../nanite-lib/three-gaps.ts';
import { HILL_KEY } from '../hill.ts';
import { openness } from '../ground-map.ts';
import { noiseAt } from '../noise-map.ts';
import { CLOSE, SCREE_END, growLichen, layClose, sunward, type Close } from './close-stone.ts';

const SIZE = matchMedia('(pointer: coarse)').matches ? 512 : 1024;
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
  renderer.initTexture(tiles);
  forgeFar(gpuBackend(renderer).device, gpuTexture(renderer, tiles), seed).then(() => ready(), failed);
}

/** How much the ground is bare rock, before the edge is drawn (over ~0.5 it is): by the map, the slope and a little noise. The grass keeps off by the same. */
const rockRaw = (g: Vec4, slope: Float, n1: Float, n2: Float): Float => g.y.add(smoothstep(0.95, 1.5, slope).mul(0.7)).add(n1.mul(0.35)).add(n2.mul(0.15));
const looseRaw = (g: Vec4, n1: Float, n2: Float): Float => g.w.add(n1.mul(0.4)).add(n2.mul(0.2));
/** What of the ground at `p` grass can root in (compute: no derivatives): bare rock stays clear, isolated damp pockets hold soil. */
export function rootable(p: Vec2, g: Vec4, slope: Float): Float {
  const n1 = noiseAt(p.mul(0.21), 0).mul(0.5).toVar(), n2 = noiseAt(p.mul(1.3), 0).mul(0.5).toVar();
  const turf = float(1).sub(smoothstep(0.28, 0.33, looseRaw(g, n1, n2)));
  const pocket = smoothstep(.16, .34, n1.sub(n2)).mul(smoothstep(.26, .48, g.w)).mul(.62);
  return float(1).sub(smoothstep(0.36, 0.44, rockRaw(g, slope, n1, n2))).mul(turf.max(pocket));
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
  const far = float(1).sub(on).toVar(), rough = vec3(1).toVar(), fine = float(1).sub(smoothstep(160, 280, dist)).mul(float(1).sub(on)).toVar();
  // (calmer and paler than they were drawn: brown and white blots at 50 m turned into cream stone at 40)
  const calm = (c: Vec3): Vec3 => { const l = c.dot(vec3(0.3, 0.5, 0.2)).max(0.02); return mix(vec3(l), c, 0.45).div(l).mul(pow(l, float(0.72))); };
  If(far.greaterThan(0.01), () => { rough.assign(mix(vec3(1), calm(layer(29, 1.03, far)), far)); });
  If(fine.greaterThan(0.01), () => { rough.mulAssign(mix(vec3(1), calm(layer(3.7, 0.6, fine)).mul(0.6).add(0.4), fine)); });
  // pale grey reef limestone, warmer where it is weathered, dark streaks down the steep faces
  const vein = noiseAt(vec2(w.x.sub(w.z).mul(0.035), bed.mul(0.21).add(n1.mul(0.38))), 0).toVar();
  const split = float(1).sub(smoothstep(0.002, 0.024, vein.abs())).mul(smoothstep(0.03, 0.28, n3.add(n1)));
  const band = smoothstep(0.06, 0.49, vein).mul(far).mul(0.46);
  const lime = mix(vec3(0.49, 0.48, 0.442), vec3(0.67, 0.66, 0.616), n1.add(0.5));
  const stone = lime.mul(rough).mul(float(1).sub(band).sub(split.mul(0.36).mul(on))).toVar();
  if (close) If(on.greaterThan(0), () => {
    stone.mulAssign(close.colour);
    growLichen(close, stone, w, dx, dy, n, float(1), dist);
    lean.addAssign(close.lean.mul(rock));
  });
  if (HILL_KEY === 'shakhtau') stone.mulAssign(vec3(0.74, 0.77, 0.84));
  return stone;
}

/**
 * Lays the ground at world xz `p` into `colour` and `lean` (what the tiles add to the relief's normal `n`): the meadow's colour with
 * the turf's grain, bare rock where `g.y` or the slope says so, scree by `g.w`. Inside a Fn, in uniform control flow: the
 * derivatives come first, each kind is then sampled only where it lies. `dist`: from the viewer.
 */
export function layStone(p: Vec2, n: Vec3, slope: Float, g: Vec4, meadow: Vec3, dist: Float, colour: Vec3, lean: Vec3, close?: Close): void {
  const w = positionWorld.toVar(), dx = w.dFdx().toVar(), dy = w.dFdy().toVar();
  const n1 = noiseAt(p.mul(0.21)).mul(0.5).toVar(), n2 = noiseAt(p.mul(1.3)).mul(0.5).toVar(), n3 = noiseAt(p.mul(0.045)).mul(0.5).toVar();
  const open = openness(p).toVar();
  const hard = rockRaw(g, slope, n1, n2).toVar(), chips = looseRaw(g, n1, n2).toVar(), on = float(0).toVar();
  if (close) If(dist.lessThan(select(hard.lessThan(0.5), float(SCREE_END), float(CLOSE))).and(max(hard, chips).greaterThan(0.24)), () => {
    layClose(close, w, dx, dy, n, select(hard.lessThan(0.5), float(1), float(0)), dist);
    on.assign(close.on);
  });
  // (near, the edge follows the relief: what stands out of the turf is stone, what lies low is earth)
  const stands = close ? close.height.sub(0.55).mul(on) : float(0), soft = mix(float(0.15), float(0.05), on);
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
    const ground = (meadow.mul(grain).mul(tone.add(1))).mul(mix(vec3(1), vec3(1.16, 1.02, 0.74), smoothstep(0.02, 0.3, tone))).toVar();
    // bare earth where the grass gives way to the stone
    ground.assign(mix(ground, vec3(0.135, 0.108, 0.075).mul(n2.mul(0.5).add(1)), smoothstep(0.3, 0.46, max(hard, chips.sub(0.06))).mul(on).mul(0.8)));
    c.addAssign(ground.mul(turf));
  });
  If(loose.greaterThan(0.01), () => {
    const uv = vec2(p.x.mul(0.86).add(p.y.mul(0.51)), p.y.mul(0.86).sub(p.x.mul(0.51))).div(11);
    const wide = mix(paint(2, uv, dx.xz.div(11), dy.xz.div(11), patches(p, 11)).div(MEAN.scree), vec3(1), on.mul(0.85));
    const chip = vec3(0.52, 0.485, 0.416).mul(mix(flat(2, 3.4, MEAN.scree, loose.mul(float(1).sub(on)), 1.12), vec3(1), on).add(wide).mul(0.5)).toVar();
    if (close) If(on.greaterThan(0), () => {
      // Wash follows the hill radius. Low grains disappear under fines first.
      const wash = noiseAt(vec2(p.y.add(p.x.mul(0.42)).mul(1.4), p.length().mul(0.29)).add(n2.mul(0.42)), 0).toVar();
      const fine = smoothstep(0.02, 0.47, wash.add(n2.mul(0.46)).sub(stands.mul(0.89))).mul(on).toVar();
      const damp = smoothstep(0.14, 0.6, wash.negate().sub(stands).add(n1)).mul(on);
      chip.mulAssign(mix(close.colour, vec3(0.92, 0.81, 0.65).mul(n2.mul(0.28).add(1)), fine.mul(0.69)));
      chip.mulAssign(vec3(1).sub(vec3(0.57, 0.59, 0.62).mul(damp)));
      growLichen(close, chip, w, dx, dy, n, float(0.12), dist);
      lean.addAssign(close.lean.mul(loose).mul(float(1).sub(fine.mul(0.59))));
    });
    c.addAssign(chip.mul(loose));
  });
  If(rock.greaterThan(0.01), () => { c.addAssign(bareRock({ w, dx, dy, n, slope, n1, n3, dist, share: rock, lean, close }).mul(rock)); });
  if (close) {
    const bare = float(1).sub(turf).clamp(0, 1).toVar();
    close.sun.assign(mix(float(1), close.sun.mul(sunward(n)), bare));
    close.open.assign(mix(float(1), close.open, bare));
  }
  colour.assign(c.mul(mix(float(0.42), float(1.06), open)));
}
