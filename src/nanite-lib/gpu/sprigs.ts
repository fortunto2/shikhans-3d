// Expand a batch of eight patches directly from the same quad vertices as
// the hardware leaf draw. The template is shared by every spray of a layer.
import * as THREE from 'three/webgpu';
import { uint, float, vec2, vec3, ivec2, int, textureLoad, hash, vertexIndex, sin, cos, select } from 'three/tsl';
import type { Uint, Float, Vec3 } from '../types.ts';
import type { NaniteRenderer } from './renderer.ts';

export const PATCH_INDEX = new THREE.BufferAttribute(Uint16Array.from({length: 8 * 24}, (_, i) => {
  const cell = Math.floor(i / 6);
  return Math.floor(cell / 4) * 9 + (cell % 2) + (cell % 4 >> 1) * 3 + [0,1,3,3,1,4][i%6];
}), 1);

export function patchVertex(r: NaniteRenderer, inst: Uint, c: Uint, batch: Uint) {
  const data = r.look.sprigs!;
  const a = r._a(inst), b = r._b(inst), type = uint(b.z);
  const layer = uint(r.textures.leafLayerOf(type)), count = uint(data.groups.element(layer));
  const card = batch.div(count), blade = batch.mod(count).mul(8).add(vertexIndex.div(9));
  const stride = uint(data.stride.element(type));
  const vi = r.idx.element(r._meta(c).x).add(card.mul(stride));
  const part = vi.sub(r.idx.element(r._meta(c).x)).div(4).add(c.mul(64));
  const root = textureLoad(data.layout, ivec2(int(blade.mul(2)), int(layer))).toVar();
  const shape = textureLoad(data.layout, ivec2(int(blade.mul(2).add(1)), int(layer))).toVar();
  const twig = shape.x.lessThan(0);
  const uv = vec2(float(vertexIndex.mod(3)),float(vertexIndex.div(3).mod(3))).mul(.5);
  const x = uv.x.sub(.5), t = uv.y;
  const id = part.mul(83).add(blade).add(inst);
  const size = root.zw.length().max(.001);
  const width = select(twig, shape.x.mul(-1.45).div(size), shape.x);
  const xy = root.xy.add(vec2(root.w,root.z.negate()).mul(x.mul(width)));
  const base = r._vtx(vi.add(1),0).xyz;
  const right = r._vtx(vi.add(2),0).xyz.sub(base);
  const last = vi.add(stride.sub(4));
  const top = r._vtx(last, 0).xyz;
  // Follow the original triangles at the stalk. Bush cards have a bent
  // centre row, while a tree's free corner twists about the diagonal.
  const mid = r._vtx(vi, 0).xyz.sub(top.add(base).mul(.5));
  const twist = r._vtx(last.add(3), 0).xyz.sub(top).sub(right);
  const point = xy.add(root.zw.mul(t));
  const correction = select(stride.equal(8),
    mid.mul(float(1).sub(point.y.mul(2).sub(1).abs())),
    twist.mul(point.x.add(point.y).sub(1).max(0)));
  const up = top.sub(base), axis = right.cross(up).normalize();
  const span = size.mul(right.length());
  const tilt = hash(id).sub(.5).mul(.91).add(shape.z.sub(.5).mul(.62));
  // The terminal row rolls off the broad shoulder. Deeper blades
  // turn away from their overlapping neighbours on the outer face.
  const fold = x.abs().mul(float(.42).sub(t.mul(.24))).add(x.mul(shape.y.mul(3))).mul(t.mul(2).min(1));
  const direction = right.mul(root.z).add(up.mul(root.w));
  const depth = select(twig,float(0),span.mul(fold));
  const local = base.add(correction).add(right.mul(xy.x)).add(up.mul(xy.y)).add(axis.mul(depth)).add(direction.mul(t))
    .sub(vec3(0,select(twig,float(0),span.mul(t.mul(t)).mul(.16)),0)).toVar();
  const rot = (v: Vec3): Vec3 => vec3(v.x.mul(b.x).sub(v.z.mul(b.y)), v.y, v.x.mul(b.y).add(v.z.mul(b.x)));
  const height = r.typeInfo.element(type).w;
  const input = { local, height, a, b, type, card: true, part };
  const motion = r.look.motion?.(input);
  const p = a.xyz.add(rot(local).mul(a.w));
  const world = (time: Float) => {
    // Swing around the petiole, preserving projected and out-of-plane
    // components together. The attached edge has zero lever arm.
    const turn = sin(time.mul(6).add(hash(id).mul(30))).mul(data.wind).mul(.12);
    const angle = select(twig, float(0), tilt.add(turn));
    const delta = direction.mul(cos(angle).sub(1)).add(axis.mul(span.mul(sin(angle))));
    const flick = rot(delta).mul(t).mul(a.w);
    return r.look.curve(p.add(motion ? motion(time) : vec3(0)).add(flick));
  };
  return {
    world: world(r.u.time), prevWorld: world(r.u.prevTime), type, uv,
    normal: rot(r._vtx(vi,1).xyz),
    open: r.look.open({ ...input, half: r.impFrame.element(type).x.mul(.5) }),
    tone: shape.w, twig, valid: shape.w.greaterThan(0),
  };
}

