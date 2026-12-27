// Small islands visible on the July photographs and the local summer
// mosaic. Two overlapping crowns keep the outlines off a perfect circle.
import source from './copses.json?raw';
import packed from './clear.bin?url&inline';

const copses: number[][] = JSON.parse(source);

// plantTile is synchronous. Inline the runs of harvested land as for the
// village mask so the workers never fetch another copy of the survey.
const bytes = atob(packed.slice(packed.indexOf(',')+1));
const runs = new Uint32Array(Uint8Array.from(bytes,c=>c.charCodeAt(0)).buffer);
// Workers keep a single bit per cell, including the willow fringe.
// A few thousand runs at startup avoid four neighbour reads per bush.
const plots = 1024*1024, bars = 512*1792;
const clear = new Uint8Array((plots+bars*2)/8);
function set(i: number) { clear[i>>3] |= 1<<(i&7); }
function has(i: number) { return !!(clear[i>>3] & (1<<(i&7))); }
for (const run of runs) {
  const start = run >>> 10, end = start + (run & 1023);
  for (let i=start;i<end;i++) {
    set(i);
    if (i>=plots) {
      set(i+bars-1); set(i+bars+1);
      set(i+bars-512); set(i+bars+512);
    }
  }
}

// Willows take root immediately behind the moving shingle. The final
// planting mask below removes any that fall on the bare side of the rim.
function bar(x: number,z: number, offset: number) {
  if (x> -500 || (z> -11600 && x> -2300) || x< -7680 || z>4656 || z< -24000) return false;
  return has(offset+Math.round((z+24000)/16)*512+Math.round((x+7680)/16));
}

export const willow = (x: number,z: number) => bar(x,z,plots+bars);

export function cropped(x: number, z: number) {
  if (bar(x,z,plots)) return true;
  if (Math.abs(x)>=6400 || Math.abs(z)>=6400) return false;
  return has(Math.floor(z/12.5+512)*1024 + Math.floor(x/12.5+512));
}

export function fieldCanopy(x: number, z: number, measured: number) {
  if (x < -1830 || x > -570 || z < -510 || z > 1160 || measured > 10) return measured;
  let height = measured;
  for (let i=0; i<copses.length; i++) {
    const c = copses[i], cx = c[0], cz = c[1], w = c[2], h = c[3];
    if (Math.abs(x-cx)>w || Math.abs(z-cz)>h) continue;
    const r2 = ((x-cx)/w)**2 + ((z-cz)/h)**2;
    height = Math.max(height, Math.min(12,(1-r2)*21));
  }
  return height;
}
