import * as THREE from 'three/webgpu';
import { Fn, If, float, mix, smoothstep, texture, textureLoad, ivec2, vec4, vec2, vec3 } from 'three/tsl';
import type { Float, Vec2, Vec3 } from '../types.ts';
import { hill } from '../hill.ts';
import { valleyReady } from '../valley.ts';
import { pixels, SIDE, ROWS, STEP, W, H, X, Z } from './course.ts';

/** Where the bank raster reaches. */
const inBox = (p: Vec2) => p.x.lessThan(X + (W - 2) * STEP).and(p.x.greaterThan(X)).and(p.y.greaterThan(Z)).and(p.y.lessThan(Z + (H - 8) * STEP));
const map = new THREE.DataTexture(), linear = new THREE.DataTexture();
void valleyReady.then(() => {
  map.image = { data: pixels, width: SIDE, height: SIDE };
  map.minFilter = map.magFilter = THREE.NearestFilter;
  linear.image = map.image;
  linear.minFilter = linear.magFilter = THREE.LinearFilter;
  linear.needsUpdate = map.needsUpdate = true;
});
const sample = (manual: boolean) => Fn(([p]: [Vec2]) => {
  // The near ground already needs all sixteen samplers.
  const t = vec4(1).toVar(), wave = float(0).toVar();
  If(inBox(p), () => {
    const cell = p.sub(vec2(X, Z)).div(STEP).toVar(), tile = cell.div(32).floor();
    const slot = textureLoad(manual ? map : linear, ivec2(tile)).xy.mul(255).round();
    const q = slot.mul(33).add(vec2(0, ROWS)).add(cell.sub(tile.mul(32))).toVar(), f = q.fract(), i = ivec2(q.floor());
    const at = (x: number, z: number) => textureLoad(map, i.add(ivec2(x, z)));
    const world = p.add(vec2(...hill.at));
    wave.assign(world.dot(vec2(.58, .73)).sin().mul(.37).add(world.dot(vec2(2.16, -1.62)).sin().mul(.115)).add(world.dot(vec2(4.17, 5.42)).sin().mul(.043)));
    if (!manual) t.assign(texture(linear, q.add(.5).div(SIDE)).level(float(0)));
    else t.assign(mix(mix(at(0, 0), at(1, 0), f.x), mix(at(0, 1), at(1, 1), f.x), f.y));
  });
  return vec3(t.x.mul(51).sub(20).add(wave), t.y, t.z.mul(256).add(t.w).mul(255 / 1024));
});
export const shore = sample(true), filtered = sample(false);
const maskAt = (b: Vec3, wet: Float) =>
  mix(float(1).sub(smoothstep(0, 1, b.x.sub(mix(8, 1.5, b.y)))), wet, smoothstep(16, 29, b.x));

export function channel(p: Vec2, y: Float, wet?: Float) {
  If(inBox(p), () => {
    const b = filtered(p).toVar(), d = b.x;
    const h = b.z.add(mix(d.mul(.085).min(1.2), smoothstep(.3, 1.65, d).mul(2.15).add(d.mul(.43).min(.16)), b.y).max(-2.7));
    y.assign(mix(h, y, smoothstep(13, 29, d)));
    if (wet) wet.assign(maskAt(b, wet));
  });
}
export const riverMask = (p: Vec2, wet: Float) => {
  const mask = wet.toVar();
  If(inBox(p), () => {
    const b = filtered(p);
    mask.assign(maskAt(b, wet));
  });
  return mask;
};
