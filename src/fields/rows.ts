import { viewerPos } from '../planet.ts';
import { If, float, mix, positionWorld, smoothstep, vec2 } from 'three/tsl';
import type { Float, Vec2 } from '../types.ts';
import { strength, windClock } from '../wind/field.ts';
import { noiseAt } from '../noise-map.ts';
import type { Field } from './atlas.ts';

export function across(f: Field) {
  const axis = vec2(f.angle.cos(),f.angle.sin());
  const along = f.world.dot(axis);
  const lateral = f.world.dot(vec2(axis.y.negate(),axis.x));
  return lateral.add(along.mul(.007).sin().mul(2.4));
}

function wheel(station: Float) {
  const rut = station.div(24).fract().sub(.5).abs().mul(24).sub(.86).abs();
  return smoothstep(.34,.085,rut);
}

// The grass keep pass and the floor must agree at the base of each stalk.
export function flattened(f: Field) {
  return mix(wheel(across(f)),wheel(f.edge),smoothstep(26,16,f.edge));
}

// The outer passes follow the cut boundary, including islands of wood.
// Interior swaths run along the longest side. Fade each frequency before
// it aliases rather than making the rows wider at grazing angles.
// Called inside a branch, so the screen steps of the ground (dx, dy) and of the distance to the edge (away) come from outside it.
export function furrows(f: Field, pixel: Float, dx: Vec2, dy: Vec2, away: Float) {
  const { world, crop, edge } = f;
  const cross = across(f);
  const head = smoothstep(26,16,edge);
  // Use the footprint across the swath. Looking along the combine's
  // path should leave the parallel lines visible well into the distance.
  const aerial = smoothstep(12,100,viewerPos.y.sub(positionWorld.y));
  const line = (station: Float, step: Float) => {
    const span = step.toVar();
    const swath = station.mul(.7854).sin();
    const rake = station.mul(4.12).sin().mul(smoothstep(.86,.16,span));
    const marks = wheel(station).mul(smoothstep(.78,.16,span));
    const scar = mix(.36,.71,smoothstep(1,2,crop));
    const small = swath.mul(.074).add(rake.mul(.081)).sub(marks.mul(scar)).mul(smoothstep(6,1,span));
    // The tracks' dark soil and flattened fringe coincide at a distance.
    // Integrate the double lane into a wider, fainter ribbon before
    // the footprint covers both ruts. Avoid phantom tracks at infinity.
    const w = span.clamp(1,6);
    const d = station.div(24).fract().sub(.5).abs().mul(24);
    const rolled = smoothstep(w.add(1.2),.1,d).mul(float(.54).div(w.add(.7)));
    const paired = station.mul(.3927).sin().mul(.071);
    return small.add(paired.sub(rolled).mul(smoothstep(15,4,span)).mul(aerial));
  };
  const side = vec2(f.angle.sin().negate(),f.angle.cos());
  const rows = mix(line(cross,dx.dot(side).abs().add(dy.dot(side).abs())),line(edge,away),head);
  // Match the 5 m/s fronts in wind/field without adding its sampler
  // to the near floor. The stems themselves sample the full wind field.
  const wind = float(0).toVar();
  If(crop.equal(1), () => {
    const front = noiseAt(world.sub(vec2(-.922,-.388).mul(windClock.mul(5))).mul(.053),0);
    wind.assign(smoothstep(-.23,.44,front).sub(.45).mul(strength).mul(.14).mul(smoothstep(16,4,pixel)));
  });
  return rows.add(wind).mul(smoothstep(5,4,crop)).add(1);
}
