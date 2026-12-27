import { writeFileSync } from 'node:fs';
import type { Tailor } from '../../src/people/mesh.ts';
import { body } from '../../src/people/body.ts';
import { coat } from './coat.ts';
import { distant } from './far.ts';
export function pack(m: Tailor) {
  const n = m.points.length, out = Buffer.alloc(8 + n * 12 + m.index.length * 2);
  out.writeUInt32LE(n);
  out.writeUInt32LE(m.index.length, 4);
  m.points.forEach((v, i) => {
    const p = 8 + 12 * i;
    v.toArray().forEach((x, k) => {
      out.writeInt16LE(Math.round(x * 14000), p + 2 * k);
      out[p + 6 + k] = m.shades[3 * i + k];
      out[p + 9 + k] = m.joints[3 * i + k];
    });
  });
  m.index.forEach((x, i) => out.writeUInt16LE(x, 8 + 12 * n + 2 * i));
  return out;
}

function make(id: number, level: number) {
  const m = body(id, {
    outer: coat,
    distant: level ? ((m, id, dye, skin, bulk) => distant(m, id, dye, skin, bulk, level === 1)) : undefined,
  });
  console.log(id, level, m.index.length / 3);
  return pack(m);
}
const data = Buffer.concat(Array.from({ length: 21 }, (_, i) => make(i % 7, Math.floor(i / 7))));
if (data.length > 2200000) throw Error(String(data.length));
writeFileSync('public/people/valley.bin', data);
