import assert from 'node:assert/strict';
import test from 'node:test';
import { direction, rad } from '../sky/solar.ts';
import { eyeShade } from './wood.ts';

test('daylight limits both boosts without changing dawn or open ground', () => {
  const eye = (h, shade) => eyeShade(shade, Math.sin(direction(h)[0] * rad));
  for (const s of [0, .5, 1]) assert.equal(eye(6, s), s);
  for (const h of [8, 13.3, 16]) {
    assert.equal(eye(h, 0), 0);
    assert.ok(Math.abs(eye(h, 1) - .2) < 1e-6);
  }
});
