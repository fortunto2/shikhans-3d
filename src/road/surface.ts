import { unsealed } from './unsealed.ts';
import { weather } from './asphalt.ts';
import { SEED } from '../seed.ts';
import { If, vec2, float, mix, positionWorld, select, smoothstep, vec3 } from 'three/tsl';
import { viewerPos } from '../planet.ts';
import type { Float, Vec2, Vec3 } from '../types.ts';
import { noiseAt } from '../noise-map.ts';
import { roadAt } from './field.ts';

export function surface(p: Vec2, bank: Float, water: Float) {
  const road = roadAt(p,true);
  const { r, width, gap, asphalt, gravel } = road;

  const dry = smoothstep(1, 6, bank).mul(float(1).sub(smoothstep(.1, .46, water)));
  // Pixel width measured across the road, not down its length. A long
  // grazing pixel should not blur both wheel lines together.
  const half = road.side.dFdx().abs().add(road.side.dFdy().abs()).mul(.52).clamp(.115, 1.4).toVar();
  // Seen from the summit, the two wheel lines vanish between pixels.
  // Merge the worn strip and shoulders there, retaining the grass spine
  // on the approach. Do not widen footpaths or change plant clearance.
  // The colours are dry earth's, as the near surface averages: red brown drew them as cuts from the summit.
  const high = select(road.track, smoothstep(32,126,viewerPos.y.sub(positionWorld.y)), float(0));
  const worn = mix(gap,r.sub(width.add(.32)),high);
  const paved = float(1).sub(smoothstep(half.negate(), half, worn)).mul(dry).toVar();
  const tar = float(1).sub(smoothstep(-.08, .06, r.sub(width)));
  const tone = select(asphalt, mix(vec3(.2,.163,.118), vec3(.18,.16,.146), tar),
    select(gravel, vec3(.242,.18,.124), mix(vec3(.215,.167,.117),vec3(.185,.163,.1),high))).toVar();
  return { road, paved, tone, dry };
}

// Aggregate smaller than a pixel merges into the binder. Explicit fades
// keep the material branch free of implicit derivatives.
export function finish(s: ReturnType<typeof surface>, dist: Float, pixel: Float, tilt: Vec2, lean: Vec3) {
  const { road, paved, tone } = s;
  const { world, gravel, asphalt } = road;
  // A cambered surface rolls into a drain on one side and a bank
  // on the other. Only rotate normals, keeping the surveyed mesh intact.
  const pool = float(0).toVar();
  const camber = float(0).toVar();
  If(asphalt.and(road.gap.lessThan(2.3)), () => {
    const sign = road.side.sign(), gap = road.gap;
    const drain = smoothstep(-.45,.38,gap).sub(smoothstep(.38,1.3,gap).mul(2)).add(smoothstep(1.3,2.3,gap));
    camber.assign(sign.mul(.027).mul(float(1).sub(smoothstep(-.7,0,gap)))
      .add(select(sign.greaterThan(0), drain.mul(.26), smoothstep(-.4,.35,gap).mul(float(1).sub(smoothstep(.45,1.9,gap))).mul(.22))));
  });
  const fade = float(1).sub(smoothstep(66,130,dist)).toVar();
  If(paved.greaterThan(0).and(dist.lessThan(130)), () => {
    const average = tone.add(0).toVar();
    const q = world.add(vec2(SEED % 97, SEED % 53)).toVar();
    const loose = select(gravel, float(1), float(.45)).toVar();
    const grit = (f: number) => noiseAt(q.mul(f), 0).mul(float(1).sub(smoothstep(.48, 1.8, pixel.mul(f)))).toVar();
    const sand = grit(95), chip = grit(39), stone = grit(16), clod = grit(6.3), blot = grit(.57);
    If(asphalt, () => weather(road, tone, pixel, chip, stone, blot, loose))
      .Else(() => unsealed(road, tone, camber, stone, clod, blot, loose, pool));
    // Within a crossing the unbroken mineral fines are in world space.
    // Only the two approaches keep their directional wear and camber.
    const shared = vec3(.205,.151,.105).mul(blot.mul(.28).add(stone.mul(.17)).add(1));
    tone.assign(mix(tone,shared,road.junction));
    camber.mulAssign(road.junction.oneMinus());
    pool.mulAssign(road.junction.oneMinus());
    const coarse = mix(.22, .64, loose);
    const light = sand.mul(.52).add(chip.mul(.38)).add(stone.mul(.52).add(clod.mul(.29)).mul(coarse)).add(blot.mul(.21));
    tone.mulAssign(light.add(1).max(.2));
    // Three scales of limestone in loose pockets. A darker socket
    // extends beyond the lit cap. The smallest chips barely clear it.
    const bed = smoothstep(-.21,.43,clod.add(blot.mul(.62))).mul(loose);
    const gritBed = stone.max(chip.mul(.84)).max(sand.mul(.72)).add(clod.mul(.15));
    const socket = smoothstep(.19,.45,gritBed).mul(bed);
    const cap = smoothstep(.38,.66,gritBed.add(chip.mul(.095))).mul(bed);
    tone.mulAssign(socket.mul(-.44).add(1));
    tone.addAssign(vec3(.206,.175,.132).mul(cap));
    const normal = vec2(chip.add(stone.mul(coarse)),sand.add(clod.mul(coarse))).mul(mix(.11,.23,loose));
    tone.assign(mix(average, tone, fade));
    tilt.assign(mix(tilt, normal.mul(fade), paved));
    lean.mulAssign(float(1).sub(paved));
  });
  tilt.addAssign(road.across.mul(camber.mul(fade).mul(s.dry)));
  return pool.mul(paved).mul(float(1).sub(smoothstep(14,40,dist))).toVar();
}
