import { readPlant } from './plant-record.ts';
// Coarse culling for the instance passes: the instances in runs of up to CHUNK consecutive ones (compact: the planting
// puts each tile's plants in Morton order, src/planting.ts), each with a box around its instances' bounding spheres. Per
// frame and view the CPU tests the boxes against the view (frustum, distance, the look's curvature) and the
// instance pass runs over the visible chunks' instances only. It was a thread per instance, 2.5M, for the camera and
// again for the sun's shadow map, which covers a few hundred metres.
import * as THREE from 'three/webgpu';

export const CHUNK = 2048; // instances (a power of two: the pass splits its thread index with a shift)
export const CHUNK_SHIFT = 11;
const EXTENT = 560; // m: a run is cut where its box would grow wider (into the next 512 m planting tile)
/** Two chunks a vec4 in a uniform array: under 64 KB (WebGPU's uniform binding limit) with room for the rest. */
export const MAX_CHUNKS = 7000;
const ALL = new URLSearchParams(location.search).get('chunks') === '0'; // (debug: every chunk, as if none were culled)

/**
 * The shadow view's second test: a caster matters only if its shadow can land in the camera's view. Its box, swept
 * `len` metres away from the sun (`dir`: towards the sun), must touch the camera's frustum.
 */
export interface CastTest {
  frustum: THREE.Frustum;
  dir: THREE.Vector3;
  len: number;
}

export class InstanceChunks {
  count: number;
  start: Uint32Array;
  size: Uint32Array;
  box: Float32Array; // per chunk: min x y z, max x y z (the spheres, uncurved)
  readonly maxHeight: number; // the tallest plant's height (m)
  readonly radius: number; // the curvature's (NaniteLook.curveRadius)

  /**
   * `a`, `b`: the instances (a: x y z scale, b: .., .., type, ..); `types`: (.., .., radius, height) per type;
   * `radius`: the curvature's R (points drop by d^2 / 2R from the viewer; Infinity: flat); from instance `wide` on a run may be twice as wide.
   */
  constructor(a: Float32Array, b: Float32Array, types: THREE.Vector4[], radius = Infinity, packed?: Uint32Array, wide = Infinity) {
    this.radius = radius;
    // (a bigger forest: wider runs, so they fit the uniform array)
    let extent = EXTENT, r = InstanceChunks.runs(a, b, types, extent, packed, wide);
    while (r.start.length > MAX_CHUNKS) r = InstanceChunks.runs(a, b, types, (extent *= 1.5), packed, wide);
    this.count = r.start.length;
    this.start = r.start;
    this.size = r.size;
    this.box = r.box;
    let h = 0;
    const height = Float64Array.from(types, (t) => t.w);
    for (let i = 0; i < (packed ?? a).length; i += 4) {
      const type = packed ? (packed[i+1] >>> 24) & 31 : b[i+2];
      const scale = packed ? (packed[i+2] >>> 18) / 4096 : a[i+3];
      h = Math.max(h, height[type] * scale);
    }
    this.maxHeight = h;
  }

  /** Split at eviction boundaries. Each slot keeps its original capacity,
   * while the visible prefix can shrink or be empty after replacement. */
  partition(ranges: { start: number; end: number }[]): number[][] | undefined {
    const starts: number[] = [], sizes: number[] = [], boxes: number[] = [];
    let c = 0;
    const groups = ranges.map(({ start, end }) => {
      const slots: number[] = [];
      while (start < end) {
        while (c + 1 < this.count && this.start[c + 1] <= start) c++;
        const stop = Math.min(end, this.start[c] + this.size[c]);
        if (stop <= start) throw new Error('Unordered instance ranges');
        slots.push(starts.length);
        starts.push(start);
        sizes.push(stop - start);
        for (let i = 0; i < 6; i++) boxes.push(this.box[c * 6 + i]);
        start = stop;
      }
      return slots;
    });
    if (starts.length > MAX_CHUNKS) return;
    this.count = starts.length;
    this.start = Uint32Array.from(starts);
    this.size = Uint32Array.from(sizes);
    this.box = Float32Array.from(boxes);
    return groups;
  }

