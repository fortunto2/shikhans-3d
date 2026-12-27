// © OpenStreetMap contributors, ODbL. land/houses.py documents the record layout.
// Inline for synchronous use by plant workers, which may already have jobs queued.
// (beside the code, not in public/: Vite's build does not inline a public file)
import { yearNow,today,houseDates } from '../years/index.ts';
import url from './houses.bin?url&inline';
export type Point = [number, number];
export interface House {
  kind: number; x: number; z: number; w: number; d: number; a: number; h: number;
  outline: Point[]; id: number; record:number;
}
export interface Way { kind: number; points: Point[] }
export const houses: House[] = [], ways: Way[] = [];
function decode() {
  const planting=typeof document==='undefined';
  const data = atob(url.slice(url.indexOf(',') + 1));
  if (!data.startsWith('VIL1')) throw Error('Bad village data');
  const words = new Int16Array(Uint8Array.from(data, c => c.charCodeAt(0)).buffer);
  let at = 2;
  const point = (): Point => [words[at++] / 2, words[at++] / 2 - 10400];
  while (at < words.length) {
    const kind = words[at++], count = words[at++];
    if (kind < 10) {
      const [x,z] = point(), w = words[at++]/10, d = words[at++]/10, a = words[at++]/10000, h = words[at++]/10;
      // Planting only needs the oriented box. Avoid retaining thousands
      // of polygon vertices and utility spans in every worker.
      const outline = planting ? [] : Array.from({length:count}, point);
      if(planting) at+=count*2;
      if (d > .6) houses.push({record:houses.length,kind,x,z,w,d,a,h,outline,id:Math.imul(x*2,73856093)^Math.imul(z*2,19349663)});
    } else if(planting && kind>13) at+=count*2;
    else ways.push({kind,points:Array.from({length:count}, point)});
  }
  if (at !== words.length) throw Error('Incomplete village data');
}
decode();


// These three OSM ruins are otherwise indistinguishable from garages.
// The fitted survey translates their original coordinates by about (−10,−21).
export function barrack(m:House) {
  return m.kind===4 && ((m.x===-372 && m.z===344.5) ||
    (m.x===-489 && m.z===289.5) || (m.x===-505 && m.z===317));
}
export function standing(m:House,date=yearNow) {
  return date===today || barrack(m) || houseDates[m.record]<=date-1900;
}
