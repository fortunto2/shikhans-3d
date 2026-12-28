import assert from 'node:assert/strict';
import test from 'node:test';

async function start(t) {
  const told = [], page = Object.assign(new EventTarget(), { hidden:false });
  globalThis.document = page;
  globalThis.window = { sda:(...a) => told.push(a) };
  const heard = {};
  globalThis.addEventListener = (type, f) => (heard[type] = f);
  t.after(() => { delete globalThis.document; delete globalThis.window; delete globalThis.addEventListener; });
  const { say, sayOnce } = await import('./say.ts');
  return { told, page, heard, say, sayOnce, ...await import('./start.ts'), ...await import('../marks.ts') };
}

test('whoever leaves before the first picture is told of once, with the stage; after it, or on a refusal, he is not', async (t) => {
  const s = await start(t);
  let ready = true;
  s.watchStart(() => ready);
  s.page.hidden = true;
  s.heard.visibilitychange();
  assert.equal(s.told.length, 0, 'the valley was shown');
  ready = false;
  s.mark('script_at');
  s.mark('files_at');
  s.heard.visibilitychange();
  s.heard.pagehide();
  assert.equal(s.told.length, 1);
  const [name, dims, metrics] = s.told[0];
  assert.deepEqual([name, dims], ['forest_left', { placement:'files_at' }]);
  assert.ok(metrics.seconds>=0);
  s.refused('no_webgpu');
  assert.deepEqual(s.told[1].slice(0, 2), ['forest_refused', { placement:'no_webgpu' }]);
  s.heard.pagehide();
  assert.equal(s.told.length, 2);
  delete globalThis.window.sda;
  s.say('nobody_listens');
});
