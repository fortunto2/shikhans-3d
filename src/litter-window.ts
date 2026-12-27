import { readPlant } from './nanite-lib/gpu/plant-record.ts';
import { sampling } from './valley-flight.ts';
import type { NaniteForest } from './forest/forest.ts';
import type { createLitterMap } from './ground/litter-map.ts';
import type { TreeInstances } from './placement.ts';

// After the first eviction the original buckets contain recycled indices.
// Feed the existing litter generator just the resident crowns within reach,
// in world coordinates so deadfall still uses the same ground and road probes.
export function followLitter(forest: NaniteForest, litter: ReturnType<typeof createLitterMap>, original: TreeInstances) {
  const update = litter.update;
  const probe = new URLSearchParams(location.search).has('valleyFlight');
  function paint(cam: { x: number; z: number }, agl: number) {
    const start = probe ? performance.now() : 0;
    update(cam, agl);
    if (probe) sampling.paint += performance.now() - start;
  }
  let lastX = Infinity, lastZ = Infinity, dirty = false, changed = false;
  const { chunks, instA, instB } = forest;
  litter.update = (cam, agl) => {
    if (!changed) return paint(cam, agl);
    // Above the crowns the floor already blends to the canopy average.
    // Avoid building a half-metre litter map that is smaller than a pixel.
    if (agl > 120) return;
    const { x, z } = cam;
    // The generator yields between buckets. Replacing its indices while
    // it is suspended mixes two forests in the same floor texture.
    if (litter.painting) return paint(cam, agl);
    const moved = Math.max(Math.abs(x - lastX), Math.abs(z - lastZ)) > 96;
    if (dirty || moved) {
      dirty = false;
      lastX = x;
      lastZ = z;
      const selected: number[] = [];
      let count = 0;
      for (let i = 0; i < chunks.count; i++) {
        const j = i * 6, b = chunks.box;
        if (!chunks.size[i] || b[j] > x + 256 || b[j + 3] < x - 256 || b[j + 2] > z + 256 || b[j + 5] < z - 256) continue;
        selected.push(i);
        count += chunks.size[i];
      }
      const a = new Float32Array(count * 4), b = new Float32Array(count * 4);
      let offset = 0;
      for (const i of selected) {
        const start = chunks.start[i] * 4, end = start + chunks.size[i] * 4;
        if (forest.packed) {
          for (let j = start; j < end; j += 4) readPlant(forest.packed, j, a, offset+j-start, b, offset+j-start);
        } else {
          a.set(instA.subarray(start, end), offset);
          b.set(instB.subarray(start, end), offset);
        }
        offset += end - start;
      }
      const radius = (Math.max(Math.abs(x), Math.abs(z)) + 512) / 1.4;
      litter.plant({ ...original, packed: undefined, a, b, radius });
      // Give bucket creation and the first slice of painting separate frames.
      return;
    }
    paint(cam, agl);
  };
  return (x: number, z: number) => {
    changed = true;
    if (Math.abs(lastX - x) < 512 && Math.abs(lastZ - z) < 512) dirty = true;
  };
}
