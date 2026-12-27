// Half-size depth pass, before temporal resolve. Eye and delta are in bent world space.
import { Fn, If, interleavedGradientNoise, screenCoordinate, Loop, Break, int, float, mix, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { drift } from '../wind/field.ts';
import { Vector2, MathUtils } from 'three/webgpu';

import { evolve, noon } from './weather.ts';
import { SEED } from '../seed.ts';
import { groundNode } from '../ground-map.ts';
import { lobes } from './lobes.ts';
import { noiseAt } from '../noise-map.ts';
import { dropAt } from '../planet.ts';
import { solar, EVENING } from '../evening.ts';
import { day, moon } from './hours.ts';
import type { Vec2, Vec3, Float } from '../types.ts';
import { touch } from '../crew.ts';

const phase = uniform(0);
const cloudStep = uniform(new Vector2());
const wind = uniform(new Vector2());
const origin = new Vector2(((SEED - 1) % 97) * 830, ((SEED - 1) % 101) * 1200);

wind.value.copy(origin);

/** The valley's mist creeps at some two metres a second under the wind that carries the clouds at twenty-four; its folds turn over at a quarter of theirs. */
const CREEP = 0.09, FOLDS = 0.25;
const blown = new Vector2();

export function advect(ice: Vector2) {
  // Coordinates run opposite the wind field's mean direction.
  phase.value = (phase.value + 0.618034) % 1;
  cloudStep.value.subVectors(drift, blown).multiplyScalar(-4.8);
  blown.copy(drift);
  const seconds = cloudStep.value.length() / 23.89, low = mist.value > 0;
  clock.value += seconds;
  folds.value += low ? seconds * FOLDS : seconds;
  if (low) cloudStep.value.multiplyScalar(CREEP);
  wind.value.add(cloudStep.value);
  ice.set(32, -14).multiplyScalar(clock.value).add(origin).divideScalar(6200);
  shadowOffset.value.copy(wind.value).multiplyScalar(1 / 1900).addScaledVector(slope.value, base.value + extent.value * 0.3);
}
export const base = uniform(1750), extent = uniform(560), threshold = uniform(0.32);
const samples = uniform(12);
export const sparse = uniform(0);
export function setSamples(count: number) {
  samples.value = count;
  sparse.value = noon.value * (1 - MathUtils.smoothstep(count, 7, 12));
}
/** Seconds of wind: the weather's and the high ice's, and what turns the layer's own folds. */
export const clock = uniform(0), show = uniform(1);
const folds = uniform(0);

// The sky itself has far depth. From above the deck, bright aerial
// scattering can also hide the ground without writing a nearer depth.
export function cloudHistory(z: Float, eye: Vec3, world: Vec3, rays: Vec3 | null) {
  const sky = z.greaterThanEqual(1);
  const over = eye.y.greaterThan(base.add(extent));
  const seen = rays ? sky.or(over.and(world.y.lessThan(base)).and(rays.g.greaterThan(0.24))) : sky;
  return seen.and(show.greaterThan(0));
}

// Intersect the ray with a representative height and undo the last
// frame's advection. Ease towards infinity within 400 m of the plane.
// `ray` and the answer are measured from the eye at `up`: with the eye's
// thousands of metres in them a phone had no digits left for a pixel.
export function previousCloud(ray: Vec3, up: Float) {
  const height = base.add(extent.mul(0.3)).sub(up);
  const inverse = ray.y.mul(height).div(height.mul(height).max(160000)).max(0);
  const drift = vec3(cloudStep.x, 0, cloudStep.y);
  return vec4(ray.add(drift.mul(inverse)), inverse);
}

/** How much of what lies at `world` the dawn bank covers, 0 to 1: the stretch of the sight line inside the layer. `sag`: the planet's drop there. */
export function mistBefore(eye: Vec3, world: Vec3, sag: Float): Float {
  const a = eye.y, b = world.y.add(sag), top = base.add(extent);
  const inside = a.max(b).min(top).sub(a.min(b).max(base)).max(0).div(a.sub(b).abs().max(1)).min(1);
  // (level with the layer the heights say nothing: in it or out of it)
  const level = a.greaterThan(base).and(a.lessThan(top)).select(float(1), float(0));
  const share = mix(level, inside, smoothstep(1, 6, a.sub(b).abs()));
  return share.mul(world.sub(eye).length()).mul(density.mul(show).mul(-0.35)).exp().oneMinus().mul(mist);
}

const lift = uniform(0), relief = uniform(0.8), sunset = uniform(0);
const stretch = uniform(1), mist = uniform(0);
export const density = uniform(0.0055);
// Altitudes are relative to the valley datum near the river.
const wisps = uniform(0);
/** One layer is the night's and the day's deck and, between these hours, the valley's mist. */
const SINKS = 3.4, RISES = 7.9;
/** The share of the layer that is gone: all of it at the hour it changes its height, which nobody sees then (it used to climb a kilometre through the viewer). */
const gone = (hour: number): number => Math.max(
  hour < SINKS ? MathUtils.smoothstep(hour, SINKS - 1, SINKS) : 1 - MathUtils.smoothstep(hour, SINKS, SINKS + 1.3),
  hour < RISES ? MathUtils.smoothstep(hour, RISES - 1, RISES) : 1 - MathUtils.smoothstep(hour, RISES, RISES + 1.2));
export function forecast(hour: number, full: boolean) {
  const smooth = MathUtils.smoothstep;
  const dawn = hour >= SINKS && hour < RISES ? 1 : 0, thinned = gone(hour);
  const { afternoon: fair, humidity, rain } = evolve(hour, clock.value, full);
  const late = smooth(hour, 16, 20) * (1 - smooth(hour, 21, 23));
  // A deep predawn bank, then a level band across the slope at first
  // light. By six only torn ribbons over the flood plain remain.
  const thin = smooth(hour, 5.32, 5.95);
  wisps.value = thin * dawn;
  const band = 72 + 28 * smooth(hour, 4.85, 5.32);
  base.value = (1750 - 735 * fair) * (1 - dawn) + MathUtils.lerp(band, 15, thin) * dawn;
  extent.value = (560 + fair * (315 + 125 * humidity) - 210 * late) * (1 - dawn) + (160 - 120 * smooth(hour, 4.85, 5.32) - 13 * thin) * dawn;
  lift.value = fair;
  // As convection wanes, the broad sheet outlives its rising turrets.
  relief.value = 0.8 - 0.43 * late;
  sunset.value = late;
  stretch.value = 1 - 0.59 * late;
  threshold.value = 0.32 - (0.16 + 0.08 * humidity) * fair - 0.17 * late - rain * 0.035 - 0.57 * dawn + wisps.value * (0.50 + 0.24 * smooth(hour, 6, 7.1)) + 0.9 * thinned;
  mist.value = dawn;
  density.value = (0.0055 + 0.006 * dawn - 0.0065 * wisps.value) * (1 - thinned);
}

const turn = (p: Vec2) => vec2(p.x.mul(1.94).sub(p.y.mul(2.06)), p.x.mul(2.06).add(p.y.mul(1.94)));
const weather = (p: Vec2) => p.add(wind).div(1900);
export const slope = uniform(new Vector2()), shadowOffset = uniform(new Vector2());
export function footprint(pos: Vec3): Float {
  const q = pos.xz.mul(1 / 1900).add(shadowOffset).sub(slope.mul(pos.y));
  // The kilometre-scale umbra survives scattering. Smaller lobes blur into it.
  const cover = noiseAt(vec2(q.x.mul(stretch), q.y), 0).sub(threshold);
  const below = smoothstep(0, 0.6, base.sub(pos.y).div(extent).add(0.6)).mul(wisps.oneMinus());
  return smoothstep(-0.10, 0.27, cover).mul(below).mul(-0.49).add(1);
}

// Common weather column. A thin deck needs only these two samples
// where the deep summer banks march through the full profile.
export function bankColumn(p: Vec2, time: Float) {
  const broad = noiseAt(p, 0).toVar();
  const column = broad.add(noiseAt(turn(p).add(time.mul(0.009)), 0).mul(0.54)).toVar();
  return { broad, column };
}

function mass(q: Vec2, h: Float, column: Float, seal: Float, damping: Float) {
  // Eight Worley cells per tile, one passes a point in 33 seconds.
  // The finer octave rises at a different rate, eroding the crest.
  const erosion = lobes(vec3(q.x, h.mul(0.34).sub(folds.mul(0.0047)), q.y));
  const radius = h.sub(0.19);
  // Keep the round cells on the turrets, with a connected base.
  const gain = mix(1, smoothstep(0.20, 0.70, h).mul(0.65).add(0.17), seal).mul(damping);
  return column.add(erosion.mul(relief).mul(gain)).sub(threshold).sub(radius.mul(radius).mul(lift.mul(-0.48).add(1.72)));
}

export function march(eye: Vec3, delta: Vec3, cheap = false) {
  // The reduced pass runs at scene resolution. Shorter strides also
  // keep the density threshold narrow enough for distinct cloud edges.
  const steps = cheap ? float(touch ? 7 : 4) : samples;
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
      // Rotate the sequence per pixel where adjacent rays resolve separate slices.
      const thin = cheap ? noon : sparse;
      const jitter = mix(phase, phase.add(interleavedGradientNoise(screenCoordinate.xy)).fract(), thin).toVar();
      // Filter isolated cells under canopy. Let steep, well-sampled rims fray.
      const damping = cheap ? float(1) : thin.mul(-0.65).add(1);
      const seal = noon.sub(noon.sub(thin).mul(smoothstep(0.31, 0.53, ray.y)).mul(0.93)).toVar();
      const wide = smoothstep(70, 245, stride).toVar();
      const edge = float(0).toVar(), u = float(0).toVar();
      Loop({ start: int(0), end: int(steps.ceil()), type: 'int', condition: '<' }, () => {
        u.assign(u.add(steps.reciprocal()).min(1));
        const next = span.mul(mix(u, u.mul(u), focus)).min(path).toVar();
        const width = next.sub(edge).toVar();
        const offset = jitter.mul(mix(1, 0.24, local)).add(local.mul(0.38));
        const point = eye.add(ray.mul(start.add(edge).add(width.mul(offset)))).toVar();
        const h = point.y.add(dropAt(point)).sub(base).div(extent).toVar();
        const q = weather(point.xz).toVar();
        const fine = cheap ? float(0) : lobes(vec3(q.x, h.mul(0.32).sub(folds.mul(0.0032)), q.y).mul(3.4)).mul(mix(0.2, 0.02, wide));
        const p0 = vec2(q.x.mul(stretch), q.y);
        const { broad, column } = bankColumn(p0, folds);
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
        const shape = mass(q, h, column, seal, damping).add(fine);
        const profile = smoothstep(0, mix(0.16, 0.08, noon), h).mul(smoothstep(0.85, 1, h).oneMinus());
        // An isolated Worley peak must not seed a cloud in a clear column.
        const support = mix(1, smoothstep(-0.055, 0.13, column.sub(threshold)), seal);
        // Retain a wider filter for long strides even under the high sun.
        const lo = mix(mix(-0.08, -0.21, wide), mix(-0.04, -0.10, wide), noon);
        const hi = mix(mix(0.19, 0.42, wide), mix(0.15, 0.26, wide), noon);
        const body = smoothstep(lo, hi, shape).mul(profile).mul(support).toVar();
        const opacity = body.mul(width.min(cheap ? 395 : 150)).mul(density.negate()).exp().oneMinus().mul(alpha.oneMinus()).toVar();
        // Near light tap shares the weather column. The second sees
        // just the broad bank, as in the ground shadow.
        const near = cheap ? body : smoothstep(-0.10, 0.26,
          mass(q.add(solar.xz.mul(0.054)), h.add(solar.y.mul(103).div(extent)), column, seal, damping));
        // The long diffuse path sees the kilometre-scale weather field.
        const trans = cheap ? body.oneMinus().mul(0.62).add(0.086)
          : near.mul(-1.63).sub(smoothstep(-0.1, 0.45, broad.sub(threshold).sub(h.mul(h))).mul(1.2)).exp();
        const powder = body.mul(0.48).add(0.75);
        const scatter = trans.mul(powder).add(h.mul(0.21)).toVar();
        const crest = smoothstep(0.12, 0.65, h).mul(0.49);
        light.addAssign(opacity.mul(mix(scatter, scatter.mul(0.68).add(crest), noon)));
        alpha.addAssign(opacity);
        edge.assign(next);
        If(alpha.greaterThan(0.987).or(edge.greaterThanEqual(path)), () => { Break(); });
      });
      const rim = mix(vec3(2.87, 2.92, 3.02), mix(vec3(1.68, 0.77, 0.56), vec3(0.83, 0.68, 0.44), wisps), EVENING);
      const belly = mix(mix(vec3(0.23, 0.32, 0.48), vec3(0.48, 0.31, 0.31), sunset), mix(vec3(0.53, 0.57, 0.64), vec3(0.15, 0.19, 0.26), wisps), mist);
      const silver = ray.dot(solar).max(0).pow(14).mul(alpha.oneMinus()).mul(mix(1.55, 0.56, wisps)).mul(sunset.mul(-0.33).add(1));
      const colour = belly.mul(alpha).add(rim.sub(belly).mul(light)).add(rim.mul(silver.mul(alpha)));
      const lunar = light.mul(ray.dot(moon).max(0).pow(12)).mul(0.08);
      const night = mix(vec3(0.009, 0.015, 0.032), vec3(0.038, 0.051, 0.078), mist).mul(alpha).add(lunar);
      const fade = smoothstep(mix(7500, 520, wisps), mix(17700, 4600, wisps), start).oneMinus().mul(mix(0.39, 1, day.max(mist)));
      result.assign(vec4(mix(night, colour, day), alpha).mul(fade));
    });
    return result;
  })();
}
