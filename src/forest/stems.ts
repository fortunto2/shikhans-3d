import { readPlant } from '../nanite-lib/gpu/plant-record.ts';
// Trunks are solid: a walker and a horse go round them, the leaves give way (nearEye in nanite-lib/gpu/shading.ts). Before, the
// first recorded walk went straight through the middle of a hazel (forest/walks/WALK1, 26 Dec 2026).
// The stems near the viewer are listed again every few metres from the forest's own arrays, which follow him (src/forest-window.ts).
import { Vector3 } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { VARIANTS, isBush } from '../trees.ts';
import type { NaniteForest } from './forest.ts';

// A single walker footprint for the generated boughs. The bark shader knows
// their actual shape including wind and instance scale. No CPU branch list.
export const walker = uniform(new Vector3(0,-1e6,0));
export function partLimbs(p: Vector3, eye:number, walking:boolean) {
  walker.value.set(p.x,walking ? p.y-eye : -1e6,p.z);
}

const REACH = 16, MOVE = 9, AGAIN = 2000; // m listed round the viewer, m he goes before the next list, ms a list lasts
/** Metres round the axis at scale 1: a trunk by its height, a bush by the bundle its stems leave the ground in. */
const thick = VARIANTS.map((v) => (isBush(v) ? v.height * 0.12 : 0.06 + v.height * 0.013));
const bush = VARIANTS.map((v) => isBush(v));

type Source = Pick<NaniteForest, 'chunks' | 'packed' | 'instA' | 'instB'>;
let source: Source | null = null;
let near: { x: number; z: number; r: number; bush: boolean }[] = [];
let atX = Infinity, atZ = Infinity, listed = 0;

export function watchStems(forest: Source | null): void {
  source = forest;
  near = [];
  atX = atZ = Infinity;
}

function list(x: number, z: number): void {
  near = [];
  if (!source) return;
  const { chunks, packed } = source;
  const tmp = new Float32Array(8), a = packed ? tmp : source.instA, b = source.instB;
  for (let c = 0; c < chunks.count; c++) {
    const j = c * 6, box = chunks.box;
    if (!chunks.size[c] || box[j] > x + REACH || box[j + 3] < x - REACH || box[j + 2] > z + REACH || box[j + 5] < z - REACH) continue;
    for (let i = chunks.start[c], end = i + chunks.size[c]; i < end; i++) {
      if (packed) readPlant(packed, i * 4, tmp);
      const o = packed ? 0 : i * 4, k = packed ? tmp[6] : b[o + 2];
      if (Math.abs(a[o] - x) < REACH && Math.abs(a[o + 2] - z) < REACH && k in thick) near.push({ x: a[o], z: a[o + 2], r: thick[k] * a[o + 3], bush: bush[k] });
    }
  }
}

/** How far from the bark an eye must stay, m: nearer, the corner of its picture cuts into the trunk and shows the wood through it. */
export const clearance = (near: number, fov: number, aspect: number): number =>
  near * Math.hypot(1, Math.tan((fov * Math.PI) / 360) * aspect) + 0.04;

/** Moves `p` out of the stems, `room` metres clear of a trunk's bark, `bushes` of a bush (0: he goes through): it slides round. True if it touched one. */
export function clearStems(p: { x: number; z: number }, room: number, bushes = room, now = performance.now()): boolean {
  if (!source) return false;
  if (Math.hypot(p.x - atX, p.z - atZ) > MOVE || now - listed > AGAIN) {
    [atX, atZ, listed] = [p.x, p.z, now];
    list(p.x, p.z);
  }
  let hit = false;
  for (const s of near) {
    if (s.bush && !bushes) continue;
    const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz), need = s.r + (s.bush ? bushes : room);
    if (d >= need) continue;
    if (d < 1e-4) { // (in the very middle, put there by a jump: out to the east)
      p.x += need;
      hit = true;
      continue;
    }
    p.x += dx * (need / d - 1);
    p.z += dz * (need / d - 1);
    hit = true;
  }
  return hit;
}

// The picture still has momentum when the anchor starts sliding round the
// bark. Allow the walking stopping distance v²/(2a), roughly a palm plus 5 cm.
export function walkStems(p:Vector3,near:number,fov:number,aspect:number) {
  clearStems(p,clearance(near,fov,aspect)+.23,.3);
}
