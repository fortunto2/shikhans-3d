import { viewerPos } from '../planet.ts';
import { noiseAt } from '../noise-map.ts';
import { across, furrows } from './rows.ts';
import { float, If, mix, positionWorld, select, smoothstep, vec2, vec3 } from 'three/tsl';
import { shingle } from './sand.ts';
import type { Float, Vec3 } from '../types.ts';
import { season } from '../autumn.ts';
import type { Field } from './atlas.ts';

export function harvest(f: Field, meadow: Vec3, slope: Float, slow: Float, tuft: Float, ground = true) {
  const { crop, edge, parcel } = f;
  // Most of the valley is no field: what follows costs only where something was sown. Screen steps cannot be taken in a branch.
  const dx = ground ? f.world.dFdx().toVar() : vec2(0), dy = ground ? f.world.dFdy().toVar() : vec2(0);
  // (the distance to the edge grows no faster than one walks; between two parcels it jumps)
  const away = ground ? edge.dFdx().abs().add(edge.dFdy().abs()).min(dx.length().add(dy.length())).toVar() : float(0);
  const land = vec3(meadow).toVar();
  If(crop.greaterThan(0), () => {
    const wheat = mix(vec3(.64,.373,.092), vec3(.33,.182,.065), season);
    const straw = mix(vec3(.792,.538,.218), vec3(.35,.218,.089), season);
    const hay = mix(vec3(.132,.203,.046),vec3(.265,.183,.058),season);
    // (grazed turf is dry green: as much green as red from orbit, a quarter more in a photograph of 2012 from the ground)
    const pasture = mix(vec3(.175,.2,.08),vec3(.26,.217,.083),season);
    const grain = select(crop.equal(1), wheat, select(crop.equal(2), straw,
      select(crop.equal(3), vec3(.118,.086,.06), select(crop.equal(4),hay,pasture))));
    const tone = grain.mul(parcel.mul(.618).fract().mul(.18).add(.91))
      .mul(slow.mul(.24).add(tuft.mul(.17)).add(1));
    const high = ground ? smoothstep(12,100,viewerPos.y.sub(positionWorld.y)) : 0;
    const fringe = edge.add(slow.mul(13).add(tuft.mul(5)).mul(high));
    const feather = smoothstep(0,48,edge.add(slow.mul(22)).add(tuft.mul(7)));
    const coverage = select(crop.equal(5),feather,smoothstep(.9,6.8,fringe)).mul(smoothstep(.38,.12,slope));
    const cut = tone.toVar();
    if (ground) {
      const footprint = dx.length().max(dy.length()).toVar();
      cut.mulAssign(furrows(f,footprint,dx,dy,away));
      If(crop.equal(2).and(footprint.lessThan(.12)), () => {
        // Crossed slivers, concentrated where the straw leaves the drum.
        const axis = vec2(f.angle.cos(),f.angle.sin());
        const q = vec2(across(f),f.world.dot(axis));
        const chips = noiseAt(q.mul(vec2(91,14)),0);
        const bits = noiseAt(q.add(q.yx.mul(.63)).mul(vec2(51,12)),0);
        const litter = chips.max(bits).mul(.61).add(.99);
        cut.mulAssign(mix(1,litter,smoothstep(.091,.012,footprint)));
      });
    }
    land.assign(mix(meadow, cut.mul(f.contact), coverage));
  });
  return ground ? shingle(f.world,land) : land;
}

