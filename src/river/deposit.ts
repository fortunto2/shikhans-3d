import { Fn, If, positionWorld, vec2, mix, smoothstep, vec3 } from 'three/tsl';
import type { Vec2, Vec3 } from '../types.ts';
import { noiseAt } from '../noise-map.ts';

export const deposit = Fn(([p, b, colour]: [Vec2, Vec3, Vec3]) => {
  const result = colour.toVar();
  If(b.x.lessThan(11).and(b.x.greaterThan(-9)), () => {
    // Include elevation on the cut so the grain doesn't stretch up a vertical face.
    const face = p.add(vec2(.82, -.27).mul(positionWorld.y.sub(b.z).mul(b.y)));
    const grain = noiseAt(face.mul(85), 0).toVar(), fleck = noiseAt(face.mul(12), 0).toVar(), patch = noiseAt(p.mul(.65), 0).toVar();
    const d = b.x.add(patch.mul(.5)).add(fleck.mul(.12));
    const edge = smoothstep(-.65, .6, d.sub(mix(8, 1.86, b.y)));
    const wet = smoothstep(-.16, 3.6, d.add(patch.mul(.51)));
    // Waning water sorts dark grit into narrow seams parallel to the wet line.
    const wash = noiseAt(vec2(p.x.add(p.y).mul(.93), d.mul(2.4).add(patch.mul(.55))), 0);
    const gravel = smoothstep(.08, .52, grain.add(fleck.mul(.57)).add(wash.mul(.54)));
    // Wind and receding water leave broken ridges parallel to the last high water.
    const phase = b.x.mul(35).add(p.x.add(p.y).mul(11)).add(patch.mul(7)).add(fleck.mul(.74)).toVar();
    const train = smoothstep(-.19, .36, patch.add(wash.mul(.41))).mul(smoothstep(.1, 1, d));
    const ripples = phase.sin().add(phase.mul(2).sin().mul(.42)).mul(train);
    const placer = smoothstep(.18, .57, wash.add(grain.mul(.29)).add(patch.mul(.18)));
    const sand = mix(vec3(.069, .053, .036), vec3(.46, .366, .248), wet)
      .mul(wash.mul(.18).add(1).sub(gravel.mul(.54)).sub(placer.mul(.12)).add(ripples.mul(.135)))
      .mul(vec3(1.09, 1.02, .93));
    const soil = sand.toVar();
    If(b.y.greaterThan(.01), () => {
      const h = positionWorld.y.sub(b.z).add(patch.mul(.11)).add(fleck.mul(.017)).toVar();
      const bankHeight = b.y.mul(2.15).add(.16);
      const humus = smoothstep(-.52, -.11, h.sub(bankHeight).add(grain.mul(.057)));
      const soaked = smoothstep(.015, .48, h);
      const stratum = smoothstep(.14, .28, h.add(patch.mul(.12)))
        .sub(smoothstep(.55, .68, h)).add(smoothstep(1.14, 1.21, h).sub(smoothstep(1.36, 1.48, h)));
      const beds = noiseAt(vec2(p.x.add(p.y).mul(.38), h.mul(7)), 0);
      const seam = noiseAt(vec2(p.y.mul(2), h.mul(46)), 0);
      const fissure = smoothstep(.34, .68, noiseAt(vec2(p.x.sub(p.y).mul(5.1).add(fleck.mul(.26)), h.mul(1.55)), 0));
      const loam = mix(vec3(.072, .039, .018), vec3(.244, .147, .081), beds.mul(.59).add(.51).clamp())
        .mul(fissure.mul(-.57).add(1)).mul(seam.mul(.24).add(.86)).mul(smoothstep(-.35, .85, d).mul(.55).add(.45));
      // Project gravel-sized clods onto a vertical plane. A dark recess below
      // each broken lip adds relief without a parallax march through the wall.
      const uv = vec2(p.x.mul(.81).sub(p.y), h);
      const crumb = noiseAt(uv.mul(32), 0).add(grain.mul(.45));
      const clod = noiseAt(uv.mul(vec2(7, 11)).add(crumb.mul(.19)), 0);
      const under = smoothstep(.13, .53, clod.add(crumb.mul(.39)));
      const lip = smoothstep(.16, .47, noiseAt(uv.mul(vec2(7, 11)).add(vec2(0, .19)), 0));
      const clay = loam.mul(lip.mul(.46).add(1).sub(under.mul(.69))).mul(crumb.mul(.68).add(1));
      // Narrow vertical shrinkage cracks expose the darker interior.
      const joint = noiseAt(vec2(uv.x.mul(4.7).add(crumb.mul(.085)), h.mul(1.24)), 0);
      const crack = smoothstep(.085, .012, joint.abs()).mul(smoothstep(-.2, .28, beds.add(crumb.mul(.25))));
      const wall = clay.mul(crack.mul(-.69).add(1)).mul(soaked.mul(.69).add(.31)).mul(vec3(1).sub(vec3(.61, .54, .58).mul(humus)))
        .mul(vec3(1).add(vec3(.42, .53, .7).mul(stratum)));
      soil.assign(mix(soil, wall, b.y));
    });
    const earth = soil.mul(grain.mul(.53).add(fleck.mul(.24)).add(patch.mul(.19)).add(1));
    result.assign(mix(earth, colour, edge));
  });
  return result;
});

