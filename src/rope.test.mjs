import './moves-real.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

// The court record of 2024 (base.garant.ru/66036812) names the three lines by length; the mapped ways have to be told apart by it.
test('each line of the quarry ropeway lies on the mapped way of its length', async () => {
  const { lines } = await import('./years/rope.ts');
  const length = (p) => p.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - p[i][0], z - p[i][1]), 0);
  [6400, 6800, 5940].forEach((record, i) => assert.ok(Math.abs(length(lines[i]) / record - 1) < .02, `${i}: ${length(lines[i])}`));
  // (both soda lines end in one yard, the cement line in its own)
  const end = lines.map((p) => p.at(-1));
  assert.ok(Math.hypot(end[0][0] - end[2][0], end[0][1] - end[2][1]) < 300);
  assert.ok(Math.hypot(end[1][0] - end[2][0], end[1][1] - end[2][1]) > 800);
});
