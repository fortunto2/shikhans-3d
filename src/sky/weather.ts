// The civil clock can be scrubbed backwards. Derive each transition from
// the hour rather than storing the previous state or rolling per frame.
import { MathUtils, Vector2 } from 'three/webgpu';
import { Fn, If, mix, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { SEED, SALT } from '../seed.ts';
import { noiseAt } from '../noise-map.ts';
import { sunPath } from './hours.ts';
import type { Vec3 } from '../types.ts';

const shower = uniform(0);
const middle = uniform(new Vector2());
const flakes = uniform(0);
export const noon = uniform(0);
const humidity = (SALT % 1009) / 1009;
const arrival = 18 + humidity * 0.85;

export function evolve(hour: number, time: number, full: boolean) {
  const smooth = MathUtils.smoothstep;
  const morning = smooth(hour, 6.8, 10.5 + humidity);
  const afternoon = morning * (1 - smooth(hour, 16, 20));
  shower.value = full && SEED % 4 === 1 ? 1 - smooth(Math.abs(hour - arrival), .13, .77) : 0;
  middle.value.set(11, 24).multiplyScalar(time / 3600).addScalar(7 * humidity);
  // Leave the high sun to the wind-sheared cirrus. Keep morning and evening intact.
  noon.value = smooth(hour, 12, 13) * (1 - smooth(hour, 15, 17));
  flakes.value = full ? morning * (1 - smooth(hour, 17, 21)) * .16 * (1 - noon.value) : 0;
  return { afternoon, humidity, rain: shower.value };
}

export function weatherSky(n: Vec3, sky: Vec3) {
  return Fn(() => {
    const out = sky.toVar();
    If(flakes.greaterThan(0).and(n.y.greaterThan(.06)), () => {
      const p = n.xz.div(n.y.add(.07)).add(middle);
      const patch = noiseAt(p.mul(1.5), 0);
      const scale = p.mul(vec2(9, 14));
      const cells = noiseAt(scale, 0);
      const veil = smoothstep(.32, .94, cells.add(patch)).mul(smoothstep(.06, .3, n.y));
      out.assign(mix(out, vec3(1.48, 1.54, 1.62), veil.mul(flakes)));
    });
    If(shower.greaterThan(0).and(n.y.greaterThan(0)), () => {
      // The bow subtends 40–42 degrees about the antisolar point.
      // Modulate it by the same tilted curtain that scatters the light.
      const across = n.x.mul(sunPath.z).sub(n.z.mul(sunPath.x)).add(n.y.mul(.35));
      const p = vec2(across.add(middle.y.mul(.28)), n.y.mul(.15));
      const rain = noiseAt(p.mul(6), 0).mul(.32).add(noiseAt(p.mul(49), 0).mul(.12)).add(.74);
      const edge = smoothstep(.27, .82, across.abs()).oneMinus();
      const height = smoothstep(.16, .36, n.y).oneMinus();
      const away = smoothstep(.2, .6, n.xz.dot(sunPath.xz).negate());
      const veil = rain.mul(edge).mul(height).mul(away).mul(shower);
      const angle = n.dot(sunPath).negate();
      const bands = vec3(.742, .753, .764).sub(angle).abs().mul(61).oneMinus().max(0);
      out.assign(mix(out, vec3(.29, .36, .49), veil.mul(.88)).add(bands.mul(veil).mul(.35)));
    });
    return out;
  })();
}
