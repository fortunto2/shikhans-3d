import { exposure } from './rib-mask.ts';
// Isolated reef lenses. Keep the displacement continuous at cell edges and the
// brow wider than several mesh cells, even across a diagonal of the grid.
import { If, dot, float, fract, sin, smoothstep, vec2, vec3 } from 'three/tsl';
import { viewerPos } from '../planet.ts';
import { noiseAt } from '../noise-map.ts';
import { SALT } from '../seed.ts';
import { quarryNode } from './quarry.ts';
import type { Float, Vec2, Vec3 } from '../types.ts';

const params = new URLSearchParams(location.search);
const STRENGTH = Number(params.get('ledges') ?? 0.85);
export const CELL = Number(params.get('finest') ?? (matchMedia('(pointer: coarse)').matches ? 0.25 : 0.125));

export const ledgeShare = (p: Vec2, rock: Float, slope: Float, dist: Float): Float =>
  smoothstep(0.35, 0.75, rock).mul(smoothstep(0.22, 0.6, slope))
    .mul(float(1).sub(smoothstep(23, quarryNode(p).select(float(550), float(43)), dist))).mul(STRENGTH);

function lens(p: Vec2, gradient?: Vec2) {
  const cell = p.div(16).floor().toVar();
  // Small integer residues stay exact on both sides of a cell boundary.
  const id = cell.x.mul(137).add(cell.y.mul(311)).add(SALT % 997).toVar();
  const random = (k: number) => fract(id.mul(k).add(cell.x.mul(cell.y).mul(17)).mod(1009).add(1009).div(1009)).toVar();
  const a = random(43), b = random(127), c = random(281), d = random(607);
  const rise = float(0).toVar();
  If(d.greaterThan(0.54), () => {
    const centre = cell.mul(16).add(8).add(vec2(a, b).sub(0.5).mul(3)).toVar();
    const axis = centre.add(vec2(d, c).sub(0.5).mul(centre.length().mul(0.7))).normalize().toVar();
    // The support ends 55 cm inside the cell, so all normal taps can
    // reuse the centre, dip and dimensions even across a cell boundary.
    const height = c.mul(c).mul(3.8).add(0.2).toVar();
    const half = b.mul(6).add(1.5);
    const at = (q: Vec2): Float => {
      const delta = q.sub(centre).toVar();
      const u = dot(delta, vec2(axis.y, axis.x.negate())).toVar();
      const v = dot(delta, axis).toVar();
      const split = sin(u.mul(1.8).add(v).add(sin(q.y.mul(2.4)))).toVar();
      const bend = sin(u.mul(0.91)).mul(a.mul(0.44)).add(split.mul(0.12));
      const across = v.add(bend).div(height.mul(0.32).add(0.68)).toVar();
      const r2 = u.div(half).mul(u.div(half)).add(across.mul(across).mul(0.44)).toVar();
      const rim = float(1).sub(smoothstep(0.04, 1, r2));
      const cut = smoothstep(0, 0.48, split.abs()).mul(d.mul(0.48)).add(float(1).sub(d.mul(0.48)));
      const edge = q.sub(cell.mul(16).add(8)).abs().toVar();
      const mass = rim.mul(cut).mul(height).mul(smoothstep(0.55, 2, float(8).sub(edge.x.max(edge.y))))
        .mul(smoothstep(0.54, 0.59, d)).toVar();
      return mass.mul(float(0.72).sub(smoothstep(-0.42, 0.48, across)));
    };
    rise.assign(at(p));
    if (gradient) gradient.assign(vec2(at(p.add(vec2(0.06, 0))), at(p.add(vec2(0, 0.06)))).sub(rise));
  });
  return rise;
}

function textureRelief(p: Vec2, y: Float): Float {
  const h = float(0).toVar();
  If(quarryNode(p).not(), () => {
    const swell = noiseAt(p.mul(0.63), 0).toVar();
    const flutes = noiseAt(p.mul(2.1), 0).toVar();
    h.assign(swell.mul(0.34).sub(flutes.abs().mul(0.14)));
  }).Else(() => {
    // Only the quarry has courses. Break the bench edges along the blast line.
    const t = fract(y.add(sin(p.x.mul(0.45)).mul(0.45)).div(12.5)).toVar();
    h.assign(smoothstep(0.22, 0.78, t).sub(t).mul(10));
  });
  return h;
}

export const ledge = (p: Vec2, y: Float, share: Float, _slope: Float): Float => {
  const mesh = float(1).sub(smoothstep(25, 43, vec3(p.x, y, p.y).sub(viewerPos).length()));
  const strength = mesh.mul(share).mul(smoothstep(0.32, 0.72, exposure(p))).toVar(), dy = float(0).toVar();
  If(strength.greaterThan(0.001), () => {
    const h = textureRelief(p, y);
    If(quarryNode(p).not(), () => { h.addAssign(lens(p)); });
    dy.assign(h.mul(strength));
  });
  return dy;
};

export function ledgeNormal(p: Vec2, y: Float, n: Vec3, whole: Float, _slope: Float, corner: Float, bare: Float): Vec3 {
  const out = n.toVar();
  whole = whole.mul(smoothstep(0.32, 0.72, bare)).toVar();
  If(whole.greaterThan(0.01), () => {
    const e = 0.06, g = n.xz.negate().div(n.y.max(0.2)).toVar();
    const h = textureRelief(p, y).toVar(), gradient = vec2(0).toVar();
    const rise = float(0).toVar();
    If(quarryNode(p).not(), () => { rise.assign(lens(p, gradient)); });
    const x = textureRelief(p.add(vec2(e, 0)), y.add(g.x.mul(e)));
    const z = textureRelief(p.add(vec2(0, e)), y.add(g.y.mul(e)));
    const s = g.add(vec2(x, z).sub(h).add(gradient).mul(whole.div(e))).toVar();
    out.assign(vec3(s.x.negate(), 1, s.y.negate()).normalize());
    corner.assign(h.add(rise).negate().mul(whole).mul(2).clamp(0, 1));
  });
  return out;
}
