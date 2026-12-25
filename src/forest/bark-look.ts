// What the forged bark (src/forge/bark.ts) needs from the trees' shaders: its relief under the light, and the pine's orange top.
import * as THREE from 'three/webgpu';
import { Fn, abs, clamp, cross, dFdx, dFdy, dot, float, int, length, max, mix, normalView, normalize, positionView, select, smoothstep, sqrt, texture, uniformArray, vec2, vec3 } from 'three/tsl';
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
export const barkTexel = (rgb: Vec3, uv: Vec2, layer: Float): Vec3 => {
  const k = thin(uv, layer);
  const pine = mix(rgb, vec3(0.15, 0.105, 0.08), 0.45).mul(vec3(2.15, 1.28, 0.72)), birch = mix(rgb, vec3(0.1, 0.062, 0.045), 0.88);
  // Negative U marks the bole (an integer offset on a repeating map).
  // Rain stains climb unevenly up the ridges. Pine uses V for the orange transition.
  const foot = select(uv.x.lessThan(0).and(layer.notEqual(BARK_LAYERS.indexOf('stone'))), smoothstep(0.04, 0.75, float(0.72).sub(uv.y).add(rgb.g.mul(1.4))), float(0));
  const damp = rgb.mul(vec3(0.46, 0.65, 0.38)).add(vec3(0.009, 0.014, 0.004));
  return mix(mix(rgb, damp, foot), select(layer.equal(BIRCH), birch, pine), k);
};

/** View-space normal of a trunk or a branch bent by the height in the tile's alpha: true metres, less on thin branches. */
export const barkNormal = (tex: THREE.Texture, uv: Vec2, layer: Float, bias: Float): Vec3 => Fn(() => {
  const N = normalize(normalView as unknown as Vec3).toVar();
  const px = dFdx(positionView as unknown as Vec3).toVar(), py = dFdy(positionView as unknown as Vec3).toVar(), ux = dFdx(uv).toVar(), uy = dFdy(uv).toVar();
  const a = cross(py, N).toVar(), b = cross(N, px).toVar(), det = dot(px, a).toVar();
  const by = select(abs(det).greaterThan(1e-12), det.reciprocal(), float(0));
  const gu = a.mul(ux.x).add(b.mul(uy.x)).mul(by).toVar(), gv = a.mul(ux.y).add(b.mul(uy.y)).mul(by).toVar();
  const e = max(1 / BARK_SIZE, max(abs(ux.x).add(abs(uy.x)), abs(ux.y).add(abs(uy.y))).mul(0.5)).toVar();
  const l = int(layer).toVar(); // (one variable: three writes the conversion into the first of several samples only)
  const h = (o: Vec2): Float => texture(tex, uv.add(o)).depth(l).bias(bias).a as unknown as Float;
  const slope = vec2(h(vec2(e, 0)).sub(h(vec2(e.negate(), 0))), h(vec2(0, e)).sub(h(vec2(0, e.negate())))).div(e.mul(2));
  const girth = clamp(float(1).div(max(length(gu), 0.2)).div(1.35), 0.03, 1.15);
  const d = (depth.element(l) as unknown as Float).mul(girth).mul(thin(uv, layer).mul(-0.6).add(1));
  const lean = gu.mul(slope.x).add(gv.mul(slope.y)).mul(d).toVar();
  // (no steeper than a wall of 70 degrees: a filtered height has no true cliffs)
  const steep = sqrt(dot(lean, lean));
  return normalize(N.sub(lean.mul(float(2.7).div(max(steep, 2.7)))));
})() as unknown as Vec3;
