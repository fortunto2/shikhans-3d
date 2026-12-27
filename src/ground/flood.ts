import { course } from '../river/course.ts';
import { noiseAt } from '../noise-map.ts';
import { float, If, mix, positionWorld, smoothstep, vec2, vec3 } from 'three/tsl';
import type { Float, Vec2, Vec3 } from '../types.ts';

// The detailed bank raster ends at 31 m. For the flood belt use the same
// survey's centres and widths, clipped once per litter window. Red has
// three bits of leaf kind and five spare. Store the water level rounded
// down to half metres so we never flood the terrace above the 3 m mark.
export function floodLevels(cx: number, cz: number, reach: number) {
  const nearby = course.filter(q => Math.abs(q.x - cx) < reach + q.radius + 60
    && Math.abs(q.z - cz) < reach + q.radius + 60);
  if (!nearby.length) return;
  return (x: number, z: number) => {
    let d = 56, bits = 0;
    for (const q of nearby) {
      const r = (x - q.x) ** 2 + (z - q.z) ** 2;
      if (r >= (q.radius + d) ** 2) continue;
      d = Math.sqrt(r) - q.radius;
      bits = 8 * Math.min(31, 1 + Math.floor(q.level * 2));
    }
    return bits;
  };
}

// Reuse the lake material for small pools trapped in shallow hollows.
// All noise reads have explicit levels inside this nonuniform branch.
export function alluvium(p: Vec2, stage: Float, slope: Float, dist: Float, colour: Vec3, wet: Float) {
  const above = positionWorld.y.sub(stage.sub(1).mul(.5));
  If(stage.greaterThan(0).and(above.lessThan(3)).and(above.greaterThan(0)).and(dist.lessThan(80)), () => {
    const patch = noiseAt(p.mul(.34), 0).toVar(), grit = noiseAt(p.mul(42), dist.mul(.3).max(1).log2()).toVar();
    const wash = smoothstep(.13, .53, above).mul(smoothstep(2.42, 3, above).oneMinus())
      .mul(smoothstep(.09, .38, slope).oneMinus()).mul(smoothstep(45, 80, dist).oneMinus());
    const bar = noiseAt(p.mul(.098).add(17), 0);
    const silt = smoothstep(-.24, .15, patch.add(grit.mul(.14)).add(bar.mul(.8))).mul(wash);
    // Two scales of shrinkage cracks break the crust into irregular plates.
    const fissure = noiseAt(p.mul(4.3).add(grit.mul(.066)), 0).abs();
    const seam = noiseAt(p.mul(vec2(8.4, 6.2)).add(41), 0).abs();
    const split = smoothstep(.012, .059, fissure.min(seam.mul(1.8))).oneMinus().mul(smoothstep(2, 9, dist).oneMinus());
    const clay = vec3(.345, .287, .207).mul(grit.mul(.4).add(.93).add(bar.mul(.26)).sub(split.mul(.65)));
    const hollow = noiseAt(p.mul(.136), 0).add(patch.mul(.16)).sub(above.mul(.19));
    const pool = smoothstep(.26, .31, hollow).mul(wash).mul(smoothstep(.012, .085, slope).oneMinus());
    colour.assign(mix(mix(colour, clay, silt), vec3(.026, .038, .018), pool));
    wet.assign(wet.max(pool));
  });
}
