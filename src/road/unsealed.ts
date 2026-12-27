import { roadWater } from '../fields/rain.ts';
import { noiseAt } from '../noise-map.ts';
import { float, mix, select, smoothstep, vec3 } from 'three/tsl';
import type { Float, Vec3 } from '../types.ts';
import type { Road } from './field.ts';

// Loose fragments stay on the crown. In the wheel lines, pale limestone
// is ground into the clay and the profile is scoured into shallow troughs.
export function unsealed(road: Road, tone: Vec3, camber: Float, stone: Float, clod: Float, blot: Float, loose: Float, pool: Float) {
  const { r, side, gravel, track, width } = road;
  const lateral = r.sub(select(gravel, float(.82), float(.75))).toVar();
  const d = lateral.abs().add(blot.mul(.14)).add(clod.mul(.07)).toVar();
  // Sample separate stretches per wheel, fading the offset's effect at the crown.
  const scuff = noiseAt(road.world.mul(.18).add(side.sign().mul(13)), 0);
  const wear = mix(1, mix(.28, 1, smoothstep(-.38,.32,scuff)), select(track.or(gravel), smoothstep(.2,.54,r), float(0))).toVar();
  const wheel = float(1).sub(smoothstep(.115,.48,d)).mul(wear).toVar();
  const pale = vec3(.38,.321,.248);
  const clay = mix(vec3(.135,.072,.046), vec3(.265,.181,.11), smoothstep(-.44,.46,blot.add(stone.mul(.3))));
  const stoneRoad = mix(clay, pale, wheel.mul(.67).add(.16));
  // Dry in July: grey-beige dust in the wheel lines, dark only where the ground keeps damp.
  const dirt = mix(vec3(.142,.103,.072),vec3(.3,.236,.166), smoothstep(-.52,.5,blot.add(wheel.mul(.18))));
  // The same bowl has a dark damp margin and, only in its deepest part,
  // a level patch of reflected sky. More water collects in the wheel line.
  const pit = noiseAt(road.world.mul(1.22), 0).add(blot.mul(.31)).add(clod.mul(.085)).add(wheel.mul(.14)).toVar();
  const wet = pit.add(roadWater.mul(.13)).toVar();
  const bowl = smoothstep(.51,.78,wet).toVar();
  const flood = smoothstep(.785,.83,wet);
  pool.assign(select(gravel, flood, float(0)));
  loose.mulAssign(float(.75).add(clod.mul(.48)).sub(wheel.mul(.3)).sub(bowl.mul(.4)).clamp());
  const damp = smoothstep(-.28,.42,blot.negate().add(clod.mul(.16)));
  const centre = float(1).sub(smoothstep(-.19,-.035,road.gap));
  const rut = centre.mul(damp).mul(.26).mul(select(track,wear,float(1)));
  tone.assign(select(gravel, stoneRoad.mul(float(1).sub(bowl.mul(.63))), dirt.mul(float(1).sub(rut))));
  const lip = lateral.mul(-.55).mul(wear).mul(float(1).sub(smoothstep(.19,.5,d)));
  camber.assign(side.sign().mul(select(gravel, lip.add(.055).add(clod.mul(bowl).mul(.45)), select(track, lip.mul(damp.mul(2).add(1)), r.div(width).mul(-.075)))));
}