  /** Recomputes the boxes of the chunks holding instances from `first` on (a late model's: its radius changed). */
  refit(a: Float32Array, b: Float32Array, types: THREE.Vector4[], first: number, words?: Uint32Array): void {
    const tmp = new Float32Array(8);
    for (let c = 0; c < this.count; c++) {
      const s = this.start[c], e = s + this.size[c];
      if (e <= first) continue;
      const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = s; i < e; i++) {
        if (words) readPlant(words, i * 4, tmp);
        const pos = words ? tmp : a, j = words ? 0 : i * 4;
        const t = types[words ? tmp[6] : b[j + 2]], sc = pos[j + 3], r = t.z * sc;
        const cx = pos[j], cy = pos[j + 1] + t.w * 0.5 * sc, cz = pos[j + 2];
        box[0] = Math.min(box[0], cx - r); box[1] = Math.min(box[1], cy - r); box[2] = Math.min(box[2], cz - r);
        box[3] = Math.max(box[3], cx + r); box[4] = Math.max(box[4], cy + r); box[5] = Math.max(box[5], cz + r);
      }
      this.box.set(box, c * 6);
    }
  }

  private static runs(a: Float32Array, b: Float32Array, types: THREE.Vector4[], narrow: number, words?: Uint32Array, wide = Infinity) {
    const n = (words ?? a).length / 4, tmp = new Float32Array(8);
    // (typed arrays and a type table: over 2.5M instances, Vector4 reads and array pushes were ~1 s of a phone's load)
    const rad = Float64Array.from(types, (t) => t.z), half = Float64Array.from(types, (t) => t.w * 0.5);
    const most = Math.ceil(n / CHUNK) * 4 + 64; // (runs also break at extent: grown when it runs out)
    let start = new Uint32Array(most), size = new Uint32Array(most), box = new Float32Array(most * 6);
    let m = 0, x0 = 0, y0 = 0, z0 = 0, x1 = 0, y1 = 0, z1 = 0, k = 0;
    const close = (): void => {
      box[m * 6] = x0; box[m * 6 + 1] = y0; box[m * 6 + 2] = z0; box[m * 6 + 3] = x1; box[m * 6 + 4] = y1; box[m * 6 + 5] = z1;
      size[m++] = k;
    };
    for (let i = 0; i < n; i++) {
      if (words) readPlant(words, i * 4, tmp);
      const pos = words ? tmp : a, j = words ? 0 : i * 4;
      const t = words ? tmp[6] : b[j + 2], s = pos[j + 3], r = rad[t] * s;
      const cx = pos[j], cy = pos[j + 1] + half[t] * s, cz = pos[j + 2], extent = i < wide ? narrow : narrow * 2;
      if (k > 0 && (i === wide || k === CHUNK || (x1 > cx + r ? x1 : cx + r) - (x0 < cx - r ? x0 : cx - r) > extent || (z1 > cz + r ? z1 : cz + r) - (z0 < cz - r ? z0 : cz - r) > extent)) {
        close();
        k = 0;
      }
      if (k === 0) {
        if (m === start.length) {
          const grow = <T extends Uint32Array | Float32Array>(arr: T, c: new (len: number) => T): T => { const g = new c(arr.length * 2); g.set(arr); return g; };
          start = grow(start, Uint32Array); size = grow(size, Uint32Array); box = grow(box, Float32Array);
        }
        start[m] = i;
        x0 = cx - r; y0 = cy - r; z0 = cz - r; x1 = cx + r; y1 = cy + r; z1 = cz + r;
      } else {
        if (cx - r < x0) x0 = cx - r;
        if (cy - r < y0) y0 = cy - r;
        if (cz - r < z0) z0 = cz - r;
        if (cx + r > x1) x1 = cx + r;
        if (cy + r > y1) y1 = cy + r;
        if (cz + r > z1) z1 = cz + r;
      }
      k++;
    }
    if (k > 0) close();
    return { start: start.slice(0, m), size: size.slice(0, m), box: box.slice(0, m * 6) };
  }

  /**
   * The chunks a view can see, as (first instance, count) into `out`, two a vec4; returns how many. Conservative, as the
   * instance pass tests each tree: its curved centre's sphere in the frustum, its uncurved distance from `lodPos`
   * minus its radius under `maxDist`. `viewer`: whom the curvature drops points from (the main camera).
   */
  visible(frustum: THREE.Frustum, viewer: THREE.Vector3, lodPos: THREE.Vector3, maxDist: number, out: THREE.Vector4[], cast: CastTest | null = null): number {
    let m = 0;
    const b = this.box, inv2R = 1 / (2 * this.radius), max2 = maxDist * maxDist;
    const { x: lx, y: ly, z: lz } = lodPos, { x: vx, z: vz } = viewer;
    const planes = frustum.planes;
    for (let c = 0, o = 0; c < this.count; c++, o += 6) {
      if (!this.size[c]) continue;
      const x0 = b[o], y0 = b[o + 1], z0 = b[o + 2], x1 = b[o + 3], y1 = b[o + 4], z1 = b[o + 5];
      if (!ALL) {
        // nearest point of the box to the LOD origin, past the fog?
        const dx = Math.max(x0 - lx, 0, lx - x1), dy = Math.max(y0 - ly, 0, ly - y1), dz = Math.max(z0 - lz, 0, lz - z1);
        if (dx * dx + dy * dy + dz * dz > max2) continue;
        // the curvature drops each point by its squared horizontal distance from the viewer / 2R
        const nx = Math.max(x0 - vx, 0, vx - x1), nz = Math.max(z0 - vz, 0, vz - z1);
        const fx = Math.max(vx - x0, x1 - vx), fz = Math.max(vz - z0, z1 - vz);
        const ylo = y0 - (fx * fx + fz * fz) * inv2R, yhi = y1 - (nx * nx + nz * nz) * inv2R;
        // outside a plane: the box's corner furthest along the plane's normal is behind it (Frustum.intersectsBox)
        let inside = true;
        for (let p = 0; p < 6 && inside; p++) {
          const { normal: nrm, constant } = planes[p];
          const px = nrm.x > 0 ? x1 : x0, py = nrm.y > 0 ? yhi : ylo, pz = nrm.z > 0 ? z1 : z0;
          inside = nrm.x * px + nrm.y * py + nrm.z * pz + constant >= 0;
        }
        if (!inside) continue;
        // (the shadow view) the box swept away from the sun: the extent along a plane's normal grows by the sweep's
        if (cast) {
          const { x: sx, y: sy, z: sz } = cast.dir, cp = cast.frustum.planes;
          for (let p = 0; p < 6 && inside; p++) {
            const { normal: nrm, constant } = cp[p];
            const px = nrm.x > 0 ? x1 : x0, py = nrm.y > 0 ? yhi : ylo, pz = nrm.z > 0 ? z1 : z0;
            const d = nrm.x * px + nrm.y * py + nrm.z * pz + constant;
            inside = Math.max(d, d - cast.len * (nrm.x * sx + nrm.y * sy + nrm.z * sz)) >= 0;
          }
          if (!inside) continue;
        }
      }
      // (floats: whole numbers to 2^24, exact)
      const pair = out[m >> 1];
      if (m % 2 === 0) pair.set(this.start[c], this.size[c], 0, 0);
      else (pair.z = this.start[c]), (pair.w = this.size[c]);
      m++;
    }
    if (m === 0) out[0].set(0, 0, 0, 0); // (one empty chunk: the pass is still dispatched)
    return Math.max(m, 1);
  }
}
