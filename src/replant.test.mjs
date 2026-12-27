process.env.MOVES_PHONE = '1'; // (a phone's reach: only Kushtau's own tiles are planted there, so no other hill's worker comes in between)
await import('./moves-real.mjs');
import test from 'node:test';
import assert from 'node:assert/strict';

const jobs = [];
globalThis.Worker = class {
  postMessage(m) {
    if (typeof m === 'number') jobs.push(this.date); else this.date = m.cfg.date;
    const data = typeof m === 'number' ? { tile: m, trees: new Float32Array(0), bushes: new Float32Array(0) } : { done: true };
    queueMicrotask(() => this.onmessage?.({ data }));
  }
  terminate() {}
};
const y = await import('./years/index.ts'), { hill, HILLS } = await import('./hill.ts'), { followForest } = await import('./forest-window.ts');

test('the pistes of Kushtau are planted again for the year one chooses, not for the one the worker was opened with', async () => {
  const cfg = { radius: 6380, salt: 1, names: {}, heights: [], treeDensity: .014, bushDensity: .009, pine: [], leaf: [], bushEvergreen: [], bushLeafy: [] };
  const slots = 400, chunks = { size: new Uint32Array(slots), start: new Uint32Array(slots), box: new Float32Array(slots * 6), partition: () => [] };
  const forest = { chunks, instA: new Float32Array(8), instB: new Float32Array(8), inst: { value: {} }, typeValues: [] };
  followForest({ backend: { get: () => ({ buffer: {} }) } }, forest, { request: { cfg, tiles: [], want: { trees: 1, bushes: 1 } }, runs: [] }, () => {});
  const eye = { x: HILLS.kushtau.at[0] - hill.at[0], y: 0, z: HILLS.kushtau.at[1] - hill.at[1] };
  const settle = async () => { for (let i = 0, idle = 0; i < 60000 && idle < 40; i++) { const n = jobs.length; forest.streamInstances(eye); await Promise.resolve(); await Promise.resolve(); idle = jobs.length === n ? idle + 1 : 0; } };
  const go = async (year) => { jobs.length = 0; await y.setYear(year); y.advanceYear(6); await settle(); return [...jobs]; };
  assert.ok((await go(1984)).length > 6);
  for (const year of [2024, 1984]) {
    const dates = await go(year);
    assert.ok(dates.length >= 4, `${dates.length} tiles over the pistes are planted again`);
    assert.deepEqual([...new Set(dates)], [year]);
  }
});
