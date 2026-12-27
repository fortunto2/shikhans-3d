import test from 'node:test';
import assert from 'node:assert/strict';

const shelf = new Map();
const cache = { put: async (url, r) => void shelf.set(url, await r.arrayBuffer()), keys: async () => [...shelf.keys()].map((url) => ({ url })), delete: async (url) => shelf.delete(url) };
globalThis.caches = { match: async (url, { cacheName }) => cacheName === 'made' && shelf.has(url) ? new Response(shelf.get(url)) : undefined, open: async () => cache };
globalThis.self = globalThis;
globalThis.matchMedia = () => ({ matches: false });
globalThis.location = { search: '', origin: 'https://hill', pathname: '/assets/leaf-worker-Ab3_x-9Z.js' };
const { kept, pack, unpack, collect, sweep, shelf: count } = await import('./kept.ts'), { Crew } = await import('./crew.ts'), { leafPixels, growSprig } = await import('./forge/leaves.ts');

/** A worker that makes a thing with `kept` and answers with it, as the real ones do. */
let making = 0;
class Hand extends EventTarget {
  constructor() { super(); this.answer = (data) => this.dispatchEvent(Object.assign(new Event('message'), { data })); }
  set onmessage(f) { this.addEventListener('message', f, { once: true }); }
  async postMessage(job) {
    globalThis.postMessage = this.answer;
    const v = await kept(job, () => (making++, { px: Float32Array.of(job.n, .1), more: { idx: Uint16Array.of(1, 2, 3), name: 'x' } }));
    this.answer({ out: v });
  }
  terminate() {}
}
const ask = (job) => new Crew(() => new Hand(), 1).run((w) => new Promise((done) => { w.onmessage = (e) => done(e.data.out); w.postMessage(job); }));
const settled = () => new Promise((r) => setTimeout(r, 20));

test('what a worker makes comes back the same, every array with a buffer of its own', async () => {
  const value = { px: leafPixels(growSprig('oak', 1), 64), scales: [1, .9371, null], idx: Uint32Array.of(7, 8), odd: Uint8Array.of(1, 2, 3), n: { rec: Float32Array.of(-0, 1e-30, Infinity) } };
  const back = unpack(await new Blob(pack(value)).arrayBuffer());
  assert.deepEqual(back, value);
  assert.equal(new Set([back.px, back.idx, back.odd, back.n.rec].map((a) => a.buffer)).size, 4);
  assert.throws(() => pack({ error: Infinity }), /JSON has no/);
});

test('a second visit makes nothing; another order, another version or a damaged entry is made anew', async () => {
  const first = await ask({ n: 1 });
  await settled();
  assert.deepEqual([making, count.made, count.found, shelf.size], [1, 1, 0, 1]);
  assert.deepEqual(await ask({ n: 1 }), first);
  assert.deepEqual([making, count.found], [1, 1]);
  await ask({ n: 2 });
  assert.equal(making, 2);
  const [url, bytes] = [...shelf][0];
  shelf.set(url, bytes.slice(0, bytes.byteLength - 2));
  assert.deepEqual(await ask({ n: 1 }), first);
  await settled();
  assert.deepEqual([making, shelf.get(url).byteLength], [3, bytes.byteLength]);
  location.pathname = '/assets/leaf-worker-NewCode1.js';
  await ask({ n: 1 });
  assert.equal(making, 4);
  await settled();
});

test('older versions are thrown away, what this visit used stays', async () => {
  shelf.set('https://hill/made/leaf-worker-Old_Code/00', new ArrayBuffer(8));
  const n = shelf.size;
  await sweep();
  assert.equal(shelf.size, n - 1);
});

test('without a shelf, or on the dev server, things are made at every visit', async () => {
  const before = making, n = shelf.size;
  location.pathname = '/src/leaf-worker.ts';
  await ask({ n: 9 });
  await ask({ n: 9 });
  location.pathname = '/assets/leaf-worker-Ab3_x-9Z.js';
  globalThis.caches = { match: async () => { throw new DOMException('denied', 'SecurityError'); }, open: async () => { throw new DOMException('denied', 'SecurityError'); } };
  assert.equal((await ask({ n: 9 })).px[0], 9);
  await settled();
  assert.deepEqual([making - before, shelf.size], [3, n]);
});
