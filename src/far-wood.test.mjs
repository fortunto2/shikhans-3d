await import('./moves-real.mjs');
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

globalThis.Worker = class {
  postMessage(m) {
    const data = typeof m === 'number' ? { tile: m, trees: Float32Array.of(0, 0, 0, 1, 1, 0, 0, 0), bushes: new Float32Array(0) } : { done: true };
    queueMicrotask(() => this.onmessage?.({ data }));
  }
  terminate() {}
};
const { writeFarWood, readFarWood, tilesOf, SQUARE, SIDE, HALF, STEP, COUNTRY } = await import('./far-wood.ts'), { VARIANTS } = await import('./variants.ts');
const { keys, centre, bounds } = await import('./survey.ts'), { InstanceChunks } = await import('./nanite-lib/gpu/chunks.ts'), { packTile } = await import('./nanite-lib/gpu/plant-record.ts');
const { forestTiles, tileGrid, TILE } = await import('./planting.ts'), { hill, HILLS } = await import('./hill.ts'), { followForest } = await import('./forest-window.ts'), { autumnOfPhase, STEPS } = await import('./autumn-cpu.ts');
const types = { names: Object.fromEntries(VARIANTS.map((v, i) => [v.preset, i])), heights: VARIANTS.map((v) => v.height) };
const file = new Uint8Array(gunzipSync(readFileSync(new URL('../public/valley/farwood.bin', import.meta.url))));
const wood = readFarWood(file, keys, centre, types);

test('a crown comes back from the file where it was put', () => {
  const hills = keys.length * SIDE * SIDE, squares = Array.from({ length: hills + COUNTRY.across * COUNTRY.down }, () => []);
  squares[SIDE * SIDE + SIDE + 2] = [{ cell: 0, dx: 0, dz: 15, type: 1, tall: 85, level: 3, y: 212.25 }, { cell: 45, dx: 8, dz: 8, type: 0, tall: 60, level: 0, y: 97.5 }];
  const { data, squares: [only, ...more] } = readFarWood(writeFarWood(VARIANTS.map((v) => v.preset), squares), keys, centre, types), mid = centre(keys[1]);
  assert.deepEqual([only, more.length], [{ key: keys[1], i: 2, j: 1, start: 0, end: 2 }, 0]);
  const x0 = mid.x - HALF + 2 * SQUARE, z0 = mid.z - HALF + SQUARE;
  assert.deepEqual([data[0], data[2], data[6]], [x0 + STEP / 32, z0 + STEP * 31 / 32, 1].map(Math.fround));
  assert.deepEqual([data[8], data[10], data[14]], [x0 + STEP * 1.53125, z0 + STEP * 1.53125, 0].map(Math.fround));
  assert.deepEqual([data[1], data[9]].map((y) => Math.round(y * 100) / 100), [212.25 - .6 - 3 * .6, 97.5 - .6].map((y) => Math.round(y * 100) / 100));
  assert.ok(Math.abs(data[3] * types.heights[1] - 20) < .01 && Math.abs(autumnOfPhase(data[7]) - 3 / STEPS) < 1e-6);
  squares[hills + COUNTRY.across + 3] = [{ cell: 0, dx: 0, dz: 0, type: 0, tall: 60, level: 0, y: 130 }];
  const land = readFarWood(writeFarWood(VARIANTS.map((v) => v.preset), squares), keys, centre, types), tora = centre('toratau');
  assert.deepEqual(land.squares[1], { key: 'country', i: 3, j: 1, start: 2, end: 3 });
  assert.deepEqual([land.data[16], land.data[18]], [tora.x + COUNTRY.i * TILE + 3 * SQUARE + STEP / 32, tora.z + COUNTRY.j * TILE + SQUARE + STEP / 32].map(Math.fround));
  assert.throws(() => writeFarWood([], [[{ cell: 5, y: 1 }, { cell: 5, y: 1 }]]), /Cell/);
  assert.throws(() => readFarWood(file.subarray(0, file.length - 3), keys, centre, types), /Far wood/);
});

test('the crowns stand on the ground the first hill\'s page draws, past its survey too', async () => {
  const { heightAt, FAR, unpack } = await import('./valley.ts'), off = [], far = readFileSync(new URL('../public/valley/far.bin', import.meta.url));
  const h = new Uint16Array(await unpack(far.buffer.slice(far.byteOffset, far.byteOffset + far.length))), n = Math.sqrt(h.length);
  Object.assign(FAR, { h, n, step: 80000 / (n - 1), low: -20 });
  const first = wood.squares.find((s) => s.key === 'country').start * 8;
  // (a hill's fine survey and the valley's 20 m grid differ on its cliffs; the country's crowns stand on its 40 m grid, this is the 100 m one)
  for (const [from, to, most] of [[0, first, 2], [first, wood.data.length, 8]]) {
    off.length = 0;
    for (let i = from; i < to; i += 8) {
      const tall = wood.data[i + 3] * types.heights[wood.data[i + 6]];
      off.push(wood.data[i + 1] + .6 + Math.max(0, tall - 17) * .6 - heightAt(wood.data[i], wood.data[i + 2]));
    }
    off.sort((a, b) => a - b);
    const at = (q) => off[Math.round(q * (off.length - 1))];
    assert.ok(at(.005) > -most && at(.995) < most && at(0) > -25 && at(1) < 25, [0, .005, .5, .995, 1].map((q) => at(q).toFixed(1)).join(' '));
  }
});

