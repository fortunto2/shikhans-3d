// The fallen leaves, one layer per kind of tree (oak, ash, aspen, conifer), each a tileable map of that kind's leaves
// in three or four layers: the floor (floor.ts) lays the layer of the tree above over the soil. Per texel: red the
// height (cm / HEIGHT_CM, 0 = no leaf), green / blue the normal (as buildPBR's), alpha the leaf's key: it lies there
// if the amount fallen is over (key - 0.1) / 0.9 (the upper layers go first as the amount drops). The colour is the
// shader's (by the key: older below, and by the tree's autumn level). Conifer litter is sprays after the user's
// photo (a stem with short needles off both sides, rust brown, thick), at twice the resolution: 2.5 m a tile.
import { makeScatter, clamp, HEIGHT_CM, FLOOR_TILE } from './floor-maps.ts';

export const LEAF_KINDS = ['oak', 'ash', 'aspen', 'pine'] as const;
export type LeafKind = (typeof LEAF_KINDS)[number];
/** A layer's tile (m): the conifer sprays are finer. */
export const LEAF_TILE: Record<LeafKind, number> = { oak: FLOOR_TILE, ash: FLOOR_TILE, aspen: FLOOR_TILE, pine: FLOOR_TILE / 2 };

interface Kind {
  cells: number; // scatter grid per tile
  shares: number[]; // per layer, bottom up: share of cells with a leaf
  half: [number, number]; // half length (cm), min..max
  /** Whether (along -1..1, across in cm from the axis) is on the leaf, given its half length; its relief (cm) there. */
  shape(along: number, w: number, half: number, id: number): number | null;
}

// Sample the outline more finely than the largest leaf in the map.
// This keeps the lobed oak from evaluating two waves per texel.
function leafBlade(wide: number, outline: (t: number) => number): Kind['shape'] {
  const widths = Float32Array.from({ length: 513 }, (_, i) => outline(i / 256 - 1));
  return (t, w, half, id) => {
    const width = half * wide * (0.85 + id * 0.3) * widths[Math.round(t * 256 + 256)];
    if (width <= 0) return null;
    const across = w / width;
    if (Math.abs(across) >= 1) return null;
    const rib = Math.max(0, 1 - Math.abs(w) / 0.25);
    const vein = Math.max(0, 1 - Math.abs(((t * 3.5 - Math.abs(across) * 1.4) % 1 + 1) % 1 - 0.5) / 0.08);
    // One raised lip, curled more on dry leaves. Scale the cup
    // with the blade so the smallest do not turn into spikes.
    const edge = across * across;
    const lip = edge * edge * (.27 + across * (id - .5) * .5);
    return (edge * (.22 + id * .31) + lip + t * t * id * .35) * half / 4 + rib * .12 - vein * .04;
  };
}
const tipTaper = (t: number): number => Math.pow(Math.sin((t + 1) * Math.PI / 2), 0.85) * (t < 0 ? 1 : 1 - t * 0.25);

const KINDS: Record<LeafKind, Kind> = {
  // oak: long, with round lobes down both sides
  oak: { cells: 117, shares: [.92, .82, .70], half: [1.5, 4.5], shape: leafBlade(0.42, (t) => tipTaper(t) * (0.62 + 0.38 * Math.abs(Math.cos(t * Math.PI * 2.6)))) },
  // ash: small narrow leaflets, pointed at both ends
  ash: { cells: 117, shares: [.92, .82, .70], half: [1.5, 4.35], shape: leafBlade(.34, (t) => Math.pow(Math.sin((t + 1) * Math.PI / 2), 1.1)) },
  // aspen: round, heart-shaped at the stalk, a short point at the tip
  aspen: { cells: 102, shares: [.92, .82, .70], half: [1.5, 4.5], shape: leafBlade(0.61, (t) => Math.max(0, 1 - t * t) * (1 - 0.25 * t) * (1 - Math.max(0, t - 0.45) * 0.9) * (t < -0.75 ? 0.75 + (t + 1) : 1)) },
  // conifer sprays: a stem with short needles off both sides, leaning forward, shorter to the tip (cm, 2.5 m tile)
  pine: {
    cells: 40, shares: [0.9, 0.85, 0.8, 0.75], half: [3.5, 6],
    shape(t, w, half) {
      const a = (t + 1) * half, len = half * 2; // cm from the base
      if (Math.abs(w) < 0.16) return 0.25; // the stem
      const sn = 0.62, cs = 0.78, gap = 0.55; // needles 38 degrees off the stem, every 0.55 cm a side
      const a0 = a - Math.abs(w) * (cs / sn); // where the needle through this point leaves the stem
      if (a0 < 0) return null;
      const k = Math.round(a0 / gap), base = k * gap;
      const perp = Math.abs(a0 - base) * sn;
      const reach = Math.abs(w) / sn, nl = 1.5 * Math.sqrt(Math.max(0, 1 - base / len)) * (0.8 + ((k * 0.618) % 1) * 0.4);
      if (perp > 0.13 || reach > nl) return null;
      return 0.15 - reach * 0.05;
    },
  },
};

