import { test } from 'node:test';
import assert from 'node:assert/strict';
import { savePose, takePose } from './stood.ts';
import { noteUploads } from './free-memory.ts';
import { registerHooks } from 'node:module';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
// (Vite's `?raw` imports, which Node does not know: the file's text)
registerHooks({ load: (url, ctx, next) => url.endsWith('?raw') ? { format:'module', shortCircuit:true, source:`export default ${JSON.stringify(readFileSync(new URL(url.slice(0,-4)),'utf8'))}` } : next(url, ctx) });

globalThis.location = { search: '' };
globalThis.matchMedia = () => ({ matches: false });

test('1 optional pose survives denied and corrupt storage', () => {
  const pose = [1,2,3,4,5,true];
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw Error(); } });
  savePose(pose);
  assert.equal(takePose(), undefined);
  let raw;
  Object.defineProperty(globalThis, 'sessionStorage', { value: {
    getItem: () => raw, removeItem: () => raw = null, setItem: (_, s) => raw = s
  } });
  for (raw of ['[', '{}', '[1,2,3,4,5,6]', '[null,2,3,4,5,true]', '[1e400,2,3,4,5,true]']) assert.equal(takePose(), undefined);
  savePose(pose);
  assert.deepEqual(takePose(), pose);
  assert.equal(takePose(), undefined);
});

test('4 invalid and oversized ratios', async () => {
  globalThis.window = { innerWidth: 1000, innerHeight: 500, devicePixelRatio: 2 };
  const { createResolution } = await import('./resolution.ts');
  let pr = 1;
  const renderer = {
    backend: { device: { limits: { maxTextureDimension2D: 8192 } } },
    getSize: v => v.set(1000,500), setPixelRatio: r => pr = r, getPixelRatio: () => pr,
    getDrawingBufferSize: v => v.set(Math.floor(1000*pr), Math.floor(500*pr))
  };
  for (const val of ['bad','0','-1','Infinity','1e300','5e-324']) {
    const r = createResolution(renderer, {}, { setSize() {} }, new URLSearchParams('pr='+val+'&outpr='+val));
    r.fit();
    if (!(Number.isFinite(+val) && +val > 0)) assert.deepEqual([r.basePR,r.outPR], [1.5,2]);
    for (const v of [r.output,r.render,r.taa]) assert.ok(v.x <= 8192 && v.y >= 1);
  }
});

test('6 final sweep ends tracking and counts only transfers', () => {
  const backend = { createAttribute() {} };
  const sweep = noteUploads({ backend });
  const array = new Uint8Array(2e6);
  array.buffer.transfer = undefined;
  backend.createAttribute({ array });
  assert.equal(sweep([]), 0);
  delete array.buffer.transfer;
  backend.createAttribute({ array });
  assert.equal(sweep([], true), 2);
  backend.createAttribute({ array: new Uint8Array(2e6) });
  assert.equal(sweep([]), 0);
});

test('8 failed crew closes pending, active and late jobs', async () => {
  const { Crew } = await import('./crew.ts');
  let stopped = 0, finish;
  const crew = new Crew(() => ({ terminate: () => stopped++ }), 2);
  const active = crew.run(() => new Promise(r => finish = r));
  const failed = crew.run(async () => { throw Error('bad'); });
  const queued = crew.run(async () => assert.fail());
  await Promise.all([assert.rejects(failed,/bad/), assert.rejects(queued,/dismissed/)]);
  finish();
  await active;
  await assert.rejects(crew.run(async () => {}), /dismissed/);
  assert.equal(stopped, 2);
});

globalThis.self = new EventTarget();
test('5 measured wide reach stays resident and eastern reaches are admitted', async () => {
  const { readFileSync } = await import('node:fs');
  const { course, makeCourse } = await import('./river/course.ts');
  makeCourse(readFileSync(new URL('../public/valley/course.json', import.meta.url)), () => 0);
  const { debris } = await import('./river/detail.ts');
  const d = debris();
  const eye = { x:-2429.1, y:0, z:-18096.9 };
  d.update(eye);
  const meshes = d.group.children.slice();
  assert.ok(meshes.length);
  d.update(eye);
  assert.deepEqual(d.group.children.map(m => m.uuid), meshes.map(m => m.uuid));
  d.update({...course.reduce((a,b) => a.x > b.x ? a : b), y:0});
  assert.ok(d.group.children.length);
});

