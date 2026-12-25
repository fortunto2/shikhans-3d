// Pack candidates into the tail of the existing card list. Rank small sets
// by distance, so GPU scheduling cannot decide which sprays get real blades.
import { atomicLoad, Fn, If, Loop, atomicAdd, uint, length, uvec2, smoothstep, float, instanceIndex, select, storage } from 'three/tsl';
import type { Uint, Vec3 } from '../types.ts';
import type { NaniteRenderer } from './renderer.ts';
import type { ViewBase, CullSet } from './types.ts';
import { LIST_CAP, SPRIG_TOTAL, patchArgs, minU } from './constants.ts';

const CAP = 2400; // batches of eight, including twigs and padding
const CANDIDATES = 512;
export const PATCH_START = 2 * LIST_CAP - CAP;
export const CARD_CAP = PATCH_START - CANDIDATES - LIST_CAP;
export const clusterId = (id: Uint) => id.bitAnd(0xffffff);
export const patchShare = (id: Uint) => float(id.shiftRight(24)).div(255);

export function appendSprigs(r: NaniteRenderer, v: ViewBase, phase: number,
  write: (index: Uint, slot: Uint, batch: Uint) => void,
  inst: Uint, c: Uint, cw: Vec3, slot: Uint) {
  const data = r.look.sprigs!, counters = v.ctr.atomic;
  const distance = length(cw.sub(v.lodPos));
  If(data.enabled.and(distance.lessThan(10)).and(r._meta(c).z.equal(0)), () => {
    const type = uint(r._b(inst).z), layer = uint(r.textures.leafLayerOf(type));
    const cards = r._meta(c).y.mul(2).div(uint(data.stride.element(type)));
    const batches = cards.mul(uint(data.groups.element(layer))).toVar();
    const index = atomicAdd(counters.element(SPRIG_TOTAL + phase), uint(1)).toVar();
    If(index.lessThan(CANDIDATES), () => {
      // 21 bits for the card list index, 11 for the batch count.
      write(index.add(LIST_CAP + CARD_CAP), slot.add(LIST_CAP).bitOr(batches.shiftLeft(21)), uint(distance.mul(1e6)));
    });
  });
  return uvec2(inst,c);
}

export function rankSprigs(v: ViewBase, phase: number, attr: CullSet['listAttr']) {
  const list = storage(attr,'uvec2',LIST_CAP * 2);
  const counters = v.ctr.atomic;
  return Fn(() => {
    const n = minU(atomicLoad(counters.element(SPRIG_TOTAL + phase)), CANDIDATES);
    If(instanceIndex.lessThan(n), () => {
      const candidate = (i: Uint) => list.element(i.add(LIST_CAP + CARD_CAP));
      const item = candidate(instanceIndex).toVar();
      const slot = item.x.bitAnd(0x1fffff), count = item.x.shiftRight(21);
      const first = uint(0).toVar();
      Loop({ start: uint(0), end: n, type: 'uint', condition: '<' }, ({ i }: { i: Uint }) => {
        const other = candidate(i);
        const nearer = other.y.lessThan(item.y).or(other.y.equal(item.y).and(i.lessThan(instanceIndex)));
        first.addAssign(select(nearer, other.x.shiftRight(21), uint(0)));
      });
      const end = first.add(count);
      const used = phase ? atomicLoad(counters.element(patchArgs(0)+1)) : uint(0);
      If(end.add(used).lessThanEqual(CAP).and(count.greaterThan(0)), () => {
        const start = atomicAdd(counters.element(patchArgs(phase)+1), count).toVar();
        const share = float(1).sub(smoothstep(7,10,float(item.y).mul(.000001)));
        const budget = float(1).sub(smoothstep(CAP * .66, CAP, float(end.add(used))).mul(smoothstep(2, 5, float(item.y).mul(.000001))));
        const fade = uint(share.mul(budget).mul(255).round());
        const entry = list.element(slot);
        entry.assign(uvec2(entry.x, entry.y.bitOr(fade.shiftLeft(24))));
        Loop({ start: uint(0), end: count, type: 'uint', condition: '<' }, ({ i }: { i: Uint }) => {
          list.element(start.add(i).add(PATCH_START)).assign(uvec2(slot, uint(i)));
        });
      });
    });
  })().compute(CANDIDATES,[64]);
}