test('every hill has its woods, a phone half of the crowns, and both fit a plant record and the runs of the instance passes', () => {
  for (const key of keys) assert.ok(wood.squares.filter((s) => s.key === key).reduce((n, s) => n + s.end - s.start, 0) > 20000, key);
  const phone = readFarWood(file, keys, centre, types, 2);
  const own = (w) => w.squares.filter((s) => s.key !== 'country').reduce((n, s) => n + s.end - s.start, 0);
  assert.ok(Math.abs(own(phone) / own(wood) - .5) < .02);
  assert.ok(phone.data.length / wood.data.length < .65, 'the furthest, already thinned, stay');
  assert.equal(packTile(wood.data.slice()).length, wood.data.length / 2);
  const n = wood.data.length / 8, a = new Float32Array(n * 4), b = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { a.set(wood.data.subarray(i * 8, i * 8 + 4), i * 4); b.set(wood.data.subarray(i * 8 + 4, i * 8 + 8), i * 4); }
  const info = VARIANTS.map((v) => ({ x: 0, y: 1, z: v.height * .6, w: v.height })), chunks = new InstanceChunks(a, b, info, Infinity, undefined, 0), groups = chunks.partition(wood.squares);
  assert.ok(groups.length === wood.squares.length && chunks.count < wood.squares.length * 2.2, `${chunks.count} runs for ${wood.squares.length} squares`);
});

test('a square of far crowns goes out when the real trees of its ground stand and comes back when they leave', async () => {
  const cfg = { radius: 6380, salt: 1, ...types, treeDensity: .014, bushDensity: .009, pine: [], leaf: [], bushEvergreen: [], bushLeafy: [] };
  // Toratau's own tiles stand from the start and hold all the room there is: whoever wants to plant elsewhere must fell them.
  const { n: side, origin } = tileGrid(cfg.radius), { min, max } = bounds('toratau'), row = (id) => origin + Math.floor(id / side) * TILE;
  const near = forestTiles(cfg.radius).filter((id) => row(id) < max && row(id) + TILE > min).map((tile, k) => ({ start: wood.data.length / 8 + k, end: wood.data.length / 8 + k + 1, tile }));
  const runs = [...wood.squares.map((far) => ({ start: far.start, end: far.end, tile: -1, far })), ...near], plants = near.at(-1).end * 4;
  const chunks = { size: Uint32Array.from(runs, (r) => r.end - r.start), start: Uint32Array.from(runs, (r) => r.start), box: new Float32Array(runs.length * 6), partition: () => runs.map((_, i) => [i]) };
  const typeValues = VARIANTS.map((v) => ({ x: 0, y: 1, z: v.height * .6, w: v.height })), inst = { value: { array: new Float32Array(plants * 2), addUpdateRange() {} } };
  const forest = { chunks, instA: new Float32Array(plants), instB: new Float32Array(plants), inst, typeValues };
  followForest({ backend: { get: () => ({}), device: { queue: { writeBuffer() {} } } } }, forest, { request: { cfg, tiles: [], want: { trees: 1, bushes: 1 } }, runs }, () => {});
  const stand = async (x, z) => { const eye = { x, y: 0, z }; for (let i = 0; i < 6000; i++) { forest.streamInstances(eye); await Promise.resolve(); await Promise.resolve(); } };
  const lit = (x, z) => { const i = runs.findIndex(({ far: s }) => { const m = centre(s.key), u = (x - m.x + HALF) / SQUARE - s.i, w = (z - m.z + HALF) / SQUARE - s.j; return u >= 0 && u < 1 && w >= 0 && w < 1; }); return chunks.size[i] > 0; };
  const [kx, kz] = HILLS.kushtau.at.map((v, i) => v - hill.at[i]);
  forest.streamInstances({ x: 0, y: 0, z: 0 });
  assert.ok(!lit(0, 900), 'no crown stands among the trees in the first frame');
  await stand(0, 0);
  assert.deepEqual([lit(0, 900), lit(kx - 200, kz + 900)], [false, true], 'on Toratau: its own trees, crowns on Kushtau');
  await stand(kx, kz);
  assert.deepEqual([lit(0, 900), lit(kx - 200, kz + 900)], [true, false], 'on Kushtau: the other way round');
  // The wooded ridge east of Shakhtau, past the survey: its stands are the page's own (country-stands.ts).
  // (none planted here: a tile that stands empty stands)
  (await import('./valley.ts')).PARCELS.d = new Uint8Array(2048 ** 2);
  const land = (x, z) => { const i = Math.floor(x / SQUARE - COUNTRY.i / 2), j = Math.floor(z / SQUARE - COUNTRY.j / 2), k = runs.findIndex(({ far: s }) => s?.key === 'country' && s.i === i && s.j === j); return k < 0 ? undefined : chunks.size[k] > 0; };
  const [ex, ez] = [7900 - hill.at[0], -11900 - hill.at[1]];
  assert.equal(land(ex, ez), true, 'its crowns stand from the start');
  await stand(ex, ez);
  assert.deepEqual([land(ex, ez), land(ex + 2700, ez + 400)], [false, true], 'there: its own trees near, crowns past the last of them');
});

test('a square stands for the planting tiles on its own ground', () => {
  assert.deepEqual(tilesOf({ i: 0, j: 1 }, 25), [50, 51, 75, 76]);
  assert.deepEqual(tilesOf({ i: 12, j: 12 }, 25), [24 * 25 + 24]);
});