test('9 capacity exhaustion cannot report a ready destination', async () => {
  const { followForest } = await import('./forest-window.ts');
  const { waits } = await import('./jump.ts');
  const forest = { chunks: { partition: () => [], size: [] } };
  globalThis.document = { baseURI: 'https://test.invalid/' };
  globalThis.Worker = class {
    postMessage(id) { this.onmessage({ data: typeof id === 'number' ? {tile:id, trees:new Float32Array(8), bushes:[]} : {} }); }
    terminate() {}
  };
  followForest({}, forest, { request: { cfg:{ radius:1024, names:{}, heights:[] } }, runs:[] }, () => {});
  const { ready } = waits.pop();
  for (let i = 0; i < 120; i++) forest.streamInstances({ x:-120, z:-20819 });
  assert.equal(ready(-120,-20819), false);
  delete globalThis.document;
});

test('10 slot zero writes both endpoints and regenerates mips', async () => {
  const land = await import('./land-window.ts');
  const { COVER, ROAD } = await import('./valley.ts');
  const { waits } = await import('./jump.ts');
  COVER.d = new Uint8Array(1281*1281*4);
  ROAD.d = new Uint8Array(4096*4096);
  const writes = [], mips = [];
  const backend = { get: t => ({ texture:t }), generateMipmaps:t => mips.push(t),
    device: { queue: { writeTexture: (dst,_,layout,size) => writes.push([dst.texture,dst.origin,size]) } } };
  const near = { image:{ width:1024 }, generateMipmaps:true }, mask = { generateMipmaps:true };
  globalThis.document = { baseURI:'https://test.invalid/' };
  globalThis.Worker = class {
    postMessage({row}) {
      const cover = new Uint8Array(1281*80*4).fill(7);
      this.onmessage({data:{ row, cover, road:[], colour:cover, mask:new Uint8Array(1282*80*4), canopy:cover }});
    }
  };
  land.followBands({ backend }, near, mask, {});
  land.advanceLand(-19200);
  land.advanceLand(-19200);
  assert.deepEqual(writes.filter(([t]) => t === mask), [[mask,[0,0,0],[1282,80]],[mask,[0,1280,0],[1282,1]]]);
  assert.deepEqual(mips,[near,mask]);
  assert.equal(COVER.d.at(-1),7);
  waits.pop();
  delete globalThis.document;
});

test('7 untimed frames do not append samples', async () => {
  const { createAutoQuality } = await import('./auto-quality.ts');
  const aq = createAutoQuality({backend:{trackTimestamp:false}}, { on:false }, {value:1}, () => {}, () => 1, null);
  const push = Array.prototype.push;
  let pairs = 0;
  try {
    Array.prototype.push = function(...a) {
      if (Array.isArray(a[0]) && a[0].length === 2 && a[0][1] === 20) pairs++;
      return push.apply(this,a);
    };
    for (let i = 0; i < 1200; i++) aq.step(.02);
  } finally { Array.prototype.push = push; }
  assert.equal(pairs,0);
});

test('12 fine and local mask revisions invalidate stationary cells', async () => {
  const v = await import('./valley.ts');
  const start = v.reliefVersion, before = v.maskVersion;
  v.fadeFine(.5);
  assert.equal(v.reliefVersion,start);
  v.fadeFine(1);
  assert.equal(v.reliefVersion,start+1);
  v.setRow(8,0);
  assert.equal(v.masksChanged(-5,25,before),true);
  assert.equal(v.masksChanged(900,25,before),false);
});

test('13 quarry is measured in the original visit frame', async () => {
  const { inQuarry } = await import('./ground/quarry.ts');
  assert.ok(inQuarry(-1027.1,-10586.9));
  assert.ok(!inQuarry(0,0));
  assert.ok(!inQuarry(-930,-15330));
});

test('14 live light moves and night sun is below horizon', async () => {
  const { setHour,lightDirection,sunPath } = await import('./sky/hours.ts');
  setHour(9);
  const v = lightDirection.value.clone();
  setHour(16);
  assert.ok(v.distanceTo(lightDirection.value) > .5);
  setHour(0);
  assert.ok(sunPath.value.y < 0);
});

