import { float, mix, smoothstep, vec2, vec3 } from 'three/tsl';
import type { Float, Vec3 } from '../types.ts';
import { noiseAt } from '../noise-map.ts';
import type { Road } from './field.ts';
import { SEED } from '../seed.ts';

export function weather(road: Road, tone: Vec3, pixel: Float, chip: Float, stone: Float, blot: Float, loose: Float) {
  const { side, along, r, width } = road;
  const y = along.add(SEED % 513);
  const wear = noiseAt(vec2(side.mul(1.8), y.mul(.29)), 0).toVar();
  const spall = noiseAt(vec2(side.mul(7), y.mul(2.8)), 0).toVar();
  const crackle = spall.mul(.31).add(stone.mul(.19)).add(chip.mul(.16)).toVar();
  const broken = wear.mul(.55).add(blot.mul(.44)).add(crackle).toVar();
  const lane = r.sub(1.62).abs().sub(.79).abs().add(broken.mul(.18));
  const wheel = float(1).sub(smoothstep(.07, .51, lane)).toVar();
  const pitch = smoothstep(.22,.49,broken.add(wheel.mul(.34))).toVar();
  const rim = width.sub(r).add(broken.mul(.45)).add(crackle.mul(.32)).sub(.16).toVar();
  const seal = smoothstep(-.06,.06,rim).toVar();
  loose.assign(float(1).sub(smoothstep(-.14,.44,rim)).mul(.88).add(.12));
  // Expansion joints shift a metre or two either side of their nominal
  // station. Fine fissures widen to a pixel while losing opacity.
  const station = y.add(noiseAt(vec2(y.mul(.041), 3.6),0).mul(1.55));
  const cross = station.add(spall.mul(.022)).add(stone.mul(.009)).div(11).fract().sub(.5).abs().mul(11);
  const long = side.add(.32).add(wear.mul(.131)).add(crackle.mul(.068)).abs();
  const w = pixel.mul(.5).max(.008);
  const seam = float(1).sub(smoothstep(.003, w.add(.014), cross.min(long)))
    .mul(float(.013).div(w).min(1)).mul(.68);
  const stain = vec3(.22,.192,.158).mul(float(1).add(blot.mul(.2)).add(wear.mul(.08))
    .sub(wheel.mul(.155)).sub(pitch.mul(.41)).sub(smoothstep(2.74,3.46,r).mul(.24)));
  const clay = mix(vec3(.14,.111,.079), vec3(.262,.212,.155), smoothstep(-.43,.45,broken));
  const shoulder = mix(clay, vec3(.074,.061,.052), smoothstep(-.58,.1,rim));
  tone.assign(mix(shoulder, stain.mul(float(1).sub(seam)), seal));
}
