import './moves-real.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { proportions } = await import('./ground/stones.ts'), { mulberry32 } = await import('./noise.ts');
const { woodland, bytes } = await import('./years/skin.ts'), { HILLS } = await import('./hill.ts');

test('large stones come in slabs, lumps, cubes and standing shards', () => {
  const rnd = mulberry32(7), all = Array.from({ length: 4000 }, () => proportions(rnd, true));
  const share = f => all.filter(f).length / all.length;
  assert.ok(share(p => p.tall < 0.75) > 0.12, 'slabs');
  assert.ok(share(p => p.tall > 1.45) > 0.2, 'cubes');
  assert.ok(share(p => Math.abs(p.roll) > 0.55) > 0.2, 'stones whose long side is not level');
});

test('wood of a past year is painted only where trees are planted for that year', () => {
  const wooded = new Uint8Array(bytes).fill(255), [x, z] = HILLS.shakhtau.at;
  assert.ok(woodland(wooded, x + 1500, z) > 0.9);
  for (const key of ['toratau', 'kushtau', 'yuraktau']) assert.equal(woodland(wooded, HILLS[key].at[0], HILLS[key].at[1]), 0, key);
});

test('everyone who borrows the stones\' material hands it all four numbers of a stone', async () => {
  const { readFileSync } = await import('node:fs');
  const crags = readFileSync(new URL('./built/crags.ts', import.meta.url), 'utf8'), stones = readFileSync(new URL('./ground/stones.ts', import.meta.url), 'utf8');
  assert.match(stones, /make\('spread', 4\)/);
  assert.match(crags, /\['spread',spread,4\]/); // with two the height was 0: black slits on the rock
});
