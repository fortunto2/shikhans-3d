import test from 'node:test';
import assert from 'node:assert/strict';
import { grab } from './grab.ts';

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

const broken = () => ({ ok:true, status:200, arrayBuffer:() => Promise.reject(new TypeError('Load failed')), blob:() => Promise.reject(new TypeError('Load failed')) });
function line(t, ...answers) {
  const asked = [];
  t.mock.method(globalThis, 'setTimeout', (f) => { f(); });
  t.mock.method(globalThis, 'fetch', async (url, { cache }) => {
    asked.push(cache);
    const a = answers[Math.min(asked.length, answers.length)-1];
    if (a instanceof Error) throw a;
    return typeof a==='function' ? a() : a;
  });
  return asked;
}

test('a line that breaks in the middle of a file is asked again, past the browser\'s copy', async (t) => {
  const asked = line(t, broken, new Response('land'));
  assert.equal(new TextDecoder().decode(await grab('a.bin')), 'land');
  assert.deepEqual(asked, ['default', 'reload']);
});
test('a picture comes as a blob', async (t) => {
  line(t, new Error('offline'), new Response('jpg'));
  assert.equal(await (await grab('a.jpg', 'blob')).text(), 'jpg');
});
test('it gives up after the fourth time and names the file; a refusal is not asked again', async (t) => {
  const asked = line(t, broken);
  await assert.rejects(grab('a.bin'), /a\.bin: TypeError: Load failed/);
  assert.equal(asked.length, 4);
  asked.length = 0;
  t.mock.method(globalThis, 'fetch', async () => { asked.push(1); return new Response('', { status:403 }); });
  await assert.rejects(grab('b.bin'), /b\.bin: 403/);
  assert.equal(asked.length, 1);
});
