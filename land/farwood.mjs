// public/valley/farwood.bin: one crown for every 23 m of wood on the four hills and round them (src/far-wood.ts), from the same
// planting as the page's own trees. Run after a change of the land or of the planting: node land/farwood.mjs   (some 20 s; four hills at once)
import { registerHooks } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const root = new URL('../', import.meta.url), source = (s) => ({ format: 'module', shortCircuit: true, source: `export default ${JSON.stringify(s)}` });
registerHooks({ load: (url, ctx, next) => url.endsWith('?raw') ? source(readFileSync(new URL(url.slice(0, -4)), 'utf8'))
  : url.includes('?url') ? source(`data:;base64,${readFileSync(new URL(url.split('?')[0])).toString('base64')}`) : next(url, ctx) });
globalThis.self = globalThis; globalThis.addEventListener = () => {}; globalThis.location = { search: '', href: 'http://x/' }; globalThis.matchMedia = () => ({ matches: false });
const from = (f) => import(new URL('src/' + f, root));
const { HILLS } = await from('hill.ts'), keys = Object.keys(HILLS), { VARIANTS } = await from('variants.ts');
const { SQUARE, CELLS, SIDE, STEP, HALF, HIGH, COUNTRY, writeFarWood } = await from('far-wood.ts');

const read = (v, f) => { const b = readFileSync(new URL('public/valley/' + f, root)); return v.unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const NEAR = 8000, FAR = 11500; // metres from the nearest hill: every cell so far, every second one so far

/** The squares of the mapped woods round the hills: the stands their tiles would get (src/country-stands.ts), everywhere at once. */
async function country() {
  const v = await from('valley.ts'), { TILE } = await from('planting.ts'), { countryStand, countryId } = await from('country-stands.ts'), { STEPS, TAU } = await from('autumn-cpu.ts');
  v.supplyValley('toratau', await Promise.all(['strip.bin', 'hill.bin', 'cover.bin', 'road.bin', 'far.bin', 'detail.bin', 'banks.bin', 'country.bin'].map((f) => read(v, f))));
  await v.valleyReady;
  v.PARCELS.d = new Uint8Array(await read(v, 'countryCover.bin'), 1024);
  const cfg = { salt: 0, heights: VARIANTS.map((x) => x.height), names: Object.fromEntries(VARIANTS.map((x, i) => [x.preset, i])) };
  const best = Array.from({ length: COUNTRY.across * COUNTRY.down }, () => new Map());
  let trees = 0;
  for (let j = 0; j < COUNTRY.down * 2; j++) for (let i = 0; i < COUNTRY.across * 2; i++) {
    const a = COUNTRY.i + i, b = COUNTRY.j + j, x0 = COUNTRY.i * TILE, z0 = COUNTRY.j * TILE, stand = countryStand(cfg, countryId(a, b), (a + .5) * TILE, (b + .5) * TILE, Infinity);
    let done; do done = stand.next(); while (!done.done);
    const d = done.value.trees;
    for (let k = 0; k < d.length; k += 8) {
      const u = (d[k] - x0) / SQUARE, w = (d[k + 2] - z0) / SQUARE, far = Math.min(...keys.map((key) => Math.hypot(d[k] - HILLS[key].at[0], d[k + 2] - HILLS[key].at[1])));
      if (!(u >= 0 && u < COUNTRY.across && w >= 0 && w < COUNTRY.down) || far > FAR) continue;
      const cu = (u % 1) * CELLS, cw = (w % 1) * CELLS, cx = Math.floor(cu), cz = Math.floor(cw), tall = d[k + 3] * cfg.heights[d[k + 6]], cells = best[Math.floor(w) * COUNTRY.across + Math.floor(u)], cell = cz * CELLS + cx;
      if (far > NEAR && (cx + cz) % 2) continue;
      trees++;
      if (cells.get(cell)?.high >= tall) continue;
      cells.set(cell, { cell, dx: Math.floor((cu % 1) * 16), dz: Math.floor((cw % 1) * 16), type: d[k + 6], high: tall, level: Math.floor(d[k + 7] / TAU), y: v.heightAt(d[k], d[k + 2]), wide: far > NEAR ? 1.9 : 1.6 });
    }
  }
  return { out: best.map((cells) => [...cells.values()].sort((a, b) => a.cell - b.cell).map(({ high, wide, ...t }) => ({ ...t, tall: Math.min(255, Math.round(high * wide / HIGH * 255)) }))), trees };
}

/** The squares of one hill: its whole forest planted tile by tile, the tallest tree of each cell kept, as wide as its neighbours in the cell are many. */
async function squares(key) {
  const v = await from('valley.ts'), p = await from('planting.ts'), { bounds } = await from('survey.ts'), { STEPS, TAU } = await from('autumn-cpu.ts');
  const own = key === 'toratau' ? '' : key + '/', none = new ArrayBuffer(0);
  v.supplyValley(key, await Promise.all(['strip.bin', own + 'hill.bin', own + 'cover.bin', own + 'road.bin', 'far.bin'].map((f) => read(v, f)).concat(HILLS[key].carved ? read(v, 'detail.bin') : none, read(v, 'banks.bin'))));
  await v.valleyReady;
  const bush = (x) => x.preset.startsWith('Bush'), pine = (x) => x.preset.startsWith('Pine'), of = (f) => VARIANTS.flatMap((x, i) => f(x) ? [i] : []);
  const cfg = { radius: 6380, salt: 0, heights: VARIANTS.map((x) => x.height), names: Object.fromEntries(VARIANTS.map((x, i) => [x.preset, i])), treeDensity: 0, bushDensity: 0,
    pine: of((x) => pine(x) && !bush(x)), leaf: of((x) => !pine(x) && !bush(x)), bushEvergreen: [], bushLeafy: of((x) => bush(x) && x.leaf !== 'pine') };
  cfg.treeDensity = p.densityFor(cfg, 1600000, p.tryTree, 42);
  const { n, origin } = p.tileGrid(cfg.radius), { min, max } = bounds(key), inner = new Set(p.forestTiles(cfg.radius));
  const best = Array.from({ length: SIDE * SIDE }, () => new Map());
  let trees = 0;
  for (let id = 0; id < n * n; id++) {
    const row = origin + Math.floor(id / n) * p.TILE, x = origin + (id % n + .5) * p.TILE, z = row + p.TILE / 2;
    if (row >= max || row + p.TILE <= min) continue;
    // (the window plants a rim tile twice: once from the disc, once with the corners' own seed: forest-window.ts, catalogue)
    const again = Math.hypot(Math.abs(x) + p.TILE / 2, Math.abs(z) + p.TILE / 2) > cfg.radius;
    for (const tile of [...(inner.has(id) ? [id] : []), ...(again ? [n * n + id] : [])]) {
      const a = p.plantTile(cfg, tile).trees;
      for (let i = 0; i < a.length; i += 8) {
        if (a[i + 2] < min || a[i + 2] >= max) continue;
        const u = (a[i] + HALF) / SQUARE, w = (a[i + 2] + HALF) / SQUARE, q = Math.floor(w) * SIDE + Math.floor(u);
        if (!(u >= 0 && u < SIDE && w >= 0 && w < SIDE)) continue;
        const cu = (u % 1) * CELLS, cw = (w % 1) * CELLS, cell = Math.floor(cw) * CELLS + Math.floor(cu), tall = a[i + 3] * cfg.heights[a[i + 6]];
        const seen = best[q].get(cell);
        trees++;
        if (seen) seen.many++;
        if (seen && seen.high >= tall) continue;
        best[q].set(cell, { cell, dx: Math.floor((cu % 1) * 16), dz: Math.floor((cw % 1) * 16), type: a[i + 6], high: tall, level: Math.floor(a[i + 7] / TAU), y: v.heightAt(a[i], a[i + 2]), many: seen?.many ?? 1 });
      }
    }
  }
  // A crown is some 9 m wide, its cell 23: a full cell's tree stands for six or seven.
  const out = best.map((cells) => [...cells.values()].sort((a, b) => a.cell - b.cell).map(({ high, many, ...t }) => ({ ...t, tall: Math.min(255, Math.round(high * Math.min(1.9, Math.sqrt(many)) / HIGH * 255)) })));
  return { out, trees };
}

if (!isMainThread) parentPort.postMessage(await (workerData === 'country' ? country() : squares(workerData)));
else {
  const hills = await Promise.all([...keys, 'country'].map((key) => new Promise((resolve, reject) => { const w = new Worker(new URL(import.meta.url), { workerData: key }); w.on('message', resolve); w.on('error', reject); })));
  const file = writeFarWood(VARIANTS.map((x) => x.preset), hills.flatMap((h) => h.out)), packed = gzipSync(file, { level: 9 });
  packed[9] = 0; // (the maker's system: the same file from any machine)
  writeFileSync(new URL('public/valley/farwood.bin', root), packed);
  hills.forEach((h, k) => console.log(keys[k] ?? 'country', h.trees, 'trees,', h.out.reduce((n, s) => n + s.length, 0), 'crowns,', Math.max(...h.out.map((s) => s.length)), 'in the fullest square'));
  console.log(file.length, 'bytes,', packed.length, 'packed, a cell of', STEP.toFixed(1), 'm');
}
