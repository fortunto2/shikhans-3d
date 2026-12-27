// The buttons under the slider of years: every year has something to show, and from each place one sees it on the real relief.
import './moves-real.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const v = await import('./valley.ts'), y = await import('./years/index.ts'), { stopSkin, local } = await import('./years/skin.ts');
const { HILLS } = await import('./hill.ts'), { sights, seen } = await import('./years/sights.ts'), { nearStairs } = await import('./stair/way.ts');
const fine = async (n) => v.unpack(Uint8Array.from(readFileSync(new URL('../public/valley/' + n, import.meta.url))).buffer);
const hill = await fine('shakhtau/hill.bin');

/** Where the middle of the picture meets the ground, up to 3 km away. */
function look([x0, z0, up, yaw, pitch], [ax, az]) {
  const a = yaw * Math.PI / 180, p = pitch * Math.PI / 180, x = x0 + ax, z = z0 + az, eye = v.heightAt(x, z) + up;
  for (let s = 1; s < 3000; s += s < 100 ? .5 : 3) {
    const X = x - Math.sin(a) * Math.cos(p) * s, Z = z - Math.cos(a) * Math.cos(p) * s;
    if (v.heightAt(X, Z) > eye + Math.sin(p) * s) return { s, x: X - ax, z: Z - az };
  }
}

test('every year on the slider has something to show', () => {
  assert.deepEqual(Object.keys(seen).map(Number).sort((a, b) => a - b), y.timeline);
  const shown = new Set(Object.values(seen).flat());
  assert.ok(Object.values(seen).every(a => a.length > 0));
  assert.deepEqual([...shown].sort(), Object.keys(sights).sort());
});

test('from each place at Shakhtau the view is open, and the water is where the picture points', async () => {
  v.installFine('shakhtau', hill, new ArrayBuffer(0));
  for (const year of y.years) {
    await y.setYear(year); y.advanceYear(3);
    for (const name of seen[year]) {
      const [key, pose] = sights[name];
      if (key !== 'shakhtau') continue;
      const hit = look(pose, HILLS.shakhtau.at);
      assert.ok(!hit || hit.s > 8, `${year} ${name}: the ground is ${hit?.s} m before the eye`);
      if (name === 'lake') {
        const skin = stopSkin(y.years.indexOf(year)), [x, z, up, yaw, pitch] = pose; let wet = 0;
        assert.ok(local(skin, x, z, 1) < .5, `${year}: one stands in the lake`);
        for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const p = look([x, z, up, yaw + i * 8, pitch + j * 6], HILLS.shakhtau.at); if (p && local(skin, p.x, p.z, 1) > .5) wet++; }
        assert.ok(wet > 81 * .3, `${year}: only ${wet} of 81 rays meet the lake`);
      }
      if (name === 'water') assert.ok(hit && local(stopSkin(y.years.indexOf(year)), hit.x, hit.z, 1) > .5, `${year} ${name}: no water at ${JSON.stringify(hit)}`);
    }
  }
});
