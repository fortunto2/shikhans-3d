import assert from 'node:assert/strict';
import test from 'node:test';

test('behind another tab one stays in the valley for two minutes, then leaves, and comes back when he looks', async (t) => {
  t.mock.timers.enable({ apis:['setTimeout'] });
  const on = {}, sockets = [];
  globalThis.fetch = () => new Promise(() => {});
  globalThis.location = { search:'', hostname:'localhost', host:'localhost', protocol:'http:' };
  globalThis.document = { hidden:false, addEventListener:(k, f) => (on[k] = f) };
  globalThis.window = { addEventListener(){}, setTimeout:(...a) => setTimeout(...a) };
  globalThis.WebSocket = class { constructor() { sockets.push(this); } close() { this.closed = true; } };
  const { Valley } = await import('./wire.ts');
  const net = new Valley(), look = (hidden) => { document.hidden = hidden; on.visibilitychange(); };
  net.connect(true);
  look(true);
  t.mock.timers.tick(119000);
  assert.ok(!sockets[0].closed, 'still there');
  look(false);
  t.mock.timers.tick(600000);
  assert.ok(!sockets[0].closed && sockets.length===1, 'the same connection');
  look(true);
  t.mock.timers.tick(120000);
  assert.ok(sockets[0].closed, 'he has left');
  look(false);
  assert.equal(sockets.length, 2);
});
