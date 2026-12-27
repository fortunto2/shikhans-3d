// The shade a hill throws, for the eye (light/lee.ts), and the grass under the staircase (village/grass.ts): node src/lee.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { land } from './moves-real.mjs';
const { leeAt, Lee } = await import('./light/lee.ts'), { setHour, sunPath } = await import('./sky/hours.ts');
const { underSteel } = await import('./village/grass.ts'), { WAY, fromStairs, nearStairs } = await import('./stair/way.ts');
const at = (x, z, h) => { setHour(h); return leeAt(x, land.floor(x, z) + 1.7, z, sunPath.value, land.floor); };

test('in the evening the east foot of Toratau lies in its shade, the west side and the plain in the sun', () => {
  for (const [x, z] of [[407, -15], [393, -22], [250, -28]]) assert.ok(at(x, z, 19.6) > 0.95, `${x} ${z}: ${at(x, z, 19.6)}`);
  for (const [x, z] of [[-1450, 620], [-420, 444], [-900, 760], [2600, 900]]) assert.ok(at(x, z, 19.6) < 0.05, `${x} ${z}: ${at(x, z, 19.6)}`);
});
test('at noon and at night no hill throws its shade on the eye; in the morning the sides change', () => {
  assert.equal(at(407, -15, 13), 0); assert.equal(at(407, -15, 0.5), 0);
  assert.ok(at(407, -15, 6.8) < 0.05); assert.ok(at(-330, 60, 6.8) > 0.9);
});
test('the edge of the shade is soft', () => {
  setHour(19.6);
  let last = null, step = 0;
  for (let x = 300; x < 4200; x += 5) { const now = leeAt(x, land.floor(x, -20) + 1.7, -20, sunPath.value, land.floor); if (last !== null) step = Math.max(step, Math.abs(now - last)); last = now; }
  assert.ok(step < 0.25, `${step}`); assert.ok(last < 0.05);
});
test('the eye looks round at once where it is set down, and then stands still', () => {
  const eye = { x: 407, y: land.floor(407, -15) + 1.7, z: -15 }, ahead = { x: -1, z: 0 }, all = [];
  setHour(19.6);
  const lee = new Lee();
  for (let i = 0; i < 12; i++) all.push(lee.update(eye, ahead, sunPath.value, land.floor));
  assert.ok(all[0] > 0.9); assert.equal(all[5], all[0]); assert.equal(all[11], all[0]);
});
test('it fades with the day: no step when the sun goes down or comes up', () => {
  for (const [x, z] of [[407, -15], [-1450, 620]]) for (const [from, to] of [[5.2, 6.2], [20.6, 21.6]]) {
    let last = null, step = 0;
    for (let h = from; h < to; h += 1 / 60) { const now = at(x, z, h); if (last !== null) step = Math.max(step, Math.abs(now - last)); last = now; }
    assert.ok(step < 0.2, `${x} ${from}: ${step} in a minute`);
  }
});
test('in the shade a brighter thing stays brighter, with or without a low sun in the picture', () => {
  // The arithmetic of film.ts for a grey of luminance l
  const step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const film = readFileSync(new URL('./light/film.ts', import.meta.url), 'utf8'), [, from, to] = film.match(/add\(smoothstep\(([\d.]+), ([\d.]+), luminance\)\.oneMinus\(\)\.mul\(lee\.mul\(OPEN\)\)\)/).map(Number);
  const open = Number(film.match(/\?\? ([\d.]+)\);/)[1]);
  for (const lee of [0, 0.5, 1]) for (const glare of [0, 0.5, 1]) {
    let last = 0;
    for (let l = 0.005; l < 2; l += 0.005) {
      const over = Math.max(0, l - 0.35), shoulder = 1 + over * (glare * 1.25 + 0.36) / (over * 0.32 + 1);
      const now = l * (1 + 0.34 * (1 - step(0.005, 0.16, l)) + (1 - step(from, to, l)) * lee * open) / shoulder;
      if (l < 0.9) assert.ok(now > last - 0.0005, `lee ${lee}, glare ${glare}: ${now} after ${last} at ${l}`);
      last = now;
    }
  }
});
test('at noon open shade is dark but not black, the sunlit ground keeps its tone, and nothing brighter comes out darker', () => {
  const film = readFileSync(new URL('./light/film.ts', import.meta.url), 'utf8'), shade = Number(film.match(/get\('shade'\) \?\? ([\d.]+)/)[1]), pivot = Number(film.match(/PIVOT = ([\d.]+)/)[1]);
  const floor = Number(film.match(/clamp\(([\d.]+), PIVOT\)/)[1]), step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const lift = (l) => l * (Math.min(pivot, Math.max(floor, l)) / pivot) ** (shade - 1), aces = (x) => { x /= .6; return Math.max(0, (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .432951) + .238081)); };
  const tone = (l) => { const v = lift(l), o = aces(v * (1 + .34 * (1 - step(.005, .16, v)))); return 255 * (o < .0031308 ? 12.92 * o : 1.055 * o ** (1 / 2.4) - .055); };
  // A tenth of the light comes back; the sun and the sky of 17 h (sky/air.ts), stopped down as the film does.
  const lit = tone(.1 * 3.65 / Math.PI * .63), shaded = tone(.1 * .487 / Math.PI * .63);
  assert.ok(shaded > 20 && shaded < 45 && lit / shaded > 2 && lit / shaded < 4.1, `lit ${lit.toFixed(0)}, shaded ${shaded.toFixed(0)}`);
  assert.ok(Math.abs(lit - 78) < 12, String(lit));
  for (let l = .0005, last = 0; l < 1; l += .0005) { const now = tone(l); assert.ok(now >= last, String(l)); last = now; }
});
test('no blade stands under the treads, and the grass comes back beside the rails', () => {
  // The map as the page builds it: 2 m cells over any offset, read with a linear filter, cut at .76
  let under = 1, beside = 0;
  for (const [ox, oz] of [[0, 0], [0.7, 0.3], [1, 1], [1.6, 0.9]]) {
    const cell = (i, j) => underSteel(fromStairs(2 * i + 1 + ox, 2 * j + 1 + oz, 2024)) / 255;
    const read = (x, z) => { const u = (x - ox) / 2 - 0.5, w = (z - oz) / 2 - 0.5, i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j;
      return (cell(i, j) * (1 - a) + cell(i + 1, j) * a) * (1 - b) + (cell(i, j + 1) * (1 - a) + cell(i + 1, j + 1) * a) * b; };
    for (let k = 2; k < WAY.length - 1; k++) for (let t = 0; t < 1; t += 0.1) {
      const [a, b] = [WAY[k - 1], WAY[k]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
      for (const v of [-0.6, -0.3, 0, 0.3, 0.6]) under = Math.min(under, read(x + n[0] * v, z + n[1] * v));
      for (const v of [-2.3, 2.3]) if (fromStairs(x + n[0] * v, z + n[1] * v, 2024) > 2.2) beside = Math.max(beside, read(x + n[0] * v, z + n[1] * v));
    }
  }
  console.log(`under the treads at least ${under.toFixed(2)}, 2.3 m beside at most ${beside.toFixed(2)}`);
  assert.ok(under >= 0.76); assert.ok(beside < 0.76);
  assert.equal(underSteel(fromStairs(250, -28, 2016)), 0); assert.equal(nearStairs(250, -28, 2016), false);
});
