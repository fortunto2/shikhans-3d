import { BUILT } from './built/mask.ts';
import { stopSkin } from './years/skin.ts';
import { active, inPatch, onGrid, revision, yearNow, years, today } from './years/index.ts';
import { fineKey, fineWeight } from './valley.ts';
import { packPlant, readPlant } from './nanite-lib/gpu/plant-record.ts';
import { countryTiles, countryStand, countryId, distance, STANDS } from './country-stands.ts';
import type * as THREE from 'three/webgpu';
import type { NaniteForest } from './forest/forest.ts';
import type { PlantWindow } from './placement.ts';
import type { PlantReply, StartStream } from './plant-worker.ts';
import { forestTiles, TILE, tileGrid, type TilePlants } from './planting.ts';
import { hill, HILL_KEY, type HillKey } from './hill.ts';
import { bounds, centre, folder, keys } from './survey.ts';
import { haste, waits } from './jump.ts';
import { COUNTRY, SQUARE, tilesOf, type FarSquare } from './far-wood.ts';
import { gpuBackend } from './three-gaps.ts';
import { touch } from './crew.ts';

interface Tile {
  key: HillKey; id: number; x: number; z: number; d: number;
  country?: boolean; date?:number; resident: boolean; slots: number[];
}

function catalogue(radius: number) {
  const { origin, n } = tileGrid(radius), ids = forestTiles(radius);
  // Beyond the original disc the Belaya winds through dense woods.
  // These extra tiles draw from the same recycling pool as the interior.
  for (let id = 0; id < n * n; id++) {
    const x = origin + (id % n + .5) * TILE, z = origin + (Math.floor(id / n) + .5) * TILE;
    if (Math.hypot(Math.abs(x) + TILE / 2, Math.abs(z) + TILE / 2) > radius) ids.push(n * n + id);
  }
  const tiles: Tile[] = [];
  const initial = new Map<number, Tile>();
  for (const key of keys) {
    const { x, z } = centre(key), { min, max } = bounds(key);
    for (const id of ids) {
      const row = origin + (Math.floor(id / n) % n) * TILE;
      if (row >= max || row + TILE <= min) continue;
      const tile: Tile = { key, id, x: x + origin + (id % n + .5) * TILE, z: z + row + TILE / 2,
        d: Infinity, resident: key === HILL_KEY && id < n * n, slots: [] };
      if (tile.resident) initial.set(id, tile);
      tiles.push(tile);
    }
  }
  countryTiles((id, x, z) => tiles.push({ key: HILL_KEY, id, x, z, d: Infinity,
    country: true, resident: false, slots: [] }));
  return { tiles, initial };
}

// The CPU arrays are also read by the litter and diagnostic paths. Write the
// same records there and to the interleaved storage buffer, before culling.
function write(forest: NaniteForest, renderer: THREE.WebGPURenderer, slot: number, data: Float32Array, first: number, count: number, lifting=false) {
  const { instA, instB, chunks, typeValues } = forest;
  const start = chunks.start[slot];
  const backend = renderer.backend as unknown as { get(a: unknown): { buffer: GPUBuffer } };
  const target = backend.get(forest.inst.value).buffer;
  const { packed } = forest;
  if (packed && !lifting) {
    for (let j = 0; j < count; j++) {
      packPlant(packed, 4 * (start + j), data, 8 * (first + j));
      readPlant(packed, 4 * (start + j), data, 8 * (first + j));
    }
  }
  const src = packed ?? data, stride = packed ? 16 : 32;
  gpuBackend(renderer).device.queue.writeBuffer(target, start * stride, src.buffer as ArrayBuffer,
    src.byteOffset + (packed ? start : first) * stride, count * stride);
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let j = 0; j < count; j++) {
    const i = (first + j) * 8, o = (start + j) * 4;
    if (!packed) for (let k = 0; k < 4; k++) {
      instA[o + k] = data[i + k];
      instB[o + k] = data[i + 4 + k];
    }
    const info = typeValues[data[i + 6]], scale = data[i + 3], r = info.z * scale;
    const x = data[i], y = data[i + 1] + info.w * .5 * scale, z = data[i + 2];
    x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); z0 = Math.min(z0, z - r);
    x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); z1 = Math.max(z1, z + r);
  }
  chunks.box.set([x0, y0, z0, x1, y1, z1], slot * 6);
  chunks.size[slot] = count;
}

