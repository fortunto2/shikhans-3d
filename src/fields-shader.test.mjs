// What the fields' colour becomes as WGSL. A value that two branches share must be made before both: made inside the first, it is 0
// for everybody who does not go through it (the rows of 86 % of the fields ran east to west; both programs below were red then). node src/fields-shader.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

const text = (s) => ({ format: 'module', shortCircuit: true, source: `export default ${JSON.stringify(s)}` });
registerHooks({
  load: (url, ctx, next) => {
    if (url.endsWith('?raw')) return text(readFileSync(new URL(url.slice(0, -4)), 'utf8'));
    if (url.endsWith('?url&inline')) return text(`data:;base64,${readFileSync(new URL(url.split('?')[0])).toString('base64')}`);
    return next(url, ctx);
  },
});
globalThis.location = { search: '?seed=1', href: 'http://x/' };
globalThis.matchMedia = () => ({ matches: false });
globalThis.self = new EventTarget(); globalThis.window = globalThis.self;
const THREE = await import('three/webgpu');
const { Fn, float, vec3, positionWorld, instanceIndex, storage } = await import('three/tsl');
const atlas = await import('./fields/atlas.ts'), { harvest } = await import('./fields/paint.ts'), { cropStand } = await import('./fields/crops.ts');

const renderer = new THREE.WebGPURenderer({ canvas: { style: {}, addEventListener() {}, getContext: () => null, setAttribute() {}, width: 1, height: 1 } });
const { backend } = renderer;
renderer.hasFeature = backend.hasFeature = () => false;
Object.assign(backend, { renderer, compatibilityMode: false });
backend.utils.getTextureSampleData = () => ({ primarySamples: 1, isMSAA: false });

/** A pixel's program for this colour. */
function fragment(colour) {
  const material = new THREE.MeshBasicNodeMaterial(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  material.colorNode = Fn(colour)();
  const b = backend.createNodeBuilder(new THREE.Mesh(new THREE.PlaneGeometry(), material), renderer);
  Object.assign(b, { scene, camera, material, lightsNode: renderer.lighting.getNode(scene, camera) }).build();
  return b.fragmentShader;
}
function compute(program) {
  const b = backend.createNodeBuilder(program, renderer);
  Object.assign(b, { material: null, compute: program }).build();
  return b.computeShader;
}
/** The variables that are read where no assignment of theirs is sure to have run. */
function unset(wgsl) {
  const lines = wgsl.split('fn main')[1].split('\n'), stack = [0], set = {}, bad = new Set();
  let id = 1;
  for (const [n, line] of lines.entries()) {
    const s = line.trim();
    if (s.startsWith('}') && stack.length > 1) stack.pop();
    const m = s.match(/^(nodeVar\d+)(?:\.\w+)? = (.*)/);
    for (const v of (m ? m[2] : s).match(/nodeVar\d+\b/g) ?? []) {
      const all = set[v] ?? [];
      if (!all.some((d) => d.every((k, i) => stack[i] === k)) && all.length < 2) bad.add(`${v}, line ${n}: ${s.slice(0, 90)}`); // (two: both sides of an else)
    }
    if (m) (set[m[1]] ??= []).push([...stack]);
    if (s.endsWith('{')) stack.push(id++);
  }
  return [...bad];
}

test('the check sees a value made in one branch and read in another', () => {
  const program = (more) => `fn main {\n${more}nodeVar1 = 2;\nif (nodeVar1 > 1) {\nnodeVar2 = 3;\nnodeVar1 = nodeVar2;\n}\nif (nodeVar1 > 2) {\nnodeVar1 = nodeVar2;\n}\n}`;
  assert.equal(unset(program('')).length, 1);
  assert.equal(unset(program('nodeVar2 = 0;\n')).length, 0);
});
test('ground: every value of the fields is made before it is read, no screen step is taken in a branch', () => {
  const wgsl = fragment(() => harvest(atlas.fieldAt(positionWorld.xz), vec3(.2, .3, .1), float(.05), float(.1), float(.1), true));
  assert.deepEqual(unset(wgsl), []);
  let deep = 0;
  for (const line of wgsl.split('fn main')[1].split('\n')) {
    const s = line.trim();
    if (s.startsWith('}')) deep--;
    if (/dpd[xy]|textureSample\(/.test(s)) assert.ok(deep <= 0, s.slice(0, 120));
    if (s.endsWith('{') && !s.startsWith('(')) deep++;
  }
});
test('grass: the same in the compute pass, without any screen step', () => {
  const out = storage(new THREE.StorageBufferAttribute(64, 4), 'vec4', 64);
  const wgsl = compute(Fn(() => {
    const field = atlas.fieldAt(vec3(float(instanceIndex), 0, 1).xz.toVar()), crop = cropStand(field, float(1), float(0), float(0), float(0));
    const colour = harvest(field, vec3(.2), float(.05), float(0), float(0), false).toVar();
    out.element(instanceIndex).x.assign(crop.density.add(crop.cut).add(crop.row).add(colour.x).add(field.contact));
  })().compute(64));
  assert.deepEqual(unset(wgsl), []);
  assert.doesNotMatch(wgsl, /dpd[xy]|textureSample\(/);
});
