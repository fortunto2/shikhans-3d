// The fields after a visit's start: what a rider feels, what stands in the way, and what the years allow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const text = (s) => ({ format: 'module', shortCircuit: true, source: `export default ${JSON.stringify(s)}` });
registerHooks({
  load: (url, ctx, next) => {
    if (url.endsWith('?raw')) return text(readFileSync(new URL(url.slice(0, -4)), 'utf8'));
    if (url.endsWith('?url&inline')) return text(`data:;base64,${readFileSync(new URL(url.split('?')[0])).toString('base64')}`);
    return next(url, ctx);
  },
});
globalThis.location = { search: '?seed=1' };
globalThis.matchMedia = () => ({ matches: false });
globalThis.self = new EventTarget();

const survey = gunzipSync(readFileSync(new URL('../public/valley/fields.bin', import.meta.url)));
const atlas = await import('./fields/atlas.ts');
const { hill } = await import('./hill.ts');
atlas.fill(survey);

/** Middles of cells deep in standing wheat, in the hill's own metres. */
const deep = [];
for (let j = 0; j < 1024 && deep.length < 400; j += 3) for (let i = 0; i < 1024; i += 3) {
  const x = (i - 511.5) * 12.5 - hill.at[0], z = (j - 511.5) * 12.5 - hill.at[1], word = atlas.plot(x, z);
  if ((word & 255) === 1 && word >>> 24 >= 12) deep.push([x, z]);
}

test('the plough goes round a sinkhole', async () => {
  const { pits } = await import('./built/pitdata.ts');
  const sown = pits.filter(([x, z, r, depth]) => depth > 1 && r > 9 && survey[(Math.round(z / 12.5 + 511.5) * 1024 + Math.round(x / 12.5 + 511.5)) * 4 + 3] > 40 &&
    pits.every((q) => q[0] === x && q[1] === z || Math.hypot(q[0] - x, q[1] - z) > r + q[2] + 40));
  assert.ok(sown.length > 1, `${sown.length} deep in a field`);
  for (const [x, z, r] of sown) {
    const edge = (dx) => atlas.plot(x + dx - hill.at[0], z - hill.at[1]) >>> 24;
    assert.ok(edge(0) <= 1 && edge(r + 18) > 4, `${edge(0)} m from the edge at the middle, ${edge(r + 18)} m beside it`);
  }
});

test('a rider still feels the wheat after the start has freed the atlas', () => {
  assert.ok(deep.length > 100, `${deep.length} places in the wheat`);
  assert.ok(deep.every(([x, z]) => atlas.inWheat(x, z)));
  structuredClone(atlas.bytes().buffer, { transfer: [atlas.bytes().buffer] }); // (what free-memory.ts does to it)
  assert.equal(atlas.bytes().length, 0);
  assert.ok(deep.every(([x, z]) => atlas.inWheat(x, z)));
  assert.equal(atlas.inWheat(0, 0), false); // (the hill's top)
  assert.equal(atlas.inWheat(1e6, 0), false);
});