type Roots=Map<number,{data:Float32Array; base:Float32Array}>;
const zero=()=>0;
// The worker always supplies today's survey heights. Remember the exact
// burial of each root, and move the instance and its chunk box together.
export function carryRoots(forest:NaniteForest,renderer:THREE.WebGPURenderer,roots:Roots,slot:number) {
  const pit=centre('shakhtau'), {chunks,instA,instB,packed}=forest;
  const size=chunks.size[slot],start=chunks.start[slot];
  // (a square of far crowns that is out keeps its entry: it comes back in the height it left in, maybe in another year)
  if(!size)return;
  let entry=roots.get(slot);
  if(!entry){
    if(!active)return;
    const probe=packed?new Float32Array(8):undefined;
    let inside=false;
    for(let j=0;j<size;j++){
      const k=4*(start+j);
      if(packed)readPlant(packed,k,probe!);
      const a=probe??instA,i=probe?0:k;
      if(inPatch(a[i]-pit.x,a[i+2]-pit.z)){inside=true;break;}
    }
    if(!inside)return;
    const data=new Float32Array(size*8),base=new Float32Array(size);
    for(let j=0;j<size;j++){
      const k=4*(start+j);
      if(packed)readPlant(packed,k,data,j*8);
      else for(let i=0;i<4;i++){data[j*8+i]=instA[k+i];data[j*8+i+4]=instB[k+i];}
      base[j]=data[j*8+1];
    }
    entry={data,base};
    roots.set(slot,entry);
  }
  const {data,base}=entry, fine=fineKey==='shakhtau'?fineWeight:0;
  let dirty=false;
  for(let j=0;j<size;j++){
    const i=j*8,x=data[i]-pit.x,z=data[i+2]-pit.z;
    if(!inPatch(x,z))continue;
    const dy=active? (fine?fine*onGrid(x,z,false,zero):0)+(fine<1?(1-fine)*onGrid(x,z,true,zero):0):0;
    // Quantise directly from the saved root. The other 110 bits (including
    // scale above y in word two) never go through a float round trip.
    const y=packed?Math.round((base[j]+dy)*256)/256:Math.fround(base[j]+dy);
    if(y===data[i+1])continue;
    if(packed){
      const k=4*(start+j)+2;
      packed[k]=(packed[k]&~0x3ffff)|(y*256+32768);
    }
    dirty=true;
    data[i+1]=y;
  }
  if(dirty)write(forest,renderer,slot,data,0,size,true);
  if(!active)roots.delete(slot);
}

// (where the stands thin out the crowns stay for good: they are what one sees behind them)
function standsOf({ i, j }: FarSquare) {
  const a = COUNTRY.i + 2 * i, b = COUNTRY.j + 2 * j, ends = [0, SQUARE];
  if (ends.some(u => ends.some(w => distance(a * TILE + u, b * TILE + w) > STANDS))) return [];
  return [countryId(a, b), countryId(a + 1, b), countryId(a, b + 1), countryId(a + 1, b + 1)];
}

