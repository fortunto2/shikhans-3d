import assert from 'node:assert/strict';
import test from 'node:test';
import { russianClock } from './clock.ts';
import { offerMirror } from './mirror.ts';

test('a Russian clock is told from its neighbours', () => {
  for (const zone of ['Europe/Moscow', 'Asia/Yekaterinburg', 'Asia/Vladivostok']) assert.ok(russianClock(zone), zone);
  for (const zone of ['Europe/Istanbul', 'Asia/Almaty', 'Europe/Riga', 'UTC', '']) assert.ok(!russianClock(zone), zone);
});

test('the mirror is offered by the clock, not on the mirror itself, and both the offer and the press are told once', (t) => {
  const told = [], link = {}, line = { hidden:true, querySelector:() => link };
  const zone = t.mock.method(Intl, 'DateTimeFormat', () => ({ resolvedOptions:() => ({ timeZone:'Asia/Yekaterinburg' }) }));
  Object.assign(globalThis, { document:{ querySelector:() => line }, location:{ origin:'https://3dstr.ru', search:'?hill=kushtau' }, window:{ sda:(...a) => told.push(a) } });
  t.after(() => { for (const k of ['document', 'location', 'window']) delete globalThis[k]; });
  offerMirror(true);
  assert.ok(line.hidden, 'already there');
  Object.assign(location, { origin:'http://127.0.0.1:4000', hostname:'127.0.0.1' });
  offerMirror(true);
  assert.ok(line.hidden, 'the program for a computer');
  Object.assign(location, { origin:'https://shihans3d.com', hostname:'shihans3d.com' });
  offerMirror(true);
  assert.ok(!line.hidden);
  assert.equal(link.href, 'https://3dstr.ru/next/?hill=kushtau');
  link.onclick();
  link.onclick();
  assert.deepEqual(told, [['mirror_offered', { placement:'valley' }], ['mirror_opened', { placement:'valley' }]]);
  offerMirror(false);
  assert.ok(line.hidden, 'another server gives no WebGPU');
  zone.mock.mockImplementation(() => ({ resolvedOptions:() => ({ timeZone:'Europe/Istanbul' }) }));
  offerMirror(true);
  assert.ok(line.hidden);
});

test('a page without the line, as the game is, starts all the same', (t) => {
  globalThis.document = { querySelector:() => null };
  t.after(() => delete globalThis.document);
  assert.doesNotThrow(() => offerMirror(true));
});
