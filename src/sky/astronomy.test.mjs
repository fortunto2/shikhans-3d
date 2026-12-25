// Run with node --experimental-strip-types src/sky/astronomy.test.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { skyRows, record } from './astronomy.ts';

const bytes = readFileSync(new URL('../../public/sky/bsc5.bin', import.meta.url));
assert.equal(bytes.length, 9096 * 7);
const catalogue = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

// Independent rounded spherical triangle calculation for local midnight.
// D = 9691 + 7/24 (July 14 19 UT), LST ≈ 280.461 + .985647 D + 105 + 56.1
// mod 360 = 273.757 deg. H = LST - RA, E = -cos(dec) sin(H),
// N = .5941 sin(dec) - .8044 cos(dec) cos(H), U = .8044 sin(dec) + .5941 cos(dec) cos(H).
//                   H          E        N        U     asin U   atan2(E,N)
const checks = [
  ['Polaris', 420,  235.805,  .0106,  .5999,  .8000,   53.13,    1.01],
  ['Vega',   6989,   -5.477,  .0744, -.2520,  .9649,   74.77,  163.55],
  ['Altair', 7543,  -23.940,  .4009, -.6348,  .6605,   41.34,  147.72],
  ['Deneb',  7910,  -36.601,  .4195, -.0322,  .9072,   65.12,   94.39],
];
const rows = skyRows(0);
for (const [name, index, , east, north, up, altitude, azimuth] of checks) {
  const { direction } = record(catalogue, index);
  const [x, y, z] = [0, 3, 6].map(i => direction.reduce((sum, v, k) => sum + rows[i+k] * v, 0));
  assert.ok(Math.hypot(x-east, y-up, z+north) < .0003, name);
  assert.ok(Math.abs(Math.asin(y) * 180 / Math.PI - altitude) < .03, name);
  assert.ok(Math.abs(Math.atan2(x,-z) * 180 / Math.PI - azimuth) < .03, name);
}

