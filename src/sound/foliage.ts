import { readPlant } from '../nanite-lib/gpu/plant-record.ts';
import type { NaniteForest } from '../forest/forest.ts';
import type { BuiltTree } from '../trees.ts';
import type { Valley } from './engine.ts';

type Point = { x: number; y: number; z: number };

// Keep just the centres of the low leaf cards, once per species. A trunk,
// a tall crown over the road and a coarse cover-map edge must stay silent.
export function lowLeaves({ src }: Pick<BuiltTree, 'src'>) {
  const { pos, vpl } = src.leaves;
  const points: number[] = [];
  let r = 0;
  for (let i = 0; i < pos.length; i += 3 * vpl) {
    const j = i + 3 * (vpl - 1);
    const y = (pos[i + 4] + pos[j + 1]) * .5;
    if (y > 7) continue;
    const x = (pos[i + 3] + pos[j]) * .5, z = (pos[i + 5] + pos[j + 2]) * .5;
    points.push(x, y, z);
    r = Math.max(r, x*x + z*z);
  }
  return { points: new Float32Array(points), radius: Math.sqrt(r) };
}

export function foliage(forest: Pick<NaniteForest, 'instA' | 'instB' | 'packed' | 'chunks'>,
  trees: Pick<BuiltTree, 'src' | 'low'>[], event: Valley['event']) {
  const low = trees.map((t) => t.low ?? lowLeaves(t));
  const near: number[] = [];
  let lastX = Infinity, lastZ = Infinity, age = 0, clear = 0, since = 10;
  let x = Infinity, z = Infinity, elapsed = 0;

  // One plant: x, y, z, scale, then its turn's cosine and sine and its type. A phone keeps the packed records only.
  const row = new Float32Array(8);
  function read(i: number) {
    if (forest.packed) return readPlant(forest.packed, i*4, row);
    for (let k = 0; k < 4; k++) { row[k] = forest.instA[i*4+k]; row[4+k] = forest.instB[i*4+k]; }
  }

  // Keep places in the live arrays, never a copy of the planted world.
  function list(p: Point) {
    near.length = 0;
    lastX = p.x; lastZ = p.z; age = 0;
    const { chunks } = forest;
    const box = chunks.box;
    for (let c = 0; c < chunks.count; c++) {
      const j = c * 6;
      if (!chunks.size[c] || box[j] > p.x+12 || box[j+3] < p.x-12 ||
          box[j+2] > p.z+12 || box[j+5] < p.z-12) continue;
      for (let i = chunks.start[c], end = i + chunks.size[c]; i < end; i++) {
        read(i);
        if (Math.abs(row[0]-p.x) > 16 || Math.abs(row[2]-p.z) > 16) continue;
        if (low[row[6]]?.points.length) near.push(i);
      }
    }
  }

  function contact(p: Point) {
    for (const i of near) {
      read(i);
      const [px, py, pz, scale, cos, sin, type] = row, leaf = low[type];
      if (!leaf || scale <= 0) continue;
      const dx = p.x-px, dz = p.z-pz, h = (p.y-py)/scale;
      if (h < 0 || h > 8 || dx*dx + dz*dz > (leaf.radius*scale+.43)**2) continue;
      // Invert draw.ts's instance transform. Wind and card tilt fit inside
      // the contact radius, approximately half a spray plus head clearance.
      const u = (dx*cos+dz*sin)/scale, v = (dz*cos-dx*sin)/scale;
      const q = leaf.points, limit = (.43/scale)**2;
      for (let j = 0; j < q.length; j += 3) {
        const du = q[j]-u, dv = q[j+2]-v;
        if (du*du + dv*dv + (q[j+1]-h)**2 < limit) {
          return Math.atan2(du*cos-dv*sin, -du*sin-dv*cos) * 180/Math.PI;
        }
      }
    }
  }

  return (dt: number, p: Point, active: boolean) => {
    since += dt; elapsed += dt; age += dt;
    if (!active) { x = Infinity; clear = 0; return; }
    if (elapsed < .028) return;
    const step = Math.hypot(p.x-x, p.z-z), speed = step/elapsed;
    const interval = elapsed;
    x = p.x; z = p.z; elapsed = 0;
    if (step > 3 || interval > .2) { clear = 0; return; }
    if (speed < .45) return;
    if (age > 2 || Math.hypot(p.x-lastX, p.z-lastZ) > 7) list(p);
    const bearing = contact(p);
    if (bearing === undefined) { clear += interval; return; }
    if (since > 2.4 && clear > .18) {
      event('brush', bearing, .35, Math.min(1.15, .65 + .043*speed));
      since = 0;
    }
    clear = 0;
  };
}
