import { weatherSky } from './sky/weather.ts';
import { nightSky } from './sky/night.ts';
import { Vector2 } from 'three/webgpu';
import { Fn, If, uniform, float, max, mix, smoothstep, vec2, vec3, texture } from 'three/tsl';
import type { Float, Vec3 } from './types.ts';
import { noiseAt } from './noise-map.ts';
import { sunPath, cycle, day } from './sky/hours.ts';
import { skyView, direct, SKY_SIZE, SKY_GAIN } from './sky/air.ts';

export const solar = sunPath;
export const EVENING = smoothstep(0.105, 0.438, solar.y).oneMinus();
export function sunlight() {
  const m = cycle.moonlight;
  if (solar.value.y < 0) return [0.045*m, 0.072*m, 0.13*m] as const;
  const [r, g, b] = direct(solar.value.y).map(c => c * Math.min(1, solar.value.y * 200) * (1 - 0.24 * cycle.clarity));
  return [r * 1.16, g * 1.11, b * 1.26] as const;
}
export const cirrusDrift = uniform(new Vector2());
// Wind shear pulls ice into streaks. Use only the broad envelope near the horizon.
function cirrus(n: Vec3): Float {
  const p = n.xz.div(max(n.y, 0).add(0.115)).add(cirrusDrift).toVar();
  const flow = noiseAt(p.mul(0.83)).mul(0.26).add(noiseAt(p.mul(2.18)).mul(0.06));
  const q = vec2(p.x.add(p.y.mul(0.4)), p.y.add(flow)).toVar();
  const cloud = noiseAt(q.mul(vec2(0.7, 1.7))).add(noiseAt(q.mul(vec2(1.6, 6.4))).mul(0.5));
  const fibres = noiseAt(q.mul(vec2(4.3, 26))).mul(0.26).add(noiseAt(q.mul(vec2(9.4, 54))).mul(0.12));
  return smoothstep(0.04, 0.82, cloud.add(fibres)).mul(smoothstep(0.015, 0.17, n.y));
}
/** The sky's colour (linear) towards `n`; `disc`: with the sun's own disc. */
export function skyAt(n: Vec3, disc: boolean): Vec3 {
  const y = max(n.y, 0).toVar(), k = max(n.dot(solar), 0).toVar();
  const a = n.xz.add(1e-5).normalize().dot(solar.xz.normalize()).mul(0.5).add(0.5).clamp(0, 1).toVar();
  const clear = clearSky(y, k, a);
  const cm = cirrus(n).toVar();
  const lit = mix(vec3(0.6, 0.62, 0.75), vec3(1.78, 0.83, 0.6), a.mul(0.8).add(k.pow(7).mul(0.2)));
  const cloud = mix(vec3(0.94, 0.96, 1), lit, EVENING);
  const out = weatherSky(n, mix(clear, cloud.mul(day), cm.mul(0.16)));
  if (!disc) return out;
  const low = smoothstep(0.015, 0.14, solar.y).oneMinus();
  const tint = mix(vec3(1, 0.62, 0.28), vec3(1, 0.34, 0.085), low);
  const disk = mix(k.pow(22000).mul(26), smoothstep(0.999941, 0.999975, k).mul(12), low);
  const glare = disk.add(k.pow(1400).mul(0.9)).add(k.pow(220).mul(0.36));
  return out.add(nightSky(n).mul(cm.mul(-0.25).add(1))).add(tint.mul(smoothstep(-0.012, 0.01, solar.y)).mul(glare).mul(float(1).sub(cm.mul(0.5))));
}

export function clearSky(y: Float, k: Float, a: Float): Vec3 {
  const air = texture(skyView, vec2(y, solar.y.max(0)).sqrt().mul((SKY_SIZE - 1) / SKY_SIZE).add(0.5 / SKY_SIZE)).level(float(0)).toVar();
  const phase = k.mul(k).mul(0.45).add(0.9);
  const scatter = air.rgb.mul(phase).mul(vec3(...SKY_GAIN)).add(air.a.mul(k.pow(14).mul(5).add(0.5)).mul(vec3(1, 0.84, 0.63)));
  // Keep the approved cream horizon, with a narrower warm band facing away from the sun.
  const vanilla = mix(vec3(1.25, 0.76, 0.43), vec3(2.5, 1.04, 0.36), a.pow(3));
  const blue = scatter.mul(mix(vec3(1), vec3(0.54, 0.78, 1.04), smoothstep(0.12, 0.83, y).mul(EVENING.oneMinus())));
  const daylight = mix(blue, vanilla, EVENING.mul(smoothstep(0, 0.28, y).oneMinus()).mul(1.32).min(1)).toVar();
  return Fn(() => {
    const result = daylight.toVar();
    If(solar.y.lessThan(0.17), () => {
      const night = mix(vec3(0.035, 0.055, 0.10), vec3(0.004, 0.009, 0.025), smoothstep(0, 0.6, y));
      // The anti-solar horizon falls inside Earth's shadow first. A thin
      // rose belt catches the last light immediately above the blue wedge.
      const edge = solar.y.negate().mul(1.25).add(0.034);
      const shade = smoothstep(-0.03, 0.05, y.sub(edge));
      const belt = smoothstep(0, 0.10, y.sub(edge).sub(0.04).abs()).oneMinus();
      const west = a.pow(5);
      const horizon = mix(vec3(0.12, 0.17, 0.32).add(belt.mul(vec3(0.36, 0.105, 0.075))), vec3(1.8, 0.54, 0.145), west);
      const dusk = mix(horizon, vec3(0.044, 0.092, 0.24), smoothstep(0.02, 0.45, y));
      const twilight = mix(vec3(0.036, 0.076, 0.165), dusk, mix(shade, float(1), west));
      result.assign(mix(night, mix(twilight, daylight, smoothstep(-0.01, 0.17, solar.y)), day));
    });
    return result;
  })();
}
