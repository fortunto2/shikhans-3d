import assert from 'node:assert/strict';
import test from 'node:test';
import { trimPeaks } from './ridge.ts';

test('isolated horizons soften without erasing ridges or crossing bearings and layers', () => {
  const n = 5, layer = n*n*8, p = new Uint8Array(2*layer).fill(60);
  const centre = 12*8;
  p[centre] = p[centre+1] = p[centre+1+8*(n+1)] = p[layer+centre] = 210;
  trimPeaks(p,n);
  assert.equal(p[centre],65);
  assert.equal(p[centre+1],210);
  assert.equal(p[centre+1+8*(n+1)],210);
  assert.equal(p[layer+centre],210);
});
