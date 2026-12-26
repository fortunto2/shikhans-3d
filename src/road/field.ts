import { noiseAt } from '../noise-map.ts';
import { StorageBufferAttribute } from 'three/webgpu';
import { If, Loop, smoothstep, float, select, storage, uint, vec2, vec4 } from 'three/tsl';
import type { Vec2, Uint } from '../types.ts';
import { hill } from '../hill.ts';
import { CELL, COLS, NORTH, ROWS, WEST, index, data } from './network.ts';

const cells = storage(new StorageBufferAttribute(index, 1), 'uint', index.length).toReadOnly();
const lines = storage(new StorageBufferAttribute(data, 4), 'vec4', data.length / 4).toReadOnly();

// Capsule distance gives round ends and continuous coverage through bends.
// Pick the nearest edge, so wider roads own the middle of a crossing.
export function roadAt(p: Vec2) {
  const world = p.add(vec2(...hill.at)).toVar();
  const ij = world.sub(vec2(WEST, NORTH)).div(CELL).floor().toVar();
  const id = uint(ij.y.mul(COLS).add(ij.x).clamp(0, COLS*ROWS-1)).toVar();
  const best = float(5).toVar(), hit = vec4(12, 0, 3, 0).toVar(), across = vec2(0).toVar();
  const entry = cells.element(id).toVar(), start = entry.bitAnd(0xffffff), end = start.add(entry.shiftRight(24)).toVar();
  Loop({ start, end, type: 'uint', condition: '<' }, ({ i }: { i: Uint }) => {
    const at = cells.element(i).toVar(), a = lines.element(at).toVar(), b = lines.element(at.add(1)).toVar();
    const q = world.sub(a.xy), axis = a.zw, right = vec2(axis.y.negate(), axis.x);
    const s = q.dot(axis).clamp(0, b.x).toVar(), d = q.sub(axis.mul(s)).length().toVar();
    const edge = d.sub(b.w);
    If(edge.lessThan(best), () => {
      best.assign(edge);
      hit.assign(vec4(select(q.dot(right).lessThan(0), d.negate(), d), b.y.add(s), b.z, b.w));
      across.assign(right);
    });
  });
  const side = hit.x, along = hit.y, kind = hit.z, width = hit.w;
  const r = side.abs(), asphalt = kind.lessThan(.5), track = kind.equal(2), gravel = kind.equal(1);
  const edge = select(track, r.sub(.75).abs().sub(.22), best.sub(select(asphalt, float(.94), float(0)))).toVar();
  const gap = edge.add(0).toVar();
  If(best.lessThan(3), () => {
    const broad = noiseAt(world.mul(.46), 0).toVar();
    If(kind.greaterThan(1.5), () => {
      // Stretches of less-used track grow over. The two wheel paths
      // wander together, maintaining a constant axle width.
      const bend = noiseAt(world.mul(.14), 0).toVar();
      const worn = side.add(bend.mul(select(track, float(.21), float(.48)))).abs();
      const lost = smoothstep(.28,.6,noiseAt(world.mul(.083), 0));
      gap.assign(select(track, worn.sub(.75).abs().sub(.207).add(lost.mul(.39)), worn.sub(width)));
    });
    If(gravel, () => {
      gap.assign(gap.max(float(.17).sub(r).add(broad.mul(.36))));
    });
    gap.addAssign(noiseAt(world.mul(3.7), 0).mul(.19).add(broad.mul(select(asphalt, float(.74), select(gravel, float(.15), float(.11))))));
  });
  return { gap, side, along, kind, width, r, asphalt, gravel, track, across, world };
}
export type Road = ReturnType<typeof roadAt>;

