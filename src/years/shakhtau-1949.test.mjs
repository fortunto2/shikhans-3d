// The hill of 1949 against the ground of today: the river past its foot, the seam, nothing changed outside the quarry.
// YEARS_BIN=<other pack> runs the same checks on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const file = n => readFileSync(new URL('../../' + n, import.meta.url));
const years = [1949, 1962, 1975, 1984, 2012, 2016, 2022, 2024], STEP = 4, X0 = -1200, Z0 = -1120;
const AT = [-1027.1, -10586.9]; // HILLS.shakhtau.at
const pack = gunzipSync(process.env.YEARS_BIN ? readFileSync(process.env.YEARS_BIN) : file('public/valley/years.bin'));
assert.equal(pack.toString('latin1', 0, 4), 'SHK3');
const W = pack.readUInt16LE(4), H = pack.readUInt16LE(6), n = W * H;
// metres the ground of each year stands over today's
const delta = years.map(() => new Float32Array(n));
const steps = years.slice(1).map((_, k) => {
  const at = 8 + k * 2 * n, out = new Int16Array(n);
  for (let i = 0, sum = 0; i < n; i++) { sum += (pack[at + i] | pack[at + n + i] << 8) << 16 >> 16; out[i] = sum; }
  return out;
});
for (let k = years.length - 2; k >= 0; k--) for (let i = 0; i < n; i++) delta[k][i] = delta[k + 1][i] + steps[k][i] / 16;

const survey = new Uint16Array(Uint8Array.from(gunzipSync(file('public/valley/shakhtau/hill.bin'))).buffer);
const today = new Float32Array(n);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const u = 640 + (X0 + i * STEP) / 2.5, v = 640 + (Z0 + j * STEP) / 2.5, a = Math.floor(u), b = Math.floor(v), f = u - a, g = v - b;
  const at = (x, y) => survey[Math.min(1280, y) * 1281 + Math.min(1280, x)] / 64;
  today[j * W + i] = (at(a, b) * (1 - f) + at(a + 1, b) * f) * (1 - g) + (at(a, b + 1) * (1 - f) + at(a + 1, b + 1) * f) * g;
}

// grid nodes within `reach` metres of a mapped water line
function beside(points, reach) {
  const nodes = new Set();
  for (let k = 1; k < points.length; k++) {
    const [ax, az] = points[k - 1], [bx, bz] = points[k], m = Math.ceil(Math.hypot(bx - ax, bz - az) / 2) || 1;
    for (let s = 0; s <= m; s++) {
      const x = ax + (bx - ax) * s / m, z = az + (bz - az) * s / m;
      for (let j = Math.ceil((z - reach - Z0) / STEP); j <= (z + reach - Z0) / STEP; j++)
        for (let i = Math.ceil((x - reach - X0) / STEP); i <= (x + reach - X0) / STEP; i++)
          if (i >= 0 && j >= 0 && i < W && j < H && Math.hypot(X0 + i * STEP - x, Z0 + j * STEP - z) <= reach) nodes.add(j * W + i);
    }
  }
  return nodes;
}

test('the Seleuk is neither covered nor left dry in any year', () => {
  const line = JSON.parse(file('land/lakes.json')).find(k => k.osm === 128969127).points.map(([x, z]) => [x - AT[0], z - AT[1]]);
  const wet = beside(line, 16); // half its mapped 24 m and one node of the pack
  assert.ok(wet.size > 1500, `only ${wet.size} nodes of river in the box`);
  const bad = years.map((_, k) => [...wet].filter(i => Math.abs(delta[k][i]) > .25).length);
  console.log('river nodes', wet.size, 'covered or dry, by year', bad.join(' '));
  assert.deepEqual(bad, years.map(() => 0));
});

// The quarried area of all years, short of the river bank: outside it every year stands on today's ground.
const outline = JSON.parse(file('land/shakhtau-quarry.json')).outline;
const bank = JSON.parse(file('land/lakes.json')).find(k => k.osm === 128969127).points.map(([x, z]) => [x - AT[0], z - AT[1]]);
const quarried = new Uint8Array(n);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const x = X0 + i * STEP, z = Z0 + j * STEP;
  let odd = false;
  for (let k = 0, l = outline.length - 1; k < outline.length; l = k++) {
    const [ax, az] = outline[k], [bx, bz] = outline[l];
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) odd = !odd;
  }
  if (odd) quarried[j * W + i] = 1;
}
for (const k of beside(bank, 34)) quarried[k] = 0;

test('the hill of 1949 meets today\'s ground without a step, and nothing outside the quarry differs', () => {
  const d = delta[0];
  // the pack holds one node in 4 m; on 2 m cells, read bilinearly, a neighbour is half as far off
  let worst = 0, over = 0, rim = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) for (const o of [i + 1 < W ? 1 : 0, j + 1 < H ? W : 0]) {
    const a = j * W + i, b = a + o;
    if (!o || quarried[a] === quarried[b]) continue;
    const jump = Math.abs(d[a] - d[b]) / 2;
    rim++; worst = Math.max(worst, jump); if (jump >= .6) over++;
  }
  const beyond = i => !quarried[i] && !quarried[i - 2] && !quarried[i + 2] && !quarried[i - 2 * W] && !quarried[i + 2 * W];
  const outside = delta.map(f => f.reduce((m, v, i) => v && beyond(i) ? Math.max(m, Math.abs(v)) : m, 0));
  console.log('seam pairs', rim, 'worst jump on 2 m cells', worst.toFixed(2), 'm, over 0.6 m', over, '; outside the quarry, worst by year', outside.map(v => v.toFixed(2)).join(' '));
  assert.ok(rim > 500 && worst < .6);
  assert.ok(outside.every(v => v <= .25));
});
