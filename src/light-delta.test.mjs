import test from 'node:test';
import assert from 'node:assert/strict';
import { lightDelta } from './light-delta.ts';

test('a leaf beside bright sky loses only its own share of light', () => {
  const fx = { rgb: { sub: loss => .002 - loss }, a: .25 };
  const delta = c => lightDelta({ mul: a => c * a }, fx);
  assert.ok(.02 + delta(1) < 0);
  assert.ok(Math.abs(.02 + delta(.02) - .017) < 1e-9);
});
