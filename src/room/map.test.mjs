import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.location = { search:'' };
Object.defineProperty(globalThis, 'navigator', { value:{ languages:['ru'], userAgent:'' }, configurable:true });
globalThis.fetch = () => new Promise(() => {});
globalThis.document = globalThis.window = { addEventListener(){}, documentElement:{}, querySelectorAll:() => [], querySelector:() => null, getElementById:() => null };
const { place, middle, radius, ring } = await import('./map.ts');
const { HILLS } = await import('../hill.ts');

test('all four hills are inside the map, in their order from north to south', () => {
  const at = Object.fromEntries(Object.entries(HILLS).map(([k, h]) => [k, place(0, 0, h.at)]));
  for (const p of Object.values(at)) assert.ok(!p.out);
  assert.ok(at.yuraktau.v<at.kushtau.v && at.kushtau.v<at.shakhtau.v && at.shakhtau.v<at.toratau.v, 'north is up');
});

test('one place is one point, whichever hill the page was opened at', () => {
  const a = place(100, -9000, HILLS.toratau.at), k = HILLS.kushtau.at, b = place(100-k[0], -9000-k[1], k);
  assert.ok(Math.hypot(a.u-b.u, a.v-b.v)<1e-9);
});

test('who is beyond the map stands on its rim, on his side', () => {
  const p = place(middle.x+3*radius, middle.z, [0, 0]);
  assert.ok(p.out && Math.abs(p.u-.96)<1e-9 && Math.abs(p.v)<1e-9);
});

test('rings run out from Akbuzat for six seconds after a call, then only his dot stays', () => {
  assert.ok(ring(.1).r<ring(.9).r && ring(.1).alpha>ring(.9).alpha);
  assert.ok(ring(1.2).r<ring(1).r, 'a new ring starts');
  assert.equal(ring(6), undefined);
});
