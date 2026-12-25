// Half-size depth pass, before temporal resolve. Eye and delta are in bent world space.
import { Fn, If, Loop, int, float, mix, screenCoordinate, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { Vector2, MathUtils } from 'three/webgpu';

import { groundNode } from '../ground-map.ts';
import { lobes } from './lobes.ts';
import { noiseAt } from '../noise-map.ts';
import { dropAt } from '../planet.ts';
import { solar, EVENING } from '../evening.ts';
import { day, moon } from './hours.ts';
import type { Vec2, Vec3, Float } from '../types.ts';

export const wind = uniform(new Vector2());
export const base = uniform(1750), extent = uniform(560), threshold = uniform(0.32);
export const samples = uniform(12);
export const clock = uniform(0), show = uniform(1);

const stretch = uniform(1), mist = uniform(0), density = uniform(0.0055);
// Altitudes are relative to the valley datum near the river.
const wisps = uniform(0);
export function forecast(hour: number) {
  const smooth = MathUtils.smoothstep;
  const dawn = smooth(hour, 2.8, 4.9) * (1 - smooth(hour, 7, 8.9));
  const fair = smooth(hour, 7, 11) * (1 - smooth(hour, 16, 20));
  const late = smooth(hour, 16, 20) * (1 - smooth(hour, 21, 23));
  // A deep predawn bank, then a level band across the slope at first
  // light. By six only torn ribbons over the flood plain remain.
  const thin = smooth(hour, 5.32, 5.95);
  wisps.value = thin * dawn;
  const band = 72 + 28 * smooth(hour, 4.85, 5.32);
  base.value = (1750 - 480 * fair) * (1 - dawn) + MathUtils.lerp(band, 15, thin) * dawn;
  extent.value = (560 + fair * 315) * (1 - dawn) + (160 - 120 * smooth(hour, 4.85, 5.32) - 13 * thin) * dawn;
  stretch.value = 1 - 0.42 * late;
  threshold.value = 0.32 - 0.16 * fair - 0.57 * dawn + wisps.value * (0.50 + 0.24 * smooth(hour, 6, 7.1));
  mist.value = dawn;
  density.value = 0.0055 + 0.006 * dawn - 0.0065 * wisps.value;
}

const turn = (p: Vec2) => vec2(p.x.mul(1.94).sub(p.y.mul(2.06)), p.x.mul(2.06).add(p.y.mul(1.94)));
const weather = (p: Vec2) => p.add(wind).div(1900);
function field(q: Vec2) {
  const p = vec2(q.x.mul(stretch), q.y);
  return noiseAt(p, 0).add(noiseAt(turn(p).add(clock.mul(0.003)), 0).mul(0.54));
}

export const slope = uniform(new Vector2()), shadowOffset = uniform(new Vector2());
export function footprint(pos: Vec3): Float {
  const q = pos.xz.mul(1 / 1900).add(shadowOffset).sub(slope.mul(pos.y));
  // The kilometre-scale umbra survives scattering. Smaller lobes blur into it.
  const cover = noiseAt(vec2(q.x.mul(stretch), q.y), 0).sub(threshold);
  const below = smoothstep(0, 0.6, base.sub(pos.y).div(extent).add(0.6)).mul(wisps.oneMinus());
  return smoothstep(-0.13, 0.39, cover).mul(below).mul(-0.36).add(1);
}

function mass(q: Vec2, h: Float, column: Float) {
  const erosion = lobes(vec3(q.x, h.mul(0.44).sub(clock.mul(0.002)), q.y));
  const radius = h.sub(0.19);
  return column.add(erosion.mul(0.66)).sub(threshold).sub(radius.mul(radius).mul(1.6));
}

export function march(eye: Vec3, delta: Vec3, cheap = false) {
  const steps = cheap ? float(6) : samples;
  return Fn(() => {
    const ray = delta.normalize().toVar();
    const dy = ray.y.abs().max(0.00001).mul(ray.y.lessThan(0).select(-1, 1));
    const a = base.sub(eye.y).div(dy), b = base.add(extent).sub(eye.y).div(dy);
    const start = a.min(b).max(0).toVar();
    const reach = mix(3200, 1250, mist);
    const end = a.max(b).min(delta.length()).min(start.add(reach)).toVar();
    const result = vec4(0).toVar();
    // Do no scattering work behind the canopy or beyond the haze cutoff.
    If(end.greaterThan(start).and(start.lessThan(17700)).and(show.greaterThan(0)), () => {
      const alpha = float(0).toVar(), light = float(0).toVar();
      // Inside the bank, anchoring the entire grid to the exit face leaves
      // ripples at grazing angles. Use eye-relative steps clipped at depth.
      const local = smoothstep(0, 520, start).oneMinus().toVar();
      const path = end.sub(start).toVar();
      // Thin dawn ribbons need the whole sample budget across a few metres.
      const span = cheap ? path : mix(path, reach, local.mul(mist.oneMinus()));
      const stride = span.div(steps).toVar();
      // Near the base or inside, concentrate taps close to the eye. Keep
      // uniform spacing for a distant bank viewed from the other side.
      const focus = local.mul(cheap ? 0.48 : 0.62).toVar();
      const xy = screenCoordinate.xy;
      // Filter small details once the distance between samples exceeds their size.
      // Shift the stratified grid slowly across the image and rapidly through
      // time. Adjacent rays stay correlated without making flat depth bands.
      const jitter = noiseAt(xy.mul(0.135), 0).mul(0.45).toVar();
      const wide = smoothstep(70, 245, stride).toVar();
      const edge = float(0).toVar(), u = float(0).toVar();
      Loop({ start: int(0), end: int(steps.ceil()), type: 'int', condition: '<' }, () => {
        u.assign(u.add(steps.reciprocal()).min(1));
        const next = span.mul(mix(u, u.mul(u), focus)).min(path).toVar();
        const width = next.sub(edge).toVar();
        const phase = clock.mul(22.918).add(u.mul(3.71)).fract().sub(0.5).mul(0.55);
        const offset = jitter.add(phase).mul(mix(1, 0.24, local)).add(0.5).clamp(0.01, 0.99);
        const point = eye.add(ray.mul(start.add(edge).add(width.mul(offset)))).toVar();
        const h = point.y.add(dropAt(point)).sub(base).div(extent).toVar();
        const q = weather(point.xz).toVar();
        const fine = cheap ? float(0) : lobes(vec3(q.x, h.mul(0.38), q.y).mul(3.9)).mul(mix(0.25, 0.04, wide));
        const column = field(q).toVar();
        If(wisps.greaterThan(0), () => {
          // Broad water mip follows bends. Offset it to favour one bank
          // while leaving the channel dark beneath a thinner veil.
          // The reduced material precompiles before the ground imagery is ready.
          const bank = cheap ? float(0) : groundNode(point.xz.add(vec2(-65, 0)), 4, false).z;
          const water = cheap ? float(0) : groundNode(point.xz, 2, false).z;
          const p = q.mul(vec2(15, 6));
          const torn = noiseAt(p, 0).add(noiseAt(turn(p), 0).mul(0.42));
          column.assign(mix(column, torn.add(column.mul(0.25)).add(bank.mul(0.85)).sub(water.mul(0.48)), wisps));
        });
        const shape = cheap ? column.sub(threshold).sub(h.mul(h)) : mass(q, h, column).add(fine);
        const profile = smoothstep(0, 0.1, h).mul(smoothstep(0.85, 1, h).oneMinus());
        const body = smoothstep(mix(-0.08, -0.21, wide), mix(0.19, 0.42, wide), shape).mul(profile).toVar();
        const opacity = body.mul(width.min(cheap ? 320 : 150)).mul(density.negate()).exp().oneMinus().mul(alpha.oneMinus()).toVar();
        // Near light tap shares the weather column. The second sees
        // just the broad bank, as in the ground shadow.
        const near = cheap ? body : smoothstep(-0.10, 0.26,
          mass(q.add(solar.xz.mul(0.054)), h.add(solar.y.mul(103).div(extent)), column));
        const r = q.add(solar.xz.mul(0.24));
        const far = noiseAt(vec2(r.x.mul(stretch), r.y), 0);
        const trans = near.mul(-1.63).sub(smoothstep(-0.1, 0.45, far.sub(threshold).sub(h.mul(h))).mul(1.2)).exp();
        const powder = body.mul(0.48).add(0.75);
        light.addAssign(opacity.mul(trans.mul(powder).add(h.mul(0.21))));
        alpha.addAssign(opacity);
        edge.assign(next);
      });
      const rim = mix(vec3(1.35, 1.38, 1.42), mix(vec3(1.68, 0.77, 0.56), vec3(0.83, 0.68, 0.44), wisps), EVENING);
      const belly = mix(vec3(0.21, 0.26, 0.36), mix(vec3(0.53, 0.57, 0.64), vec3(0.15, 0.19, 0.26), wisps), mist);
      const silver = ray.dot(solar).max(0).pow(14).mul(alpha.oneMinus()).mul(mix(2, 0.56, wisps));
      const colour = belly.mul(alpha).add(rim.sub(belly).mul(light)).add(rim.mul(silver.mul(alpha)));
      const lunar = light.mul(ray.dot(moon).max(0).pow(12)).mul(0.08);
      const night = mix(vec3(0.009, 0.015, 0.032), vec3(0.038, 0.051, 0.078), mist).mul(alpha).add(lunar);
      const fade = smoothstep(mix(7500, 520, wisps), mix(17700, 4600, wisps), start).oneMinus().mul(mix(0.39, 1, day.max(mist)));
      result.assign(vec4(mix(night, colour, day), alpha).mul(fade));
    });
    return result;
  })();
}
