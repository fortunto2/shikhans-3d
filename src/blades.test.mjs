await import('./moves-real.mjs');
import test from 'node:test';
import assert from 'node:assert/strict';
const { bladesAt } = await import('./low-tiers.ts');

test('a strong card keeps fine grass on the steps it can go down to, a weak one gives it up', () => {
  assert.equal(bladesAt(0, true, 1.5), Infinity);
  assert.ok(bladesAt(1, true, 1.5) >= 4 && bladesAt(2, true, 1.5) >= 4 && bladesAt(3, true, 1.5) >= 3);
  assert.ok(bladesAt(1, false, 1.5) <= 2);
  for (const strong of [true, false]) for (let t = 0; t < 5; t++) assert.ok(bladesAt(t + 1, strong, 1.5) <= bladesAt(t, strong, 1.5));
});
