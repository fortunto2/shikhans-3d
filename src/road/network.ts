// Survey metres in Toratau's frame. A cell points into a compact list of
// segments, including the neighbours that can cast a shoulder into it.
import source from '../../land/roads.json?raw';
import { hill } from '../hill.ts';
import { setRoadClearance } from './clearance.ts';

// The planting workers query single points. Larger cells keep their
// private index small, while the GPU benefits from shorter lists.
export const CELL = typeof document === 'undefined' ? 128 : 32;
export const COLS = 16384 / CELL, ROWS = 28672 / CELL, WEST = -8192, NORTH = -24576;
const kinds = ['asphalt', 'gravel', 'dirt track', 'footpath'];
interface Line { kind: string; width: number; points: [number, number][] }

function network() {
  const lines: Line[] = JSON.parse(source);
  const count = lines.reduce((n, l) => n + l.points.length - 1, 0);
  const data = new Float32Array(count * 8);
  let end = 0;
  for (const { kind, width, points } of lines) {
    const k = kinds.indexOf(kind);
    if (k < 0) throw new Error('Unknown road ' + kind);
    let along = 0;
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1], dx = points[i][0] - x, dz = points[i][1] - z;
      const length = Math.hypot(dx, dz);
      if (!length) continue;
      data.set([x, z, dx / length, dz / length, length, along, k, k === 3 ? .23 : width * .5], end);
      along += length;
      end += 8;
    }
  }
  // Count first, then fill backwards so the counters become start offsets.
  const cells = COLS * ROWS;
  function visit(write: (cell: number, line: number) => void) {
    for (let i = 0; i < end; i += 8) {
      const x = data[i] - WEST, y = data[i+1] - NORTH, u = data[i+2], v = data[i+3], l = data[i+4];
      const margin = 9;
      const left = Math.max(0, Math.floor((x + Math.min(0, u*l) - margin) / CELL));
      const right = Math.min(COLS-1, Math.floor((x + Math.max(0, u*l) + margin) / CELL));
      const top = Math.max(0, Math.floor((y + Math.min(0, v*l) - margin) / CELL));
      const bottom = Math.min(ROWS-1, Math.floor((y + Math.max(0, v*l) + margin) / CELL));
      for (let row = top; row <= bottom; row++) for (let col = left; col <= right; col++) {
        const side = ((col+.5)*CELL - x)*v - ((row+.5)*CELL - y)*u;
        if (Math.abs(side) < CELL*.71 + margin) write(row*COLS + col, i/4);
      }
    }
  }
  const sizes = new Uint16Array(cells);
  let n = cells;
  visit(cell => { sizes[cell]++; n++; });
  if (n >= 1 << 24) throw new Error('Road index overflow');
  const index = new Uint32Array(n);
  // Only occupied cells need a header. Its high byte is the number
  // of segments, its low bits point past the list until we fill it.
  for (let i = 0; i < cells; i++) {
    const size = sizes[i];
    if (!size) continue;
    if (size > 255) throw new Error('Road cell overflow');
    index[i] = n | (size << 24);
    n -= size;
  }
  visit((cell, line) => index[--index[cell] & 0xffffff] = line);
  return { index, data };
}

export const { index, data } = network();

// Reserve the whole carriageway for woody plants and stones, including
// a margin for the wandering verge. Never plant a bush between two ruts.
export function clearance(x: number, z: number, margin = true) {
  x += hill.at[0];
  z += hill.at[1];
  const i = Math.floor((x - WEST) / CELL), j = Math.floor((z - NORTH) / CELL);
  if (i < 0 || j < 0 || i >= COLS || j >= ROWS) return 27.8;
  const entry = index[j * COLS + i], start = entry & 0xffffff;
  let best = 27.8;
  for (let p = start; p < start + (entry >>> 24); p++) {
    const a = index[p] * 4, dx = x - data[a], dz = z - data[a+1], u = data[a+2], v = data[a+3];
    const s = Math.min(data[a+4], Math.max(0, dx*u + dz*v));
    const extra = margin ? (data[a+6] === 0 ? 1.45 : .38) : 0;
    best = Math.min(best, Math.sqrt((dx - u*s)**2 + (dz - v*s)**2) - data[a+7] - extra);
  }
  return best;
}
if (typeof document !== 'undefined') setRoadClearance((x, z) => clearance(x, z, false));
