await import('./moves-real.mjs');
import test from 'node:test';
import assert from 'node:assert/strict';
const { closeOver, woodRound } = await import('./years/slopes.ts'), { piste } = await import('./built/mask.ts'), { HILLS } = await import('./hill.ts');

const [cx, cz] = HILLS.kushtau.at, names = { 'Birch Old': 0, 'Maple Norway': 1, 'Lime Small': 2, 'Oak Stand': 3, 'Aspen Tall': 4, 'Bush Hazel': 5 };
const cfg = { salt: 7, names, heights: [16, 15, 9, 18, 17, 2] };
const lanes = (x, z) => piste(x + cx, z + cz, 8) ? 0 : 14; // a wood 14 m tall with today's lanes cut in it
const x0 = -800 - cx, z0 = -16000 - cz;

test('the ski lanes of Kushtau close with trees as tall as the wood beside them', () => {
  const out = [];
  closeOver(out, cfg, true, x0, z0, 645, 3, lanes);
  assert.ok(out.length / 8 > 600, `${out.length / 8} trees`);
  for (let i = 0; i < out.length; i += 8) {
    assert.equal(lanes(out[i], out[i + 2]), 0, 'only where the wood is cut');
    const tall = out[i + 3] * cfg.heights[out[i + 6]];
    assert.ok(tall > 5 && tall < 19, `${tall} m`);
  }
  const again = [];
  closeOver(again, cfg, true, x0, z0, 645, 3, lanes);
  assert.deepEqual(again, out);
});

test('open country beside a wood is no clearing', () => {
  assert.equal(woodRound(0, 0, x => x > 20 ? 14 : 0), 0);
  assert.equal(woodRound(0, 0, () => 0), 0);
  assert.equal(woodRound(0, 0, x => Math.abs(x) > 20 ? 14 : 0), 14);
});
