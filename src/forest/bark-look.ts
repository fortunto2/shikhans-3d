// What the forged bark (src/forge/bark.ts) needs from the trees' shaders: its relief under the light, and the pine's orange top.
import * as THREE from 'three/webgpu';
import { walker } from './stems.ts';
import { dither, nearEye } from '../nanite-lib/gpu/shading.ts';
import { cos, sin, normalWorldGeometry, Fn, If, Discard, positionWorld, abs, clamp, cross, dFdx, dFdy, dot, float, int, length, max, mix, normalView, normalize, positionView, select, smoothstep, sqrt, texture, uniformArray, vec2, vec3 } from 'three/tsl';
import type { Float, Vec2, Vec3 } from '../types.ts';
import { BARKS } from '../forge/bark.ts';
import { PINE_TURN } from '../forge/bark-place.ts';

/** The bark array's layers ('stone': the models'). */
export const BARK_LAYERS = ['oak', 'birch', 'pine', 'stone', 'lime', 'aspen', 'willow'] as const;
export const BARK_SIZE = 1024;
const depth = uniformArray(BARK_LAYERS.map((k) => (k === 'stone' ? 0 : BARKS[k].depth)), 'float');
const PINE = BARK_LAYERS.indexOf('pine');
const BIRCH = BARK_LAYERS.indexOf('birch');
const thin = (uv: Vec2, layer: Float): Float => select(layer.equal(PINE).or(layer.equal(BIRCH)), smoothstep(PINE_TURN - 1.6, PINE_TURN + 1.6, uv.y), float(0));

/** The bark's colour by its place on the tree. */
export const barkTexel = (rgb: Vec3, uv: Vec2, layer: Float, normal?: Vec3): Vec3 => {
  const k = thin(uv, layer);
  const pine = mix(rgb, vec3(0.15, 0.105, 0.08), 0.45).mul(vec3(2.15, 1.28, 0.72)), birch = mix(rgb, vec3(0.1, 0.062, 0.045), 0.88);
  // Negative U marks the bole (an integer offset on a repeating map).
  // Rain stains climb unevenly up the ridges. Pine uses V for the orange transition.
  const bole = uv.x.lessThan(0).and(layer.notEqual(BARK_LAYERS.indexOf('stone')));
  const foot = select(bole, smoothstep(.03, .53, uv.y).oneMinus(), float(0));
  // The shaded north face holds water. Broken bands follow the flutes
  // in the buttress geometry rather than climbing to a fixed height.
  const north = (normal ?? (normalWorldGeometry as unknown as Vec3)).z.negate().mul(.5).add(.5);
  const angle = uv.x.mul(6.2832);
  const fold = cos(angle.mul(5).add(uv.y)).mul(-.22).add(sin(angle.mul(3)).mul(.11));
  const moss = smoothstep(.37, .77, north.mul(.57).add(fold).add(rgb.g.mul(.8)).sub(uv.y.mul(.73)));
  const damp = mix(rgb.mul(vec3(.76, .74, .68)), rgb.mul(vec3(.34, .58, .25)).add(vec3(.014, .024, .007)), moss);
  return mix(mix(rgb, damp, foot), select(layer.equal(BIRCH), birch, pine), k);
};

/** View-space normal of a trunk or a branch bent by the height in the tile's alpha: true metres, less on thin branches. */
export const barkNormal = (tex: THREE.Texture, uv: Vec2, layer: Float, bias: Float): Vec3 => Fn(() => {
  const N = normalize(normalView as unknown as Vec3).toVar();
  const px = dFdx(positionView as unknown as Vec3).toVar(), py = dFdy(positionView as unknown as Vec3).toVar(), ux = dFdx(uv).toVar(), uy = dFdy(uv).toVar();
  // Only screen derivatives need uniform control flow. The same
  // gradient basis serves the close twig fade and the bark relief.
  const lean = vec3(0).toVar();
  const dist = length(positionView as unknown as Vec3).toVar();
  If(dist.lessThan(28), () => {
    const a = cross(py, N).toVar(), b = cross(N, px).toVar(), det = dot(px, a).toVar();
    const by = select(abs(det).greaterThan(1e-12), det.reciprocal(), float(0));
    const gu = a.mul(ux.x).add(b.mul(uy.x)).mul(by).toVar(), gv = a.mul(ux.y).add(b.mul(uy.y)).mul(by).toVar();
    const e = max(1 / BARK_SIZE, max(abs(ux.x).add(abs(uy.x)), abs(ux.y).add(abs(uy.y))).mul(0.5)).toVar();
    const l = int(layer).toVar(); // (one variable: three writes the conversion into the first of several samples only)
    // Implicit bias would take derivatives inside a nonuniform branch.
    // Use the unperturbed UV footprint for all four samples.
    const lod = e.mul(BARK_SIZE).log2().add(bias);
    const h = (o: Vec2): Float => texture(tex, uv.add(o)).depth(l).level(lod).a as unknown as Float;
    const slope = vec2(h(vec2(e, 0)).sub(h(vec2(e.negate(), 0))), h(vec2(0, e)).sub(h(vec2(0, e.negate())))).div(e.mul(2));
    const girth = clamp(float(1).div(max(length(gu), 0.2)).div(1.35), 0.03, 1.15);
    const d = (depth.element(l) as unknown as Float).mul(girth).mul(thin(uv, layer).mul(-0.6).add(1));
    lean.assign(gu.mul(slope.x).add(gv.mul(slope.y)).mul(d).mul(smoothstep(16, 28, dist).oneMinus()));
    // species.ts wraps U once per branch and tags the bole with negative U.
    // 1/|grad U| is polygonal circumference in metres. Allow for the chord
    // of a 3–5 sided twig. Share the leaves' exact sight segment and dither.
    If(uv.x.greaterThanEqual(0).and(layer.notEqual(BARK_LAYERS.indexOf('stone'))).and(dist.lessThan(12)), () => {
      const diameter = float(1).div(length(gu).max(.01).mul(2.8));
      const from = positionWorld.sub(walker);
      const head = smoothstep(.36,.64,length(from.xz)).max(smoothstep(1.96,2.1,from.y));
      const limb = mix(float(1),head,smoothstep(.05,.06,diameter));
      const twig = mix(nearEye(positionWorld),float(1),smoothstep(.03,.037,diameter));
      Discard(dither().greaterThanEqual(limb.min(twig)));
    });
  });
  // (no steeper than a wall of 70 degrees: a filtered height has no true cliffs)
  const steep = sqrt(dot(lean, lean));
  return normalize(N.sub(lean.mul(float(2.7).div(max(steep, 2.7)))));
})() as unknown as Vec3;
