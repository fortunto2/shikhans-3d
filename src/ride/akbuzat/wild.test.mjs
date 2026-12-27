import test from 'node:test';
import assert from 'node:assert/strict';
import { Motion } from '../rules.ts';
import { Wild, haunt, homeward, meadow } from './wild.ts';

const flat = { floor: () => 0, road: () => 9, wet: () => false, river: [], water: () => NaN, tops: () => 0 };
const dt = 1 / 60;
const loose = (land = flat) => new Motion('akbuzat', { x: 0, y: 0, z: 0, yaw: 1 }, land);
/** One goes at him at `pace` for `seconds`; how it ended. */
function approach(pace, from, seconds) {
  const s = loose(), wild = new Wild(() => .5), who = { x: from, y: 0, z: 0, speed: pace };
  let bolts = 0;
  for (let t = 0; t < seconds; t += dt) {
    const dx = s.x - who.x, dz = s.z - who.z, d = Math.hypot(dx, dz) || 1;
    who.x += dx / d * pace * dt; who.z += dz / d * pace * dt;
    const { input, caught, bolted } = wild.frame(s, who, dt);
    bolts += bolted;
    if (caught) return { caught: t, bolts };
    s.step(dt, input);
  }
  return { bolts };
}

test('one who walks up to him takes him without a fright', () => {
  const r = approach(4.2, 40, 40);
  assert.ok(r.caught < 20 && r.bolts === 0, JSON.stringify(r));
});
test('from one who runs he bolts, twice at most, and a rider can catch him', () => {
  const run = approach(9.2, 40, 14);
  assert.ok(!run.caught && run.bolts >= 1, JSON.stringify(run));
  const ride = approach(12, 40, 120);
  assert.ok(ride.caught > 5 && ride.bolts <= 2, JSON.stringify(ride));
});
test('left alone he stays about: grazes, walks a little, never flies off', () => {
  const s = loose(), wild = new Wild(() => .7);
  let graze = 0;
  for (let t = 0; t < 120; t += dt) { s.step(dt, wild.frame(s, undefined, dt).input); graze += s.graze * dt; assert.ok(!s.aloft); }
  assert.ok(Math.hypot(s.x, s.z) > 3 && Math.hypot(s.x, s.z) < 150 && graze > 30, `${s.x} ${s.z} ${graze}`);
});
test('he waits on a meadow, not in a wood or a river', () => {
  const land = { ...flat, tops: (x) => x > 0 ? 9 : 0, wet: (_, z) => z < -200 };
  for (const yaw of [0, 1.5, 3, 4.5]) { const p = haunt(land, { x: 0, y: 0, z: 0, yaw }, 120); assert.ok(p && meadow(land, p.x, p.z)); }
  assert.equal(haunt({ ...flat, wet: () => true }, { x: 0, y: 0, z: 0, yaw: 0 }, 120), undefined);
});
test('when his patience is out he carries his rider to the river, near or far, and throws him low over it', () => {
  const river = { ...flat, river: [-9000, 9000].map(z => ({ x: 0, z, dx: 0, dz: 1, radius: 16, level: 3 })), water: x => Math.abs(x) < 14 ? 3 : NaN, wet: x => Math.abs(x) < 16 };
  for (const x of [60, 400, 3000]) for (const yaw of [0, 1.6, 4]) {
    const s = new Motion('akbuzat', { x, y: 0, z: 0, yaw }, river);
    let t = 0, off = false;
    while (t < 150 && !off) { const h = homeward(s); off = h.off; s.step(dt, h.input); t += dt; }
    assert.ok(off && Number.isFinite(river.water(s.x, s.z)) && s.y < 6.6, `from ${x} yaw ${yaw}: ${off} ${s.x} ${s.y}`);
  }
});