/** One kind's layer: RGBA texels, `size` square (floor-worker.ts: a worker each). */
export function leafLayer(kind: LeafKind, size: number, seed: number): Uint8ClampedArray<ArrayBuffer> {
  const K = KINDS[kind], n = size * size, tileCm = LEAF_TILE[kind] * 100, cm = tileCm / size;
  const height = new Float32Array(n), key = new Float32Array(n);
  // Walk each fallen leaf once. The denser broadleaf layers would
  // otherwise repeat 27 neighbour tests at every texel in every worker.
  K.shares.forEach((share, li) => {
    const layer = makeScatter(seed + li * 2, K.cells, share);
    const step = size / K.cells;
    for (let id = 0; id < K.cells ** 2; id++) {
      if (!layer.on[id]) continue;
      const cx = (id % K.cells + layer.cx[id]) * step;
      const cy = (Math.floor(id / K.cells) + layer.cy[id]) * step;
      const z = layer.size[id], half = K.half[0] + z * (K.half[1] - K.half[0]);
      const cs = layer.cos[id], sn = layer.sin[id], radius = half / cm;
      const r = (Math.imul(id + li * 7919 + seed, 2654435761) >>> 0) / 4294967296;
      const rank = .1 + .9 * Math.min(.999, (li + r) / K.shares.length);
      for (let y = Math.ceil(cy - radius); y < cy + radius; y++) {
        const py = (y - cy) * cm, row = ((y + size) % size) * size;
        const span = Math.sqrt(Math.max(0, half * half - py * py)) / cm;
        for (let x = Math.ceil(cx - span); x < cx + span; x++) {
          const px = (x - cx) * cm, t = (px * cs + py * sn) / half;
          if (Math.abs(t) >= 1) continue;
          const relief = K.shape(t, -px * sn + py * cs, half, layer.id[id]);
          if (relief === null) continue;
          const i = row + (x + size) % size;
          const top = .82 + li * .4 + z * .15 + relief;
          if (top <= height[i]) continue;
          height[i] = top;
          key[i] = rank;
        }
      }
    }
  });
  // normals from the heights (a leaf's edge falls off a little: its neighbours without a leaf count 0.3 cm lower)
  const out = new Uint8ClampedArray(n * 4), strength = 1 / (2 * cm);
  const at = (x: number, y: number, own: number) => {
    const hh = height[((y + size) % size) * size + ((x + size) % size)];
    return hh > 0 ? hh : own - 0.3;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x, h = height[i];
      // Empty texels must fail the key threshold. Zero would blend
      // towards the oldest layer and draw a ring around rejected leaves.
      if (h <= 0) { out[i * 4 + 3] = 255; continue; }
      const dx = (at(x + 1, y, h) - at(x - 1, y, h)) * strength, dy = (at(x, y + 1, h) - at(x, y - 1, h)) * strength;
      const len = Math.hypot(dx, dy, 1);
      out[i * 4] = Math.max(1, clamp(h / HEIGHT_CM, 0, 1) * 255);
      out[i * 4 + 1] = (-dx / len * 0.5 + 0.5) * 255;
      out[i * 4 + 2] = (dy / len * 0.5 + 0.5) * 255;
      out[i * 4 + 3] = key[i] * 255;
    }
  }
  return out;
}

/** All kinds' layers, one after the other (LEAF_KINDS order): a texture array's data. */
