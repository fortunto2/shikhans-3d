import { T, controls } from './moves-real.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const v = await import('./valley.ts'), { hill } = await import('./hill.ts'), { pits } = await import('./built/pitdata.ts');
const cut = pits.filter((p) => p[3] > .5), at = ([x, z]) => v.heightAt(x - hill.at[0], z - hill.at[1]);
const { sites } = await import('./built/index.ts'), { subsidence } = await import('./karst.ts');
const drawn = cut.map(at); // (as the page itself has it: nothing here may tell the ground of its sinkholes)
v.sinkWith(undefined);
const before = cut.map(at);
v.sinkWith(subsidence);

test('everybody who asks for the ground gets the sinkhole with it, once', () => {
  assert.ok(cut.length > 150);
  cut.forEach((p, i) => assert.ok(Math.abs(before[i] - drawn[i] - subsidence(p[0], p[1])) < 1e-6 && before[i] - drawn[i] > p[3] * .5, `pit ${p.slice(0, 4)}`));
});

test('one walks down into it and stands on its floor, under the frame\'s own clamp', () => {
  const [px, pz, r] = cut.filter((p) => p[3] > 4).sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]))[0];
  const x = px - hill.at[0], z = pz - hill.at[1], c = controls(x - r - 6, z, -Math.PI / 2), p = c.camera.position;
  c.groundAt = sites(new T.Scene(), c.camera, v.heightAt).floor; // (the page's own floor, with the ribs of rock and the paving)
  c.walkEnabled = c.walking = true; c.keys.add('KeyW');
  const go = (n) => { for (let i = 0; i < n; i++) { c.update(1 / 60); c.follow(1 / 60); c.cut = false; p.y = Math.max(p.y, v.heightAt(p.x, p.z) + .6); } };
  while (Math.hypot(p.x - x, p.z - z) > 1 && p.x < x) go(1);
  c.keys.clear(); go(120);
  v.sinkWith(undefined); const floor = v.heightAt(p.x, p.z) - subsidence(p.x + hill.at[0], p.z + hill.at[1]); v.sinkWith(subsidence);
  assert.ok(Math.abs(p.y - floor - c.eye) < .1 && Math.abs(c.vy) < 1, `eye ${p.y - floor} over the floor`);
});

test('from the stop of 2012 on the measured ruin stands alone', async () => {
  const { remains } = await import('./years/camp.ts'), { houses } = await import('./village/data.ts'), y = await import('./years/index.ts');
  const { clearSettlement } = await import('./built/collide.ts');
  const near = houses.filter((h) => Math.hypot(h.x + 378, h.z - 345) < 12);
  assert.equal(near.length, 1);
  const faces = async (year) => {
    await y.setYear(year); y.advanceYear(6);
    let n = 0; const b = { frame() {}, floor: () => 0, face() { n++; }, box() { n++; }, beam() { n++; } };
    remains(b, near[0], 0);
    return n;
  };
  assert.ok(await faces(1984) > 10);
  assert.equal(await faces(2012), 0);
  const p = { x: -378 - hill.at[0], z: 345 - hill.at[1] };
  assert.equal(clearSettlement(p, .35), false);
  assert.equal(await faces(2024), 0);
});

test('the show of the hill ends where the visitor wants to be', async () => {
  const listeners = [];
  globalThis.window = { ...globalThis.document, addEventListener: (type, f) => { if (type === 'hill-build') listeners.push(f); } };
  globalThis.document = { ...globalThis.document, body: { classList: { contains: () => true } } };
  let clock = 0; const now = performance.now; performance.now = () => clock;
  try {
    const { buildShow } = await import('./built/show.ts');
    for (const way of ['stays', 'travels', 'mounts', 'cancels']) {
      listeners.length = 0;
      const c = controls(-1450, 620, 0), p = c.camera.position, home = p.clone(), scene = new T.Scene(), show = buildShow(c, scene);
      const run = (s) => { let on; for (let i = 0; i < s * 30; i++) { clock += 1000 / 30; on = show.frame(); } return on; };
      listeners[0](); run(3);
      assert.ok(p.distanceTo(home) > 300, 'the camera is on its round');
      if (way === 'stays') { assert.equal(run(10), false); assert.ok(p.distanceTo(home) < .1); }
      if (way === 'travels') { p.set(0, 300, 9000); assert.equal(run(.1), false); assert.deepEqual(p.toArray(), [0, 300, 9000]); }
      if (way === 'cancels') { show.cancel(); assert.ok(p.distanceTo(home) < .1); assert.equal(run(.1), false); }
      if (way === 'mounts') { show.cancel(); c.rides.select('bike'); assert.ok(Math.hypot(c.rides.state.x - home.x, c.rides.state.z - home.z) < 5); }
    }
  } finally { performance.now = now; }
});
