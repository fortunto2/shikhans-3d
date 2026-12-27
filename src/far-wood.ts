// The woods of hills whose own trees are not here yet. A tree is planted only near the viewer (forest-window.ts: some three
// kilometres), and everything further stood bald. So one crown for every 23 m of wood, on all four hills, comes in a file
// (land/farwood.mjs plants the same forest and keeps the tallest tree of each cell): these are ordinary instances, drawn as the
// far trees are, and a square of them goes out when the real trees of its ground stand. The mapped woods round the hills have theirs
// too, as far as some eleven kilometres from the nearest hill: past that the haze has them.
import type { HillKey } from './hill.ts';
import { STEPS, withAutumn } from './autumn-cpu.ts';

/** A square is 2 x 2 planting tiles of its hill, CELLS x CELLS crowns at most: one run of the instance passes (chunks.ts, 2048). */
export const SQUARE = 1024, CELLS = 44, SIDE = 13, STEP = SQUARE / CELLS;
/** One crown stands for a whole cell of wood, so it is wider than its tree. What that adds above TALL metres is mostly sunk in the ground: a wide crown, not a giant. */
const TALL = 17, SUNK = .6;
/** Metres a byte of height can say. */
export const HIGH = 60;
export const HALF = 6400;
/** The country round the hills has squares too, on its stands' own tiles (country-stands.ts): so many tiles from Toratau west and north, so many squares east and south. */
export const COUNTRY = { i: -22, j: -64, across: 22, down: 44 };

export interface FarSquare { key: HillKey | 'country'; i: number; j: number; start: number; end: number }
/** `dx`, `dz`: sixteenths of the cell; `tall`: 255 is HIGH; `level`: the autumn step (autumn-cpu.ts); `y`: the ground, metres (each hill
 *  knows its own; a page's worker has the fine survey of one, and at the others' rims was a hundred metres off). */
export interface FarTree { cell: number; dx: number; dz: number; type: number; tall: number; level: number; y: number }

const BITS = CELLS * CELLS / 8; // bytes a square: which of its cells have a crown
const PLANES = 6; // bytes a crown: like beside like packs smaller

/** `names` are the file's own types; the squares follow the hills, then rows, each with its crowns in the order of their cells. */
export function writeFarWood(names: string[], squares: FarTree[][]): Uint8Array {
  const total = squares.reduce((n, s) => n + s.length, 0), head = new TextEncoder().encode(JSON.stringify(names)), map = 4 + head.length, at = map + squares.length * BITS;
  const out = new Uint8Array(at + total * PLANES), view = new DataView(out.buffer);
  view.setUint16(0, head.length, true);
  view.setUint16(2, squares.length, true);
  out.set(head, 4);
  let k = 0, ground = 0;
  squares.forEach((s, q) => {
    let last = -1;
    for (const t of s) {
      if (t.cell <= last || t.cell >= CELLS * CELLS) throw new Error('Cell ' + t.cell + ' after ' + last);
      last = t.cell;
      out[map + q * BITS + (t.cell >> 3)] |= 1 << (t.cell & 7);
      // (quarter metres up or down from the crown before, the sign in the lowest bit)
      const y = Math.round(t.y * 4), step = y - ground, climb = step < 0 ? -2 * step - 1 : 2 * step;
      ground = y;
      if (!(climb < 65536)) throw new Error('A step of ' + step / 4 + ' m');
      [t.dx << 4 | t.dz, t.type, t.tall, t.level, climb & 255, climb >> 8].forEach((byte, plane) => (out[at + total * plane + k] = byte));
      k++;
    }
  });
  return out;
}

/** The crowns as planted trees (8 floats each: planting.ts) in the page's frame. `every`: 2 keeps every second cell, wider (a phone). */
export function readFarWood(file: Uint8Array, keys: readonly HillKey[], centre: (key: HillKey) => { x: number; z: number },
  types: { names: Record<string, number>; heights: number[] }, every = 1): { data: Float32Array; squares: FarSquare[] } {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength), head = view.getUint16(0, true), n = view.getUint16(2, true);
  const names = JSON.parse(new TextDecoder().decode(file.subarray(4, 4 + head))) as string[], map = 4 + head, at = map + n * BITS, total = (file.length - at) / PLANES;
  const hills = keys.length * SIDE * SIDE;
  if (n !== hills + COUNTRY.across * COUNTRY.down || !Number.isInteger(total)) throw new Error(`Far wood of ${n} squares, ${total} crowns`);
  // (a phone grows fewer kinds: a missing one lends its height to the old birch)
  const own = names.map((name) => types.names[name] ?? types.names['Birch Old']);
  const data = new Float32Array(total * 8), squares: FarSquare[] = [];
  let k = 0, out = 0, ground = 0;
  for (let q = 0; q < n; q++) {
    const country = q >= hills, key = country ? 'country' : keys[Math.floor(q / (SIDE * SIDE))], across = country ? COUNTRY.across : SIDE, k0 = country ? q - hills : q % (SIDE * SIDE);
    const i = k0 % across, j = Math.floor(k0 / across), mid = centre(country ? 'toratau' : key as HillKey);
    const x0 = mid.x + (country ? COUNTRY.i * SQUARE / 2 : -HALF) + i * SQUARE, z0 = mid.z + (country ? COUNTRY.j * SQUARE / 2 : -HALF) + j * SQUARE, start = out / 8;
    for (let cell = 0; cell < CELLS * CELLS; cell++) {
      if (!(file[map + q * BITS + (cell >> 3)] & 1 << (cell & 7))) continue;
      const cx = cell % CELLS, cz = Math.floor(cell / CELLS), place = file[at + k], type = own[file[at + total + k]], level = file[at + total * 3 + k], climb = file[at + total * 4 + k] | file[at + total * 5 + k] << 8;
      ground += climb & 1 ? -(climb + 1) / 2 : climb / 2;
      const tall = file[at + total * 2 + k++] / 255 * HIGH * (every > 1 ? 1.25 : 1);
      if ((cx + cz) % every) continue;
      const x = x0 + (cx + ((place >> 4) + .5) / 16) * STEP, z = z0 + (cz + ((place & 15) + .5) / 16) * STEP, turn = (cell * 2.399963 + q) % 6.283185;
      data.set([x, ground / 4 - .6 - Math.max(0, tall - TALL) * SUNK, z, Math.min(3.9, tall / types.heights[type]), Math.cos(turn), Math.sin(turn), type, withAutumn(turn, level / STEPS)], out);
      out += 8;
    }
    if (out / 8 > start) squares.push({ key, i, j, start, end: out / 8 });
  }
  if (k !== total) throw new Error(`Far wood: ${k} of ${total} crowns read`);
  return { data: data.subarray(0, out), squares };
}

/** The planting tiles (n a side) a square stands for. */
export const tilesOf = ({ i, j }: { i: number; j: number }, n: number): number[] =>
  [[0, 0], [1, 0], [0, 1], [1, 1]].filter(([a, b]) => i * 2 + a < n && j * 2 + b < n).map(([a, b]) => (j * 2 + b) * n + i * 2 + a);
