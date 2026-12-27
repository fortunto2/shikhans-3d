await import('../moves-real.mjs');
import test from 'node:test';
import assert from 'node:assert/strict';
const { noon } = await import('./weather.ts');
const { setSamples, sparse, base, extent, density, threshold, forecast, advect, shadowOffset, slope } = await import('./banks.ts');
const { updateWind } = await import('../wind/field.ts'), { Vector2 } = await import('three/webgpu');

/** What one sees of the layer at an hour: its height, and how much of it there is. */
const at = (h) => { forecast(h, true); return { base: base.value, top: base.value + extent.value, density: density.value, threshold: threshold.value }; };

test('only sparse noon marches stagger the full pass', () => {
  for (const [hour, taps, weight] of [[13.3, 4, 1], [13.3, 9.5, .5], [13.3, 12, 0], [12.5, 4, .5], [5, 4, 0], [18, 4, 0], [23, 4, 0]]) {
    forecast(hour, true);
    setSamples(taps);
    assert.equal(sparse.value, weight);
  }
});

test('noon follows the scrubber on both cloud paths', () => {
  for (const full of [true, false]) for (const [hour, weight] of [[13.3, 1], [5, 0], [12.5, .5], [15, 1], [16, .5], [17, 0], [23, 0]]) {
    forecast(hour, full);
    assert.equal(noon.value, weight);
  }
});

test('the layer never changes its height by a jump, nor climbs through the viewer, while it can be seen', () => {
  let was = at(0);
  for (let h = 1 / 150; h < 24; h += 1 / 150) { // (a frame of the running day)
    const now = at(h);
    if (was.density > 2e-4 && now.density > 2e-4) assert.ok(Math.abs(now.base - was.base) < 6, `${h.toFixed(2)} h: ${(now.base - was.base).toFixed(1)} m in a frame`);
    if (now.density > 2e-4) assert.ok(now.top < 300 || now.base > 700, `${h.toFixed(2)} h: from ${now.base.toFixed(0)} to ${now.top.toFixed(0)} m`);
    assert.ok(now.density >= 0 && Math.abs(now.density - was.density) < 2e-4, `${h.toFixed(2)} h: density`);
    was = now;
  }
});
test('the mist is there at half past five and the high clouds at noon', () => {
  assert.ok(at(5.2).top < 260 && at(5.2).density > 0.01);
  assert.ok(at(12).base > 900 && at(12).density > 0.004);
});

test('the mist creeps where the clouds fly, evenly, and the high ice keeps its pace', () => {
  const ice = new Vector2(), pace = (hour) => {
    forecast(hour, true);
    const steps = [], ices = [];
    let was = null, high = null;
    for (let i = 0; i < 120; i++) {
      t += 1 / 60;
      updateWind(t, hour, 1);
      advect(ice);
      const now = shadowOffset.value.clone().addScaledVector(slope.value, -(base.value + extent.value * 0.3)).multiplyScalar(1900);
      if (was) steps.push(now.distanceTo(was) * 60), ices.push(ice.distanceTo(high) * 60);
      was = now, high = ice.clone();
    }
    assert.ok(Math.max(...steps) < Math.min(...steps) * 1.05, `${hour} h: from ${Math.min(...steps)} to ${Math.max(...steps)} m/s`);
    return { layer: steps[60], ice: ices[60] };
  };
  let t = 10;
  updateWind(t, 5, 1), advect(ice);
  const dawn = pace(5.3), noon = pace(12);
  assert.ok(dawn.layer > 1.5 && dawn.layer < 3, `mist ${dawn.layer} m/s`);
  assert.ok(noon.layer > 20 && noon.layer < 28, `clouds ${noon.layer} m/s`);
  assert.ok(Math.abs(dawn.ice / noon.ice - 1) < 0.05);
});
