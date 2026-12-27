import { HILLS, hill } from './hill.ts';
import { keys, NORTH, SOUTH } from './survey.ts';
import { fbm, mulberry32 } from './noise.ts';
import { autumnAt, withAutumn } from './autumn-cpu.ts';
import { heightAt, PARCELS } from './valley.ts';
import { TILE, type PlantConfig, type TilePlants } from './planting.ts';

/** Metres past the surveyed strip; trees of their own stand there as far as STANDS from it (thinning out over the last ones). */
export const STANDS = 3100;
export const distance = (x: number, z: number) => Math.max(Math.abs(x) - 6400, NORTH - z, z - SOUTH);

// The 12.8 km tree pages follow the hill centres. They reach a little
// farther west than the rectangular height strip, and less far east.
const pages = keys.map(key => HILLS[key].at);
function inPage(x: number, z: number) {
  if (z < NORTH || z >= SOUTH) return false;
  let page = pages[0];
  for (const at of pages) if (Math.abs(z-at[1]) < Math.abs(z-page[1])) page = at;
  return Math.abs(x-page[0]) < 6400;
}

/** A stand's own number and seed: the tile whose west edge lies `i` tiles and whose north edge lies `j` tiles from Toratau. */
export const countryId = (i: number, j: number) => (j+60)*64+i+22;
// World-anchored tiles so a stand is the same from every starting hill.
export function countryTiles(add: (id: number, x: number, z: number) => void) {
  for (let j = -54; j < 15; j++) for (let i = -21; i < 21; i++) {
    const x = (i + .5) * TILE, z = (j + .5) * TILE, d = distance(x, z);
    if (d > -TILE / 2 - 1050 && d < 4300) add(countryId(i, j), x-hill.at[0], z-hill.at[1]);
  }
}

// Reuse the forest's existing instance slots, variants and impostor atlas.
// Yield between rows on slow devices instead of blocking on a dense stand.
export function* countryStand(cfg: PlantConfig, id: number, cx: number, cz: number, reach = STANDS): Generator<void, TilePlants> {
  const rnd = mulberry32(Math.imul(id, 0x79a31b7d) ^ cfg.salt);
  const n = 24, data = new Float32Array(n*n*8);
  const parcels = PARCELS.d;
  let k = 0, start = performance.now();
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      // The jitter spans two cells. Wrap at tile boundaries so a sparse
      // stand has neither regular rows nor gaps at the tile edges.
      const x = cx + (((i+2*rnd()+n-.5)%n)/n-.5)*TILE;
      const z = cz + (((j+2*rnd()+n-.5)%n)/n-.5)*TILE;
      const u = x + hill.at[0], v = z + hill.at[1], d = distance(u,v);
      if ((d < 1100 && inPage(u, v)) || d > reach + rnd()*950) continue;
      const col = Math.floor((u+40000+(rnd()-.5)*26)*.0256);
      const row = Math.floor((v+40000+(rnd()-.5)*26)*.0256);
      const code = parcels[row*2048+col];
      // Fractional bank pixels encode coverage after the 31st palette entry.
      const bank = code >= 35 && code < 43;
      if (!bank && (code < 24 || code >= 30)) continue;
      const centre = parcels[Math.floor((v+40000)*.0256)*2048+Math.floor((u+40000)*.0256)];
      if (centre === 30 || centre >= 44) continue;
      const stand = fbm(u/97, v/97, 2);
      if (!bank && rnd() > .51 + .66*stand) continue;
      const r = stand + (rnd()-.5)*.38, rot = rnd()*6.283;
      const name = bank ? 'Willow River' : r < .3 ? 'Birch Old' : r < .5 ? 'Lime Small'
        : r < .64 ? 'Oak Stand' : r < .76 ? 'Aspen Tall' : 'Maple Norway', type = cfg.names[name];
      const scale = Math.min(1.25, (8 + 9*stand + rnd()*7)/cfg.heights[type]);
      data[k++] = x; data[k++] = heightAt(x,z)-.6; data[k++] = z; data[k++] = scale;
      data[k++] = Math.cos(rot); data[k++] = Math.sin(rot); data[k++] = type;
      data[k++] = withAutumn(rnd()*6.28, autumnAt(x, z, rnd(), name));
    }
    if (performance.now()-start > .55) { yield; start = performance.now(); }
  }
  return { tile: id, trees: data.subarray(0,k), bushes: new Float32Array() };
}