test('15 stationary replant publishes once', async () => {
  const { createLitterMap } = await import('./ground/litter-map.ts');
  const litter = createLitterMap(), cam = { x:0, z:0 };
  const plant = () => litter.plant({ a:new Float32Array(), b:new Float32Array(), radius:512 });
  plant();
  litter.update(cam,0);
  const v = litter.texture.version;
  plant();
  for(let i=0;i<60;i++) litter.update(cam,0);
  assert.equal(litter.texture.version, v+1);
});

test('17 reveal counts draws, ignores skipped frames, and cleans up errors', async () => {
  const { jump, sceneDrawn, haste } = await import('./jump.ts');
  let moves = 0, frames = 0, removed = 0;
  globalThis.requestAnimationFrame = cb => {
    if (moves === 2 && ++frames % 3 === 0) sceneDrawn();
    cb(performance.now());
  };
  globalThis.document = { createElement: () => ({
    style:{}, getContext:()=>null, animate:()=>({cancel(){},finished:Promise.resolve()}), remove:()=>removed++
  }) };
  const canvas = { after(){} };
  await jump(canvas, () => { moves++; return {x:0,z:0}; });
  assert.equal(frames,24);
  await assert.rejects(jump(canvas, () => { throw Error('move'); }),/move/);
  assert.equal(removed,2);
  assert.equal(haste.on,false);
  delete globalThis.document;
});
test('failed startup terrain and horizon bakes send errors', async () => {
  const { supplyValley } = await import('./valley.ts');
  await import('./terrain-worker.ts');
  supplyValley('toratau', Array.from({length:7}, () => new ArrayBuffer(8)));
  for (const data of [{ n:Infinity, step:1, dz:1, x:0, z:0 }, { n:2, spans:null }]) {
    const replies = [];
    self.postMessage = msg => replies.push(msg);
    await self.onmessage({data});
    assert.equal(replies.length,1);
    assert.equal(typeof replies[0].error,'string');
  }
});

test('atlas uses simulated or physical phone sizes', async () => {
  for (const [touch,coarse,width] of [[0,false,256],[1,false,128],[0,true,128]]) {
    location.search = '?touch='+touch;
    globalThis.matchMedia = () => ({ matches:coarse });
    const atlas = await import('./nanite-lib/impostors/atlas.ts?case='+touch+coarse);
    assert.deepEqual([atlas.TILE_W,atlas.TILE_H],[width,2*width]);
  }
  location.search = '';
  globalThis.matchMedia = () => ({ matches:false });
});
test('18 Russian performance panel shows translated values', async () => {
  globalThis.document = { documentElement:{}, querySelectorAll:()=>[] };
  globalThis.requestAnimationFrame = () => {};
  location.search = '?lang=ru';
  const { PerfPanel } = await import('./perf-panel.ts');
  const k = Object.fromEntries('caption fps rate frame gpu res quality scene hw'.split(' ').map(key => [key,{}]));
  PerfPanel.prototype.paint.call({
    k, el:{classList:{toggle(){}}}, snap:{avgFps:25, samples:1, refresh:60},
    details:()=>({ gpu:{total:0}, resolution:{taa:true}, quality:{tau:2, scale:1} })
  },true);
  assert.match(k.caption.textContent,/ПРОГРЕВ/);
  assert.match(k.quality.innerHTML,/ВРУЧНУЮ/);
  assert.match(k.gpu.innerHTML,/НЕТ ДАННЫХ/);
  delete globalThis.document;
  location.search = '';
});

test('21 waypoint preserves vector identity and refreshes survey height', async () => {
  const v = await import('./valley.ts');
  const { createWaypoint } = await import('./waypoint.ts');
  globalThis.document = { body:{appendChild(){}}, createElement:()=>({
    classList:{add(){},contains:()=>true}, querySelector:()=>({})
  }) };
  const marker = createWaypoint(true), shared = marker.target;
  marker.select('yuraktau');
  assert.equal(marker.target,shared);
  assert.deepEqual([shared.x,shared.z],[-122.3,-20831.3]);
  v.installFine('yuraktau',new Uint16Array(4).fill(640).buffer,new ArrayBuffer(0));
  marker.update({});
  assert.equal(shared.y,24);
  delete globalThis.document;
});

