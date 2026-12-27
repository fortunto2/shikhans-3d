import test from 'node:test';
import assert from 'node:assert/strict';
import { Motion } from '../rules.ts';

const flat = { floor: () => 0, road: () => 9, wet: () => false, river: [], water: () => NaN, tops: () => 0 };
const rest = { drive: 0, turn: 0, lift: 0, fast: false };
const at = (land, y = 0, yaw = 0) => new Motion('akbuzat', { x: 0, y, z: 0, yaw }, land);
function run(s, seconds, input, each) {
  for (let i = 0; i < seconds * 60; i++) { s.step(1 / 60, { ...rest, ...input }); each?.(s, i / 60); }
  return s;
}

test('on the ground he is a horse: trots, gallops, never rises by himself', () => {
  const s = run(at(flat), 6, { drive: 1 });
  assert.ok(Math.abs(s.speed - 5) < .3 && s.y === 0 && !s.aloft && s.manner === 'horse', String(s.speed));
  assert.ok(run(s, 6, { drive: 1, fast: true }).speed > 11);
});

test('takes off, tucks his legs, opens the wings, holds the height when let go', () => {
  const s = run(at(flat), 3, { lift: 1, drive: 1 });
  assert.ok(s.y > 10 && s.aloft && s.manner === 'glider', String(s.y));
  assert.ok(s.air === 1 && s.spread === 1);
  run(s, 3, {});
  const y = s.y;
  run(s, 5, {});
  assert.ok(Math.abs(s.y - y) < .05, 'drifts');
});

test('lands softly with the legs out, runs on, folds the wings', () => {
  const s = run(at(flat), 4, { lift: 1, drive: 1 });
  let touch, air, last = s.y;
  run(s, 20, { lift: -1, drive: .5 }, a => {
    if (!a.aloft && touch === undefined) { touch = (last - a.y) * 60; air = a.air; }
    last = a.y;
  });
  assert.ok(touch < 1.2, 'touch ' + touch);
  assert.ok(air < .45, 'legs still tucked: ' + air);
  assert.ok(!s.aloft && s.spread === 0 && s.air === 0 && s.speed > 1);
});

test('never lands on water or in a wood, and passes over both', () => {
  const river = { ...flat, wet: () => true, water: () => 3 };
  const a = at(river, 40);
  assert.ok(run(a, 20, { lift: -1 }).aloft && a.y > 3.5 && a.y < 6, String(a.y));
  const wood = { ...flat, tops: (_, z) => z < -150 ? 20 : 0 };
  const s = at(wood, 12);
  let low = 99;
  run(s, 14, { drive: 1, lift: -1, fast: true }, a => { if (a.aloft && a.z < -150) low = Math.min(low, a.y); });
  // (down before the edge is a landing; from above it he clears the crowns)
  const b = at(wood, 30);
  run(b, 14, { drive: 1 }, a => { if (a.z < -150) low = Math.min(low, a.y); });
  assert.ok(b.aloft && low > 22, 'crowns at 20, he at ' + low);
});

test('a hill ahead lifts him over it at full speed, and no step is a jump', () => {
  const hill = { ...flat, floor: (_, z) => 200 * Math.exp(-(((z + 700) / 220) ** 2)) };
  const s = at(hill, 20);
  let gap = 99, jump = 0, y = s.y;
  run(s, 40, { drive: 1, fast: true }, a => {
    gap = Math.min(gap, a.y - hill.floor(a.x, a.z));
    jump = Math.max(jump, Math.abs(a.y - y)); y = a.y;
  });
  assert.ok(s.z < -900 && gap > 0 && jump < 40 / 60, `gap ${gap} jump ${jump}`);
});

test('called from a flight he comes in the air, from the ground on the ground', () => {
  assert.ok(at(flat, 50).aloft && at(flat, 50).y === 50);
  assert.ok(!at(flat, 1).aloft);
});

test('a stoop closes the wings and gathers speed, the speed lifts him again, and he never strikes the ground', () => {
  const s = at(flat, 140);
  run(s, 3, { drive: 1 });
  run(s, 2.5, { drive: 1, lift: -1 });
  assert.ok(s.stoop > .9 && s.speed > 38 && s.rise < -18, `${s.stoop} ${s.speed} ${s.rise}`);
  const low = s.y, fast = s.speed;
  run(s, 3, { drive: 1, lift: 1 });
  assert.ok(s.stoop < .05 && s.y > low + 30 && s.speed < fast - 8, `${s.y - low} ${s.speed}`);
  const deep = run(at(flat, 140), 3, { drive: 1 });
  let hard = 0, last = deep.y;
  run(deep, 25, { drive: 1, lift: -1 }, a => { if (a.y < 1) hard = Math.max(hard, (last - a.y) * 60); last = a.y; });
  assert.ok(!deep.aloft && hard < 1.6, 'struck at ' + hard);
});

test('a glider gives back most of the height of a dive, and glides far', () => {
  const glide = () => new Motion('glider', { x: 0, y: 150, z: 0, yaw: 0 }, flat);
  const s = run(glide(), 2, {}), from = s.y;
  run(s, 3, { lift: -1 });
  const low = s.y;
  assert.ok(s.speed > 18 && from - low > 12, `${s.speed} ${from - low}`);
  let top = low;
  run(s, 8, { lift: 1 }, a => { top = Math.max(top, a.y); });
  assert.ok(top - low > .45 * (from - low), `back ${top - low} of ${from - low}`);
  const far = run(glide(), 30, {});
  assert.ok(150 - far.y < 32, 'sank ' + (150 - far.y));
});
