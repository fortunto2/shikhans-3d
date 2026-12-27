import { If, mix, smoothstep, vec2, vec3 } from 'three/tsl';
import { noiseAt } from '../noise-map.ts';
import type { Float, Vec2, Vec3 } from '../types.ts';
import { hill } from '../hill.ts';
import { shoalMargin } from './atlas.ts';

export function shingle(world: Vec2, base: Vec3) {
  const margin = shoalMargin(world);
  const colour = base.toVar();
  If(margin.greaterThan(2), () => {
    const grain = noiseAt(world.mul(22),0), silt = noiseAt(world.mul(.09),0);
    const pale = vec3(.57,.464,.291).mul(grain.mul(.28).add(silt.mul(.19)).add(.94));
    const rim = margin.add(silt.mul(7));
    const gravel = smoothstep(.19,.58,grain.add(silt.mul(.26)));
    colour.assign(mix(base,pale.mul(gravel.mul(-.4).add(1)),smoothstep(5,18,rim)));
  });
  return colour;
}

export function sandbed(p: Vec2, d: Float, water: Vec3, turn: Float) {
  const width = shoalMargin(p.add(vec2(...hill.at))).sub(12).max(0);
  const reach = width.mul(.58).add(noiseAt(p.mul(.07),0).mul(3)).max(.1);
  const shoal = smoothstep(5,26,width).mul(smoothstep(-.07,.12,turn));
  const dry = smoothstep(-.37,-.08,d.div(reach));
  const shallows = mix(vec3(.064,.157,.104),vec3(.5,.397,.239),dry);
  return mix(water,shallows,shoal.mul(smoothstep(-1.1,-.35,d.div(reach))));
}
