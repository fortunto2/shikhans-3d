import './moves-real.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

test('the light of a sky with clouds in it is blue, not navy, and warms towards the evening', async () => {
  const T = await import('three/webgpu'), { updateProbe } = await import('./sky/air.ts'), { setHour } = await import('./sky/hours.ts');
  const p = new T.LightProbe(), up = new T.Vector3(0, 1, 0), c = new T.Vector3();
  const blue = (hour) => { setHour(hour); updateProbe(p); p.sh.getIrradianceAt(up, c); assert.ok(Math.min(c.x, c.y, c.z) > 0); return c.z / c.x; };
  const noon = blue(13.3), evening = blue(20.1);
  assert.ok(noon > 1.3 && noon < 2.4, String(noon));
  assert.ok(evening > 1 && evening < noon, String(evening));
});
