// The grass's keep passes as WGSL: node src/grass-program.test.mjs
import { T } from './moves-real.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.location.href = 'http://x/';
const { uniform } = await import('three/tsl'), { buildKeepPass, makeGrassCounters } = await import('./grass-keep.ts'), { ringCapacity } = await import('./ground/blade-grid.ts');
const renderer = new T.WebGPURenderer({ canvas: { style: {}, addEventListener() {}, getContext: () => null, setAttribute() {}, width: 1, height: 1 } }), { backend } = renderer;
renderer.hasFeature = backend.hasFeature = () => false;
Object.assign(backend, { renderer, compatibilityMode: false });
backend.utils.getTextureSampleData = () => ({ primarySamples: 1, isMSAA: false });
const ctx = { sunDir: uniform(new T.Vector3(0, 1, 0)), cover: { texture: new T.DataTexture(new Uint8Array(4), 1, 1), extent: 2400 }, scale: 1, counters: makeGrassCounters(new Array(8).fill(3)) };
const u = { wind: uniform(1), time: uniform(0), prevTime: uniform(0) }, radius = [13, 32, 74, 190];
const builds = radius.map((far, k) => {
  const cell = .09 * 2 ** k, r = { k, cell, radius: far, inner: k ? radius[k - 1] : 0, nextCell: k < 3 ? cell * 2 : null, S: 64, tiles: 8, toGround: k === 3 ? [40, 90] : null };
  const { pass } = buildKeepPass(ctx, r, ringCapacity(r), u);
  return [1, 2].map(() => {
    const b = backend.createNodeBuilder(pass, renderer);
    Object.assign(b, { material: null, compute: pass }).build();
    return b;
  });
});
const programs = builds.map(([first]) => first.computeShader);
/** What is asked of a uniform that this shader does not have, or has as something else. */
const strangers = (wgsl) => {
  const textures = new Set([...wgsl.matchAll(/var (nodeUniform\d+) : texture/g)].map((m) => m[1])), numbers = new Set([...wgsl.matchAll(/^\s*(nodeUniform\d+) : (?!texture)/gm)].map((m) => m[1]));
  return [...[...wgsl.matchAll(/texture(?:SampleLevel|Load|Dimensions)\( (nodeUniform\d+)/g)].filter((m) => !textures.has(m[1])), ...[...wgsl.matchAll(/object\.(nodeUniform\d+)/g)].filter((m) => !numbers.has(m[1]))].map((m) => m[0]);
};

test('every ring asks for the ground and the wind with the uniforms of its own shader', () => {
  assert.ok(strangers(programs[0].replace(/var nodeUniform\d+ : texture/, 'var other : texture')).length > 0, 'the check sees a stranger');
  for (const [k, wgsl] of programs.entries()) assert.deepEqual([...new Set(strangers(wgsl))], [], `ring ${k}`);
});
test('a pass built again binds the same things and asks for nothing it does not have', () => {
  for (const [k, [first, again]] of builds.entries()) {
    assert.equal(again.getBindings().flatMap((g) => g.bindings).length, first.getBindings().flatMap((g) => g.bindings).length, `ring ${k}`);
    assert.deepEqual([...new Set(strangers(again.computeShader))], [], `ring ${k}`);
  }
});
test('the words of a stem and its wind are written once in a shader, however many plants it lists', () => {
  for (const wgsl of programs) for (const name of ['bladeSway', 'bladeWords']) assert.equal(wgsl.match(new RegExp(`fn ${name}`, 'g')).length, 1);
  assert.ok(programs[1].match(/bladeWords\(/g).length > 2);
  for (const [k, wgsl] of programs.entries()) assert.ok(wgsl.length < 145 * 1024, `ring ${k}: ${Math.round(wgsl.length / 1024)} KB`);
});
test('pasture width and root light share a fade across rings', () => {
  for (const source of programs.slice(0, 2))
    assert.match(source.replace(/\s/g, ''), /\*0\.054\)\),(nodeVar\d+)\).*mix\(0\.68,0\.49,\w+\),\1\)/);
});
