import { If, Loop, cos, float, mix, select, sin, smoothstep, vec2, vec3, vec4 } from 'three/tsl';
import type { KeepRing, RingInputs, bladeSeed, bladeOf } from '../grass-keep.ts';
import { curve, detailPos } from '../planet.ts';
import { channel } from '../river/map.ts';
import { verge } from '../road.ts';
import { season } from '../autumn.ts';
import { isRep } from './blade-grid.ts';
import { noiseAt } from '../noise-map.ts';
import { colony } from './colony.ts';

// Continue the nearby three-part plants in flowers.ts with broad leaves
// on bent petioles. Adjacent grass rings use the same subset of roots, shade
// and wind. The grass vertex shader's second head profile opens halfway
// up the stalk, leaving a short point on a three-segment leaf.
export function emitHerb(r: KeepRing, inp: RingInputs, { at, rnd, ci }: ReturnType<typeof bladeSeed>,
  emit: (b: ReturnType<typeof bladeOf>) => void) {
  const { cover, dry } = colony(at);
  // Most candidates lie outside a patch. Avoid the terrain, river and
  // path reads on those before computing the leaf's arc.
  If(cover.greaterThan(rnd(9)), () => {
    const y = inp.ground.relief(at).toVar(), soil = inp.ground.soil(at).toVar(), wet = soil.z.toVar();
    channel(at, y, wet);
    const base = vec3(at.x, y.sub(.028), at.y).toVar();
    const d = base.sub(detailPos).length().toVar();
    const split = r.k === 0 ? r.radius : r.inner;
    const swap = rnd(11).lessThan(smoothstep(split * .8, split, d).oneMinus());
    const keep = r.k === 0 ? swap : r.k === 2 ? rnd(17).greaterThanEqual(smoothstep(split * .8, split, d).oneMinus())
      : swap.not().and(rnd(17).lessThan(smoothstep(r.radius * .8, r.radius, d).oneMinus()));
    const outer = r.k === 2 ? r.inner : r.k === 1 ? r.radius : r.radius * (32 / 13);
    const envelope = smoothstep(3.6, 7, d).mul(smoothstep(outer, outer * 1.3, d).oneMinus())
      .mul(smoothstep(0, .46, cover.sub(rnd(9)))).mul(smoothstep(.05, .28, soil.x)).toVar();
    const drawn = keep.and(envelope.greaterThan(.01)).and(wet.lessThan(.24)).and(soil.y.max(soil.w).lessThan(.3))
      .and(inp.view.mul(vec4(curve(base), 1)).z.lessThan(1));
    If(drawn, () => {
      const clear = verge(at).gap.greaterThan(.34).toVar();
      // The far tuft grows from one in four roots while the fine
      // shoots shrink. Both sides of the ring boundary use this shape.
      const tuft = smoothstep(.42, .70, d.div(outer)).toVar();
      const yaw = rnd(4).mul(6.2832).toVar();
      if (r.k > 0) {
        const scale = envelope.mul(tuft).toVar();
        const show = clear.and(scale.greaterThan(.01));
        emit({ drawn: r.k === 1 ? show.and(isRep(ci, 1)) : show, base,
          height: scale.mul(mix(.32, .51, rnd(3))).toVar(), width: scale.mul(mix(.15, .26, rnd(10))),
          lean: vec2(cos(yaw), sin(yaw)), tilt: float(.49), bendK: float(.91), flutter: rnd(6).mul(.92).add(.04),
          through: float(.085), tip: mix(vec3(.135, .26, .059), vec3(.22, .15, .048), season.mul(.78)), rootDark: float(.57) });
        if (r.k === 2) return;
      }
      const live = envelope.mul(tuft.oneMinus()).toVar();
      // Moisture groups neighbours into different habits. Open shoots
      // stand above the broad, short leaves that creep along the ground.
      const habit = noiseAt(at.mul(.56).add(11), 0).add(dry.mul(.41)).add(rnd(15).sub(.5).mul(.26)).toVar();
      const fern = habit.lessThan(-.39), tall = habit.greaterThan(.17);
      const angle = select(tall, mix(.14, .41, rnd(5)), mix(.69, .97, rnd(5)));
      const arc = select(tall, mix(.51, .98, rnd(8)), mix(.74, 1.06, rnd(8)));
      const span = select(tall, mix(.28, .45, rnd(3)), mix(.21, .36, rnd(3))).mul(live);
      const breadth = select(tall, mix(.043, .081, rnd(10)), mix(.11, .18, rnd(10))).mul(live);
      const hue = dry.mul(.91).add(rnd(13).mul(.49)).add(.23).clamp();
      const green = mix(vec3(.055, .136, .065), vec3(.182, .254, .044), hue)
        .mul(mix(.83, 1.27, rnd(14))).mul(select(tall, float(1.12), float(.96)));
      const tip = mix(green, vec3(.22, .15, .048), season.mul(.78).min(1));
      const phase = rnd(6).mul(.92).add(.04);
      const flutter = phase.add(select(fern.or(tall), float(0), float(4))).toVar();
      // Replace seven individual blades by a spine and three pairs
      // of pinnae. Keep the same packed list and expected blade count.
      If(clear.and(live.greaterThan(.01)).and(fern.not().or(rnd(16).lessThan(1 / 7))), () => {
        const length = mix(.39, .54, rnd(3)).mul(live).toVar();
        const dir = vec2(cos(yaw), sin(yaw)).toVar();
        Loop({ start: 0, end: select(fern, float(7), float(1)).toInt(), type: 'int' }, ({ i }) => {
          const k = float(i), pinna = k.greaterThan(0);
          const t = k.mul(.5).ceil().mul(.195).add(.18);
          const mid = t.mul(.61).add(.34);
          const walk = length.mul(t);
          const anchor = vec3(dir.x.mul(sin(mid)), cos(mid), dir.y.mul(sin(mid))).mul(walk);
          const turn = yaw.add(select(pinna, k.mod(2).mul(2).sub(1).mul(1.12), float(0))).toVar();
          const leaf = length.mul(t.mul(-.26).add(.46));
          const height = select(fern, select(pinna, leaf, length), span).toVar();
          const width = select(fern, select(pinna, leaf.mul(.32), length.mul(.056)), breadth);
          const tilt = select(fern, select(pinna, float(.96), float(.34)), angle);
          const bendK = select(fern, select(pinna, float(.85), float(1.22)), arc);
          emit({ drawn, base: base.add(select(pinna, anchor, vec3(0))).toVar(), height, width,
            lean: vec2(cos(turn), sin(turn)), tilt, bendK, flutter, through: float(.085), tip, rootDark: float(.46) });
        });
      });
    });
  });
}
