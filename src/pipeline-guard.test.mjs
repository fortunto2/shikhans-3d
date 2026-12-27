import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import PipelineUtils from 'three/src/renderers/webgpu/utils/WebGPUPipelineUtils.js';

const tick = () => new Promise(resolve => setImmediate(resolve));
const bad = new Error('private driver text');
async function visit(t) {
  const { guardPipelines } = await import('./pipeline-guard.ts?' + encodeURIComponent(t.name));
  const events = [], log = [], actions = [], scopes = [], pending = [];
  globalThis.window = { sda: (...args) => events.push(args) };
  t.after(() => { delete globalThis.window; });
  t.mock.method(console, 'error', (...args) => log.push(args));
  const d = Object.assign(new EventTarget(), {
    pushErrorScope(filter) { scopes.push({ filter, error: null }); },
    async popErrorScope() { return scopes.pop().error; },
    createPipelineLayout() { return {}; },
  });
  for (const kind of ['Render', 'Compute']) {
    const key = 'create' + kind + 'Pipeline';
    d[key] = function(desc) {
      assert.equal(this, d);
      if (desc.throws) throw bad;
      if (!desc.ok) scopes.findLast(s => s.filter === 'validation').error = bad;
      return desc;
    };
    d[key+'Async'] = function() {
      assert.equal(this, d);
      const task = Promise.withResolvers();
      pending.push(task);
      return task.promise;
    };
  }
  const install = () => guardPipelines(d, () => actions.push('panel'), () => actions.push('simple'));
  install();
  return { d, events, log, actions, pending, scopes, install };
}

test('unrelated errors stay local, including validation next to a successful pipeline', async t => {
  const { d, events, log, actions, scopes, install } = await visit(t);
  const original = d.createRenderPipeline;
  install();
  assert.equal(d.createRenderPipeline, original);
  d.dispatchEvent(Object.assign(new Event('uncapturederror'), {error:bad}));
  d.pushErrorScope('validation');
  const good = { label:'renderPipeline_terrain_7', ok:true };
  assert.equal(d.createRenderPipeline(good), good);
  scopes.at(-1).error = bad;
  assert.equal(await d.popErrorScope(), bad);
  await tick();
  assert.deepEqual(log.filter(row => row.includes(bad)), [[bad]]);
  assert.deepEqual([events, actions], [[], []]);
});

test('nested scopes, repeated flowers and a later fatal pass', async t => {
  const { d, events, log, actions, scopes } = await visit(t);
  d.pushErrorScope('validation');
  d.pushErrorScope('internal');
  for (const id of [1,2]) d.createRenderPipeline({label:'renderPipeline_flower_'+id});
  assert.equal(await d.popErrorScope(), null);
  assert.equal(await d.popErrorScope(), bad);
  assert.deepEqual(scopes, []);
  assert.deepEqual(actions, []);
  assert.deepEqual(events, [['forest_pipeline_failed', {placement:'flower'}]]);
  assert.ok(log.some(row => row.includes(bad)));
  d.createRenderPipeline({label:'renderPipeline_RenderPipeline_33'});
  await tick();
  assert.deepEqual(actions, ['panel']);
  assert.deepEqual(events[1], ['forest_pipeline_failed', {placement:'RenderPipeline'}]);
});

test('reused descriptors, reverse completion, unchanged promises', async t => {
  const { d, pending, actions, events, scopes } = await visit(t);
  const desc = { label:'renderPipeline_terrain_14' };
  const a = d.createRenderPipelineAsync(desc);
  desc.label = 'renderPipeline_floor_9';
  const b = d.createRenderPipelineAsync(desc);
  desc.label = '';
  assert.equal(a, pending[0].promise);
  assert.deepEqual(scopes, []);
  pending[1].reject(bad);
  await assert.rejects(b, bad);
  assert.deepEqual(actions, ['simple']);
  pending[0].reject(bad);
  await assert.rejects(a, bad);
  assert.deepEqual(actions, ['simple','panel']);
  assert.deepEqual(events.map(e => e[1].placement), ['floor','terrain']);
});

test('sync throws propagate and close scopes even without analytics', async t => {
  const { d, scopes, actions, log } = await visit(t);
  delete window.sda;
  assert.throws(() => d.createComputePipeline({label:'terrain',throws:true}), bad);
  assert.deepEqual(actions, []);
  assert.throws(() => d.createRenderPipeline({label:'renderPipeline_resolve_42',throws:true}), bad);
  assert.deepEqual(actions, ['panel']);
  assert.equal(log.length, 2);
  assert.deepEqual(scopes, []);
});

test('Three still marks failed compute pipelines and resolves compileAsync', async t => {
  const { d, pending, actions, events } = await visit(t);
  const utils = new PipelineUtils({device:d, get:x => x});
  utils._reportShaderDiagnostics = () => {};
  for (const promises of [null, []]) {
    const pipeline = {computeProgram:{stage:'compute', name:'cull', module:{}}};
    utils.createComputePipeline(pipeline, [], promises);
    if (promises) { pending[0].reject(bad); await Promise.all(promises); }
    await tick();
    assert.equal(pipeline.error, true);
  }
  assert.deepEqual(events, [['forest_pipeline_failed', {placement:'cull'}]]);
  assert.deepEqual(actions, []);
});

const source = path => readFileSync(new URL(path, import.meta.url),'utf8');
test('Page and Hold share the threshold, pass labels and persistent fallback', () => {
  const setup = source('ground/setup.ts'), start = source('webgpu-start.ts');
  assert.match(setup, /textureLimit >= 22\) applyFloor[^;]+;\s*else applyFarFloor/);
  assert.match(setup, /floor.name = 'floor'; high.material.name = 'terrain'/);
  assert.match(setup, /simple: high.material/);
  assert.match(source('taa.ts'), /mat.name = 'resolve'/);
  assert.match(start, /const failPipeline = [^}]*ui.fail/);
  assert.match(start, /guardPipelines\(gpuBackend\(renderer\).device, failPipeline, .*nearGround.material = ground.floor = ground.simple/);
  assert.match(start, /nearGround.material = ground.floor;/);
});

test('a fatal panel survives reveal and reopens after reveal', async () => {
  const classes = new Set();
  const classList = { add:x=>classes.add(x), remove:x=>classes.delete(x), contains:x=>classes.has(x) };
  globalThis.document = {documentElement:{},querySelectorAll:()=>[],body:{classList}};
  globalThis.location = {search:'?lang=en'};
  const { LoadingScreen } = await import('./loading.ts');
  const ui = Object.assign(Object.create(LoadingScreen.prototype), {
    root:{classList}, status:{}, progress:{}, errorPanel:{}, errorDetail:{}, estimate:null, update(){}, note(){},
  });
  await ui.reveal();
  assert.ok(classes.has('is-ready'));
  ui.fail('failed');
  assert.ok(!classes.has('is-ready'));
  await ui.reveal();
  assert.ok(!classes.has('is-ready'));
});