export function followForest(renderer: THREE.WebGPURenderer, forest: NaniteForest, { request, runs }: PlantWindow, changed: (x: number, z: number) => void) {
  const { chunks } = forest, groups = chunks.partition(runs);
  if (!groups) {
    console.warn('Forest streaming disabled: chunk partition exceeded capacity');
    waits.push({ name: 'forest capacity', ready: () => false });
    return;
  }
  const capacity = chunks.size.slice(), free: number[] = [];
  const { tiles, initial } = catalogue(request.cfg.radius);
  const roots:Roots=new Map(), pit=centre('shakhtau');
  const slope=(t:Tile)=>t.key==='shakhtau' && !t.country && Math.abs(t.x-pit.x)<1856 && Math.abs(t.z-pit.z)<1400;
  // The squares of far crowns (far-wood.ts): each out while the real trees of all its ground stand.
  const squares: { slots: number[]; ground: Tile[]; lifted: boolean }[] = [], side = tileGrid(request.cfg.radius).n;
  const place = new Map<string, Tile[]>();
  for (const t of tiles) {
    const at = t.country ? `country ${t.id}` : `${t.key} ${t.id % (side * side)}`, here = place.get(at);
    if (here) here.push(t); else place.set(at, [t]);
  }
  groups.forEach((slots, i) => {
    const { far, tile } = runs[i];
    if (!far) return void initial.get(tile)!.slots.push(...slots);
    const ground = (far.key === 'country' ? standsOf(far) : tilesOf(far, side)).flatMap(id => place.get(`${far.key} ${id}`) ?? []);
    squares.push({ slots, ground, lifted: ground.some(slope) });
  });
  const thin = () => {
    for (const s of squares) {
      const out = s.ground.every(t => t.resident) && s.ground.length > 0;
      for (const slot of s.slots) if (!chunks.size[slot] !== out) {
        chunks.size[slot] = out ? 0 : capacity[slot];
        if (!out && s.lifted) carryRoots(forest, renderer, roots, slot);
      }
    }
  };
  let stamp=0, blend=1, planted=today;
  // Existing slots stay visible until their worker replacement arrives.
  // (the pistes of Kushtau are cleared, or grown over, with the year)
  const slopes=(t:Tile)=>t.key==='kushtau' && ((t.date??today)<BUILT)!==(planted<BUILT) &&
    Math.abs(t.x+hill.at[0]+478)<323+TILE/2 && Math.abs(t.z+hill.at[1]+15700)<300+TILE/2;
  const stale=(t:Tile)=>!t.country && (t.key==='shakhtau' ? (t.date??today)!==planted : slopes(t));
  const reach = touch ? 2100 : 3050;
  let x = Infinity, z = Infinity, wanted: Tile[] = [], victims: Tile[] = [];
  let worker: Worker | undefined, region: HillKey | undefined, busy = false;
  let loading: Tile | undefined, ready: TilePlants | undefined, first = 0;
  let stand: ReturnType<typeof countryStand> | undefined;
  let retry = 0;
  function fail(reason: string) {
    console.warn('Forest window', reason);
    worker?.terminate();
    if (loading) release(loading);
    worker = region = loading = ready = undefined;
    stand = undefined;
    busy = false;
    x = Infinity;
    retry = performance.now() + 5000;
  }
  function open(key: HillKey) {
    worker?.terminate();
    region = key;
    busy = true;
    worker = new Worker(new URL('./plant-worker.ts', import.meta.url), { type: 'module' });
    worker.onerror = e => fail(e.message);
    worker.onmessage = ({ data }: MessageEvent<PlantReply>) => {
      if ('error' in data) return fail(data.error);
      if ('tile' in data) { ready = data; first = 0; }
      busy = false;
    };
    const mask=key==='shakhtau' && planted!==today?stopSkin(years.indexOf(planted)).slice():undefined;
    worker.postMessage({ ...request, cfg:{...request.cfg,date:planted,mask},key, ...centre(key), url: new URL(folder(key), document.baseURI).href,
      root: new URL('./valley/', document.baseURI).href } satisfies StartStream);
  }
  function release(tile: Tile) {
    for (const slot of tile.slots) {
      roots.delete(slot);
      chunks.size[slot] = 0;
      free.push(slot);
    }
    tile.slots.length = 0;
    tile.resident = false;
  }
  // Queue membership changes while a request is in flight. A failed allocation
  // stays unsatisfied until the next capacity change (a new set of victims).
  waits.push({ name: 'forest', ready: (ex, ez) => Math.abs(x - ex) + Math.abs(z - ez) < 200 &&
      tiles.every(t => t.resident || (t.x - ex) ** 2 + (t.z - ez) ** 2 > 1000 ** 2) });
  const priority = (t: Tile) => Math.floor(Math.sqrt(t.d) / 1200) * 10000 + (t.key === region ? 0 : 5000) + Math.sqrt(t.d);
  let starved = false;
  forest.streamInstances = eye => {
    if(planted!==yearNow){
      planted=yearNow;
      if(region==='shakhtau' || region==='kushtau'){
        worker?.terminate();
        if(loading && !loading.country){
          if(first && ready)release(loading);
          ready=loading=undefined;
        }
        busy=false;
        region=worker=undefined;
      }
      x=Infinity;
    }
    if(stamp!==revision || (active && blend!==fineWeight)){
      stamp=revision;blend=fineWeight;
      for(const tile of tiles)if(slope(tile))for(const slot of tile.slots)carryRoots(forest,renderer,roots,slot);
      for(const square of squares)if(square.lifted)for(const slot of square.slots)carryRoots(forest,renderer,roots,slot);
    }
    const moved = Math.abs(x - eye.x) + Math.abs(z - eye.z);
    // After exhausting the pool, even a short step can make a victim eligible.
    if (moved > 128 || (starved && moved > 0 && tiles.some(t => t.resident && t.slots.length &&
      (eye.x - t.x) ** 2 + (eye.z - t.z) ** 2 > (reach + 300) ** 2))) {
      starved = false;
      x = eye.x; z = eye.z;
      thin();
      wanted = []; victims = [];
      for (const tile of tiles) {
        tile.d = (x - tile.x) ** 2 + (z - tile.z) ** 2;
        if (tile.d < reach ** 2 && (!tile.resident || stale(tile)) && tile !== loading) wanted.push(tile);
        if (tile.d > (reach + 300) ** 2 && tile.resident && tile.slots.length) victims.push(tile);
      }
      // The worker holds one survey. Finish the current batch instead of
      // reloading both sets for every pair of neighbouring boundary tiles.
      wanted.sort((a, b) => priority(b) - priority(a));
      victims.sort((a,b) => a.d - b.d);
    }
    if (busy || performance.now() < retry) return;
    if (stand) {
      const row = stand.next();
      if (!row.done) return;
      stand = undefined;
      ready = row.value;
      first = 0;
    }
    if (ready && loading) {
      if (loading.d > (reach + 300) ** 2) release(loading);
      else {
        if(!first && loading.resident)release(loading);
        const trees = ready.trees.length / 8, total = trees + ready.bushes.length / 8;
        const until = performance.now() + (haste.on ? 12 : .8);
        while (first < total) {
          if (!free.length && victims.length) release(victims.pop()!);
          if (!free.length) break;
          const slot = free.pop()!, count = Math.min(capacity[slot], (first < trees ? trees : total) - first);
          write(forest, renderer, slot, first < trees ? ready.trees : ready.bushes, first < trees ? first : first - trees, count);
          if(active && slope(loading))carryRoots(forest,renderer,roots,slot);
          loading.slots.push(slot);
          first += count;
          if (performance.now() > until) return;
        }
        loading.resident = first === total;
        if (loading.resident) { loading.date=planted; if (!loading.country || total) changed(loading.x, loading.z); }
        else { release(loading); starved = true; }
      }
      loading = ready = undefined;
      thin();
    }
    while (wanted.length && wanted.at(-1)!.resident && !stale(wanted.at(-1)!)) wanted.pop();
    const next = wanted.at(-1);
    if (!next) return;
    if (next.country) {
      loading = wanted.pop();
      stand = countryStand(request.cfg, next.id, next.x, next.z);
      return;
    }
    if (region !== next.key) {
      open(next.key);
      wanted.sort((a, b) => priority(b) - priority(a)); // regroup without retrying exhausted tiles
      return;
    }
    loading = wanted.pop();
    busy = true;
    worker!.postMessage(next.id);
  };
}
