import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { foliage, lowLeaves } from './sound/foliage.ts';
import { releaseBaked } from './free-memory.ts';
import { packPlant } from './nanite-lib/gpu/plant-record.ts';

// The page's modules in the page's own order: a circle of imports that reads a name before it exists is a black page,
// and a test that imports another module first does not see it.
test('1 main.ts loads', async () => {
  const text = (s) => ({ format: 'module', shortCircuit: true, source: `export default ${JSON.stringify(s)}` });
  const bytes = (url) => readFileSync(new URL(url.split('?')[0]));
  registerHooks({ load: (url, ctx, next) =>
    url.endsWith('?raw') ? text(bytes(url).toString()) : url.endsWith('?url&inline') ? text(`data:;base64,${bytes(url).toString('base64')}`)
    : /\?(url|worker)/.test(url) ? text('data:,') : url.endsWith('.json') ? text(JSON.parse(bytes(url))) : url.endsWith('.css') ? text('')
    : url.endsWith('.ts') ? { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(bytes(url).toString(), { mode: 'transform' }) } : next(url, ctx) });
  const el = () => ({ style: {}, dataset: {}, getContext: () => null, classList: { add() {}, toggle() {}, remove() {} }, addEventListener() {}, append() {}, appendChild() {}, setAttribute() {} });
  const document = { ...el(), baseURI: 'http://x/', querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: el, documentElement: { lang: 'en' }, body: el() };
  Object.assign(globalThis, {
    matchMedia: () => ({ matches: false, addEventListener() {} }), location: { search: '', href: 'http://x/' }, self: globalThis, window: document, document,
    addEventListener() {}, requestAnimationFrame: () => 0, fetch: () => new Promise(() => {}), Worker: class { postMessage() {} addEventListener() {} },
    GPUShaderStage: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 }, devicePixelRatio: 1, innerWidth: 800, innerHeight: 600, screen: { width: 800, height: 600 },
    localStorage: { getItem: () => null, setItem() {} },
  });
  // (every module has run once main.ts itself looks for its loading screen, which this empty page has not)
  await assert.rejects(import('./main.ts'), /Loading screen markup is missing/);
});

test('2 a phone hears the leaves he brushes against', () => {
  // One bush, one card a metre up and half a metre out, met walking along x; on a phone only its packed record is left.
  const tree = () => ({ src: { bark: {}, leaves: { vpl: 4, pos: new Float32Array([.4,.9,0, .6,.9,0, .6,1.1,0, .4,1.1,0]) } } });
  const plant = [3, 10, -2, 1, 1, 0, 0, 1], box = [2, 9, -3, 4, 12, -1];
  const chunks = { count: 1, box, size: [1], start: [0] };
  const walk = (forest, trees) => {
    const heard = [], step = foliage({ chunks, ...forest }, trees, (name) => heard.push(name));
    for (let i = 0; i < 120; i++) step(1 / 30, { x: 1 + i * .04, y: 11, z: -2 }, true);
    return heard;
  };
  const whole = walk({ instA: new Float32Array(plant.slice(0, 4)), instB: new Float32Array(plant.slice(4)) }, [tree()]);
  assert.deepEqual(whole, ['brush']);
  const packed = new Uint32Array(4), t = tree();
  packPlant(packed, 0, new Float32Array(plant), 0);
  t.low = lowLeaves(t);
  releaseBaked([t]);
  assert.equal(t.src.leaves.pos.length, 0);
  assert.deepEqual(walk({ packed, instA: new Float32Array(), instB: new Float32Array() }, [t]), whole);
});
