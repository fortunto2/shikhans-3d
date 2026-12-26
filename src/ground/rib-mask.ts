// Bake the worker's fall lines in polar coordinates. Four 8-bit samples
// per uint keep the entire hill in a single small uniform buffer.
import { Vector4 } from 'three/webgpu';
import { If, atan, float, mix, select, uint, uniformArray } from 'three/tsl';
import { HILL_KEY } from '../hill.ts';
import { valleyReady } from '../valley.ts';
import { SALT } from '../seed.ts';
import type { Vec2, Vec4 } from '../types.ts';
import { ribAt } from './ribs.ts';

const width = 512, rows = 56, stride = width / 16;
const data = Array.from({ length: rows * stride }, () => new Vector4(0, 0, 0, 0));
const samples = uniformArray<'uvec4'>(data, 'uvec4');
if (HILL_KEY === 'toratau') void valleyReady.then(() => {
  for (let i = 0; i < width; i++) {
    const a = (i / width - 0.5) * Math.PI * 2;
    for (let j = 0; j < rows; j++) {
      const r = j * 10;
      const v = Math.round(ribAt(r * Math.cos(a), r * Math.sin(a), SALT) * 255);
      const word = data[j * stride + (i >> 4)], k = (i >> 2) & 3;
      word.setComponent(k, word.getComponent(k) + v * 256 ** (i & 3));
    }
  }
});

export function exposure(p: Vec2) {
  const out = float(1).toVar();
  if (HILL_KEY !== 'toratau') return out;
  const r = p.length().toVar();
  If(r.lessThan(544), () => {
    const u = atan(p.y, p.x.add(0.00001)).div(2 * Math.PI).add(0.5).mul(width).toVar();
    const v = r.mul(0.1).toVar();
    const at = (x: number, z: number) => {
      const i = uint(u).add(x).bitAnd(width - 1).toVar();
      const word = samples.element(uint(v).add(z).mul(stride).add(i.shiftRight(4)));
      const k = i.shiftRight(2).bitAnd(3);
      const value = select(k.lessThan(2), select(k.equal(0), word.x, word.y), select(k.equal(2), word.z, word.w));
      return float(value.shiftRight(i.bitAnd(3).mul(8)).bitAnd(255));
    };
    const row = (k: number) => mix(at(0, k), at(1, k), u.fract());
    out.assign(mix(row(0), row(1), v.fract()).div(255));
  });
  return out;
}

export function cutGullies(p: Vec2, g: Vec4) {
  const bare = exposure(p);
  if (HILL_KEY === 'toratau') {
    const debris = g.y.mul(bare.mul(2.8).min(1)).mul(0.67).toVar();
    g.w.assign(g.w.mul(bare).max(debris.mul(bare.oneMinus().mul(1.6).min(1))));
    g.y.mulAssign(bare);
  }
  return bare;
}