test('9 a short step that frees a slot retries an exhausted tile', async () => {
  const { followForest } = await import('./forest-window.ts');
  const { waits } = await import('./jump.ts');
  const chunks = { partition:()=>[[0]], start:[0], size:[1], box:new Float32Array(6) };
  const forest = { chunks, inst:{}, instA:new Float32Array(4), instB:new Float32Array(4), typeValues:[{z:1,w:1}] };
  let writes = 0;
  const backend = { get:()=>({buffer:{}}), device:{queue:{writeBuffer:()=>writes++}} };
  globalThis.document = { baseURI:'https://test.invalid/' };
  globalThis.Worker = class {
    postMessage(id) {
      this.onmessage({ data: typeof id === 'number' ? {tile:id, trees:new Float32Array(8), bushes:[]} : {} });
    }
    terminate() {}
  };
  followForest({backend},forest,{request:{cfg:{radius:2048}},runs:[{tile:16}]},()=>{});
  for (let i = 0; i < 120; i++) forest.streamInstances({x:1530,z:-768});
  assert.equal(writes,0);
  for (let i = 0; i < 120; i++) forest.streamInstances({x:1650,z:-768});
  assert.equal(writes,1);
  waits.pop();
  delete globalThis.document;
});
test('17 bounded fallback identifies both delayed stream and missing draws', async t => {
  const { jump, waits } = await import('./jump.ts');
  let now = 0;
  const warnings = [];
  t.mock.method(performance, 'now', () => now);
  t.mock.method(console, 'warn', (...parts) => warnings.push(parts));
  globalThis.requestAnimationFrame = cb => cb(now += 500);
  globalThis.document = { createElement: () => ({
    style:{}, getContext:()=>null, animate:()=>({cancel(){},finished:Promise.resolve()}), remove(){}
  }) };
  waits.push({ name:'test stream', ready:()=>false });
  try {
    await jump({after(){}}, () => ({x:0,z:0}));
    assert.deepEqual(warnings[0][1],['test stream']);
    assert.equal(warnings[1][1],8);
    assert.equal(now,8000);
  } finally {
    waits.pop();
    delete globalThis.document;
  }
});
test('16 delayed initial kind blocks readiness and determines replacement size', async () => {
  const { supplyValley } = await import('./valley.ts');
  supplyValley('toratau', Array.from({length:7}, () => new ArrayBuffer(8)));
  const { fetch, Worker } = globalThis;
  let release, size, ready = false;
  const kind = new Promise(r => release = r);
  globalThis.document = { baseURI:'https://test.invalid/' };
  globalThis.fetch = async url => ({ ok:true, blob:async () => url, arrayBuffer:async () => new Uint8Array(gzipSync(new Uint8Array(1024 + 2048 ** 2))).buffer });
  globalThis.createImageBitmap = url => url.includes('kind.jpg') ? kind : {};
  globalThis.Worker = class {
    postMessage(job) {
      if (job.valley) return;
      if (job.key) { size = job.size; return; }
      const data = job.spans ? { pixels:new Uint8Array(), ms:0 } :
        job.n ? { h:new Float32Array(), normal:new Uint8Array() } : { atlas:[], near:[] };
      queueMicrotask(() => this.onmessage({data}));
    }
    terminate() {}
  };
  try {
    const { groundReady, followLand } = await import('./ground-map.ts');
    groundReady.then(() => ready = true);
    await new Promise(r => setTimeout(r, 200));
    assert.equal(ready,false);
    const image = { width:2401, height:2401 };
    release(image);
    await groundReady;
    followLand({ initTexture:t => assert.equal(t.image,image), backend:{device:{queue:{}}} }, {});
    const { streamAt } = await import('./terrain-stream.ts');
    streamAt(-10587);
    assert.equal(size,2401);
  } finally {
    Object.assign(globalThis, { fetch, Worker });
    delete globalThis.document;
    delete globalThis.createImageBitmap;
  }
});

