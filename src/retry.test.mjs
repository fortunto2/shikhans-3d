import test from 'node:test';
import assert from 'node:assert/strict';

test('silence offers a restart without preventing a late reveal', async () => {
  let fire, button, reloads = 0;
  const el = () => ({
    style: {}, querySelector: el, append() {},
    before(b) { button = b; }, remove() { button = undefined; },
    classList: { add(k) { this[k] = true; }, contains(k) { return !!this[k]; }, remove(k) { delete this[k]; } }
  });
  globalThis.document = Object.assign(new EventTarget(), {
    documentElement: {}, body: el(), querySelector: el, querySelectorAll: () => [], createElement: el
  });
  globalThis.window = Object.assign(new EventTarget(), {
    setTimeout(fn, ms) { assert.equal(ms, 40000); fire = fn; return 1; },
    clearTimeout() { fire = undefined; }
  });
  globalThis.location = { search: '?lang=' + (process.env.TEST_LANG || 'en'), reload() { reloads++; } };
  globalThis.requestAnimationFrame = fn => fn();
  const { LoadingScreen } = await import('./loading.ts');
  const ui = new LoadingScreen();
  fire();
  assert.ok(button);
  await ui.update(.84, 'compile', false);
  assert.equal(button, undefined);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(fire, undefined);
  document.hidden = false;
  window.dispatchEvent(new Event('pageshow'));
  fire();
  assert.ok(button);
  await ui.reveal();
  assert.ok(document.body.classList.contains('is-ready'));
  assert.equal(button, undefined);
  assert.equal(reloads, 0);
  window.dispatchEvent(new Event('pageshow'));
  assert.equal(fire, undefined);
  const again = new LoadingScreen();
  fire();
  button.onclick();
  assert.equal(reloads, 1);
  again.fail('ordinary failure');
  assert.equal(button, undefined);
  assert.equal(fire, undefined);
});
