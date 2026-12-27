import { historyWeight } from '../years/pigment.ts';
// Natural steps are already in the survey. Only displace the exposed
// stone by the small surface relief that the metre grid cannot hold.
import { If, float, fract, sin, smoothstep, vec2, vec3 } from 'three/tsl';
import { viewerPos } from '../planet.ts';
import { noiseAt } from '../noise-map.ts';
import { quarryNode } from './quarry.ts';
import type { Float, Vec2, Vec3 } from '../types.ts';
import { touch } from '../crew.ts';

const params = new URLSearchParams(location.search);
const STRENGTH = Number(params.get('ledges') ?? 0.85);
export const CELL = Number(params.get('finest') ?? (touch ? 0.25 : 0.125));

export const ledgeShare = (p: Vec2, rock: Float, slope: Float, dist: Float): Float =>
  smoothstep(0.35, 0.75, rock).mul(smoothstep(0.43, 0.8, slope))
    .mul(float(1).sub(smoothstep(23, quarryNode(p).select(float(550), float(43)), dist))).mul(STRENGTH);

function textureRelief(p: Vec2, y: Float): Float {
  const h = float(0).toVar();
  If(quarryNode(p).not(), () => {
    const swell = noiseAt(p.mul(0.63), 0).toVar();
    const flutes = noiseAt(p.mul(2.1), 0).toVar();
    h.assign(swell.mul(0.34).sub(flutes.abs().mul(0.14)));
  }).Else(() => {
    // Only the quarry has courses. Break the bench edges along the blast line.
    const t = fract(y.add(sin(p.x.mul(0.45)).mul(0.45)).div(12.5)).toVar();
    h.assign(smoothstep(0.22, 0.78, t).sub(t).mul(10).mul(historyWeight.oneMinus()));
  });
  return h;
}

export const ledge = (p: Vec2, y: Float, share: Float, _slope: Float): Float => {
  const mesh = float(1).sub(smoothstep(25, 43, vec3(p.x, y, p.y).sub(viewerPos).length()));
  const strength = mesh.mul(share).toVar(), dy = float(0).toVar();
  If(strength.greaterThan(0.001), () => {
    const h = textureRelief(p, y);
    dy.assign(h.mul(strength));
  });
  return dy;
};

export function ledgeNormal(p: Vec2, y: Float, n: Vec3, whole: Float, _slope: Float, corner: Float, bare: Float): Vec3 {
  const out = n.toVar();
  If(whole.greaterThan(0.01), () => {
    const e = 0.06, g = n.xz.negate().div(n.y.max(0.2)).toVar();
    const h = textureRelief(p, y).toVar();
    const x = textureRelief(p.add(vec2(e, 0)), y.add(g.x.mul(e)));
    const z = textureRelief(p.add(vec2(0, e)), y.add(g.y.mul(e)));
    const s = g.add(vec2(x, z).sub(h).mul(whole.div(e))).toVar();
    out.assign(vec3(s.x.negate(), 1, s.y.negate()).normalize());
    corner.assign(h.negate().mul(whole).mul(bare.mul(2).add(1)).clamp(0, 1));
  });
  return out;
}
