import { flattened, across } from './rows.ts';
import { shoalMargin } from './atlas.ts';
import { If, float, mix, select, smoothstep, vec3 } from 'three/tsl';
import { season } from '../autumn.ts';
import type { Field } from './atlas.ts';
import type { Float, Vec3 } from '../types.ts';

/** Adjust the existing lists, retaining the same seed, view culling and
 * wind packing. Type 1 is the grass shader's awned ear. */
export function cropStand(field: Field, gap: Float, wood: Float, wet: Float, slope: Float) {
  const { edge, crop } = field;
  const share = smoothstep(.15, 11, edge).mul(smoothstep(.4, 2.5, gap))
    .mul(smoothstep(.34,.08,wood.max(wet))).mul(smoothstep(.38,.12,slope)).mul(crop.min(1)).toVar();
  const wheat = crop.equal(1), stubble = crop.equal(2), soil = crop.equal(3), pasture = crop.equal(5);
  const grain = wheat.or(stubble);
  const standing = float(1).toVar();
  If(grain.and(share.greaterThan(.1)), () => {
    standing.assign(flattened(field).mul(-.83).add(1));
  });
  // A drill leaves rows of stiff, closely spaced stalks, about a
  // handspan apart. Keep some loose chaff between adjacent rows.
  const cut = select(stubble,share,float(0)).toVar();
  const row = float(1).toVar();
  If(cut.greaterThan(.01), () => {
    row.assign(smoothstep(-.74,-.09,across(field).mul(31.416).cos()).mul(.43).add(.57));
  });
  const height = select(wheat, mix(.8,.15,season), select(stubble,float(.12),
    select(pasture,float(.154),select(soil,float(.055),float(.57)))));
  const density = select(soil,float(.036), select(stubble,row.mul(standing),float(1)));
  return {
    share, cut, row,
    upright: share.mul(select(grain,float(.76),float(.26))),
    density: mix(1,density,share).mul(smoothstep(16,5,shoalMargin(field.world))),
    height: (original: Float, grown: Float, roll: Float) => mix(original,
      // The common root is buried by four centimetres.
      height.mul(standing).mul(roll.mul(.24).add(.88)).add(.04).mul(mix(grown,grown.sqrt(),cut)),share),
    ear: (sp: Float, pick: Float) => select(share.greaterThan(.5),
      select(wheat.and(pick.lessThan(season.oneMinus().mul(.67))),float(1),float(0)), sp),
    colour: (tip: Vec3, soilTone: Vec3, roll: Float) => {
      const straw = mix(vec3(.61,.341,.08),vec3(.38,.194,.065),season);
      const dry = mix(vec3(.92,.646,.259),vec3(.46,.28,.107),season);
      const blade = select(stubble,dry.mul(field.contact),select(wheat,straw,soilTone)).mul(roll.mul(.58).add(.78));
      return mix(tip,blade,share);
    },
  };
}
