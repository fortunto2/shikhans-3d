import { test } from 'node:test';
import assert from 'node:assert/strict';
import { savePose, takePose } from './stood.ts';
import { noteUploads } from './free-memory.ts';
import { registerHooks } from 'node:module';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
// (Vite's imports, which Node does not know: `?raw` the file's text, `?url&inline` a file as a data address)
const text = (s) => ({ format: 'module', shortCircuit: true, source: `export default ${JSON.stringify(s)}` });
registerHooks({
  load: (url, ctx, next) => {
    if (url.endsWith('?raw')) return text(readFileSync(new URL(url.slice(0, -4)), 'utf8'));
    if (url.endsWith('?url&inline')) return text(`data:;base64,${readFileSync(new URL(url.split('?')[0])).toString('base64')}`);
    return next(url, ctx);
  },
});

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
  const crew = new Crew(() => ({ addEventListener() {}, terminate: () => stopped++ }), 2);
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

test('7b a phone starts at its good picture and holds it for the first seconds', async () => {
  const { createAutoQuality } = await import('./auto-quality.ts');
  const auto = { on:true, phone:true, budget:26, share:.8, minTau:1, maxTau:4, scale:1, gpuMs:0 }, tau = { value:1 }, sized = [];
  const aq = createAutoQuality({backend:{trackTimestamp:false}}, auto, tau, (v) => { auto.scale = v; sized.push(v); }, () => 1.33, null);
  for (let i = 0; i < 60; i++) aq.step(.08); // (12 pictures a second: slow, but the world has only just come)
  assert.deepEqual([auto.tier, auto.scale, tau.value, sized], [1, 1, 2.5, []]);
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
  let release, size, ready = false, sentStrip = false;
  const kind = new Promise(r => release = r);
  globalThis.document = { baseURI:'https://test.invalid/' };
  globalThis.fetch = async url => ({ ok:true, blob:async () => url, arrayBuffer:async () => new Uint8Array(gzipSync(new Uint8Array(1024 + 2048 ** 2))).buffer });
  globalThis.createImageBitmap = url => url.includes('kind.jpg') ? kind : {};
  globalThis.Worker = class {
    postMessage(job) {
      if (job.valley) return;
      if (job.key) { size = job.size; return; }
      if (job instanceof Uint16Array) { sentStrip = job.length === 641*1681; return; }
      const data = job.spans ? { pixels:new Uint8Array(), ms:0 } :
        job.n ? { h:new Float32Array(), normal:new Uint8Array(), strip:job.returnStrip ? new Uint16Array(641*1681) : undefined } :
        { atlas:new Uint8Array(1282*2962*4), near:new Uint8Array(job.size*job.size*4) };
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
    assert.ok(sentStrip);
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


test('15 a glider flares: it touches the grass at a run, softly, and does not skim for long', async () => {
  const { Motion } = await import('./ride/rules.ts');
  const land = { floor:() => 0, wet:() => false, road:() => 1, river:[], water:() => NaN };
  for (const fast of [false, true]) {
    const s = new Motion('glider', { x:0, y:30, z:0, yaw:0 }, land);
    let low = 0, sink = 0;
    for (let i = 0; i < 6000 && !s.landed; i++) {
      const y = s.y;
      s.step(1/60, { drive:1, turn:0, lift:0, fast });
      sink = (y - s.y)*60;
      if (s.y < 2) low += 1/60;
    }
    assert.ok(s.landed);
    assert.ok(s.speed < 7, `touches at ${s.speed.toFixed(1)} m/s`);
    assert.ok(sink < 1.6, `falls at ${sink.toFixed(1)} m/s`);
    assert.ok(low < 3, `skims for ${low.toFixed(1)} s`);
  }
});

test('16 a trunk is solid and is slid round, a bush lets a horse through', async () => {
  const { watchStems, clearStems } = await import('./forest/stems.ts');
  const { VARIANTS, isBush } = await import('./trees.ts');
  const tree = VARIANTS.findIndex((v) => !isBush(v)), bush = VARIANTS.findIndex(isBush);
  const instA = new Float32Array([0,0,0,1, 0,0,10,1]), instB = new Float32Array([1,0,tree,0, 1,0,bush,0]);
  watchStems({ chunks:{ count:1, size:[2], start:[0], box:new Float32Array([-1,0,-1,1,20,11]) }, instA, instB });
  const p = { x:.05, z:-3 };
  let least = Infinity;
  for (let i = 0; i < 200; i++) { p.z += .07; clearStems(p, .3, .3, 0); if (p.z < 5) least = Math.min(least, Math.hypot(p.x,p.z)); }
  assert.ok(p.z > 9.5, `stuck at ${p.z}`);
  assert.ok(least > .3 + .06, `${least} m from the axis`);
  const q = { x:.1, z:10 };
  assert.equal(clearStems(q, .45, 0, 0), false);
  assert.equal(clearStems(q, .3, .3, 0), true);
  watchStems(null);
});

/** A walker on flat ground, with a page around him that hears nothing. */
async function walker(ground = () => 0) {
  const THREE = await import('three/webgpu');
  const { FlyControls } = await import('./controls.ts');
  const deaf = { addEventListener(){}, removeEventListener(){}, body:{ classList:{ toggle(){} } }, querySelector:() => ({ addEventListener(){} }), getElementById:() => null };
  globalThis.document = deaf;
  globalThis.window = deaf;
  const c = new FlyControls(new THREE.PerspectiveCamera(60, 1, .1, 1000), deaf);
  Object.assign(c, { groundAt:ground, walkEnabled:true, walking:true });
  return c;
}

test('22 off a ride the eye trails for the picture alone: the walker is at his place in every frame', async () => {
  const { camp } = await import('./room/camp.ts');
  const { heightAt, installFine } = await import('./valley.ts');
  installFine('toratau', new Uint16Array(4).fill(640).buffer, new ArrayBuffer(0));
  const c = await walker(heightAt), p = c.camera.position, dt = 1/60;
  const off = () => { c.settle(); p.set(5, heightAt(5,0) + 1.7, 0); c.trail.set(0, 20, 9); };
  c.rides = { update:() => false, leave() { off(); return true; } };
  off();
  let eye = 0;
  for (let i = 0; i < 90; i++) {
    c.update(dt);
    assert.ok(Math.hypot(p.x - 5, p.z) < 1e-6, `he stands at ${p.x}, ${p.z}`);
    assert.ok(Math.abs(p.y - heightAt(5,0) - 1.7) < 1e-3, `his head is ${p.y - heightAt(5,0)} m up`);
    c.follow(dt);
    if (!i) eye = p.y;
  }
  assert.ok(eye > 15 && Math.hypot(p.x - 5, p.z) < .1, 'the eye comes down to him');
  // Called to a friend in mid air: he arrives where he was sent and stays there.
  c.update(dt); c.follow(dt);
  const people = new Map(), room = camp(c, people);
  room.meet({ row:[1, 100, 50, 1.7, 0, 0, 0, 0, 0, 7] });
  const [x, z] = [p.x, p.z];
  assert.ok(c.cut, 'the picture drops its history');
  for (let i = 0; i < 60; i++) { c.update(dt); c.follow(dt); }
  assert.ok(Math.hypot(p.x - x, p.z - z) < 1e-6);
  delete globalThis.document;
});

test('23 a runner does not step over a pine in a slow frame', async () => {
  const { watchStems, clearStems } = await import('./forest/stems.ts');
  const { VARIANTS, isBush } = await import('./trees.ts');
  const tree = VARIANTS.findIndex((v) => !isBush(v)), r = .06 + VARIANTS[tree].height * .013 + .3;
  watchStems({ chunks:{ count:1, size:[1], start:[0], box:new Float32Array([-1,0,-1,1,20,1]) }, instA:new Float32Array([0,0,0,1]), instB:new Float32Array([1,0,tree,0]) });
  const c = await walker(), p = c.camera.position;
  let met = 0, across = Infinity;
  for (const x of [.02, .2, .35]) for (let start = 3; start < 4; start += .07) {
    const was = { x, z:start };
    c.solid = (q) => {
      if (clearStems(q, .3)) met++;
      if (was.z > 0 && q.z <= 0) across = Math.min(across, Math.abs(was.x + (q.x - was.x) * was.z / (was.z - q.z)));
      Object.assign(was, { x:q.x, z:q.z });
    };
    p.set(x, 1.7, start);
    c.velocity.set(0, 0, 0);
    c.run = true;
    c.keys.add('KeyW');
    for (let i = 0; i < 40; i++) c.update(.1);
  }
  assert.ok(met > 0, 'he never met it');
  assert.ok(across > r - .06, `through the trunk, ${across} m from its axis; bark and he need ${r}`);
  watchStems(null);
  delete globalThis.document;
});

test('24 a glider flares against a slope too', async () => {
  const { Motion } = await import('./ride/rules.ts');
  for (const slope of [.05, .2, .35]) for (const fast of [false, true]) {
    const land = { floor:(x) => Math.max(0, x) * slope, wet:() => false, road:() => 1, river:[], water:() => NaN };
    const s = new Motion('glider', { x:-60, y:14, z:0, yaw:-Math.PI/2 }, land);
    for (let i = 0; i < 9000 && !s.landed; i++) s.step(1/60, { drive:1, turn:0, lift:0, fast });
    assert.ok(s.landed, `still up at ${s.x}`);
    assert.ok(s.speed < 9, `slope ${slope}, ${fast}: touches at ${s.speed.toFixed(1)} m/s`);
  }
});

test('25 what the start frees is not what planting still reads', async () => {
  const { clearance } = await import('./road/network.ts');
  const start = readFileSync(new URL('./webgpu-start.ts', import.meta.url), 'utf8');
  const kept = start.match(/freeCopies\(\[([^\]]*)\]/)[1];
  assert.ok(kept.includes('roads.index') && kept.includes('roads.data'));
  assert.ok(Number.isFinite(clearance(0, 0)));
});

test('26 the wind is built again for land that came in, not at every step across a line', async () => {
  const v = await import('./valley.ts');
  const { followWind, shelterAt } = await import('./wind/shelter.ts');
  const { DataTexture } = await import('three/webgpu');
  let built = 0;
  const flag = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(DataTexture.prototype), 'needsUpdate');
  Object.defineProperty(DataTexture.prototype, 'needsUpdate', { configurable:true, set(on) { built++; flag.set.call(this, on); } });
  try {
    followWind(0, 0);
    built = 0;
    for (let i = 0; i < 50; i++) followWind(i % 2 ? 66 : 62, 0);
    assert.equal(built, 0, 'walking along the edge of a block');
    v.installFine('toratau', new Uint16Array(4).fill(640).buffer, new ArrayBuffer(0));
    followWind(0, 0);
    assert.equal(built, 1, 'the relief came in');
    followWind(0, 0);
    assert.equal(built, 1);
    followWind(200, 0);
    assert.equal(built, 2, 'he went on');
    assert.ok(Number.isFinite(shelterAt(200, 0).x));
  } finally {
    delete DataTexture.prototype.needsUpdate;
  }
});

test('27 insects leave with their flowers and come back after a failed reading', async t => {
  t.mock.method(console, 'warn', () => {});
  const { Flowers, rememberFlowers } = await import('./life/bugs-flowers.ts');
  const { Vector3, DataUtils } = await import('three/webgpu');
  const f = new Float32Array(16), h = new Uint16Array(f.buffer);
  for (let i = 0; i < 16; i += 8) {
    f.set([i/16, 0, 0], i);
    for (const [k, x] of [[6,.4],[7,1],[8,0],[9,0],[10,1],[11,.3],[12,.2]]) h[2*i+k] = DataUtils.toHalfFloat(x);
  }
  rememberFlowers({}, 0);
  let fail = false, reads = 0, late = () => {};
  const renderer = { async getArrayBufferAsync() { reads++; late(); if (fail) throw Error('lost'); return f.buffer; } };
  const grass = { sampleable:() => true, stats:async () => [{ kept:2 }] }, eye = new Vector3(), bugs = new Flowers();
  await bugs.sample(renderer, grass, eye, 1, 0);
  assert.equal(bugs.stems.length, 2);
  fail = true;
  eye.x = 100;
  await bugs.sample(renderer, grass, eye, 2, 0);
  assert.equal(bugs.stems.length, 0, 'the old flowers are 100 m away');
  await bugs.sample(renderer, grass, eye, 3, 0);
  assert.equal(reads, 2, 'rests');
  fail = false;
  await bugs.sample(renderer, grass, eye, 9, 0);
  assert.equal(bugs.stems.length, 2, 'and tries again');
  late = () => (eye.x = 300);
  eye.x = 200;
  await bugs.sample(renderer, grass, eye, 12, 0);
  assert.equal(bugs.stems.length, 0, 'read for a place he has left');
});

test('28 the theme goes on after a tab put away in its last seconds, and a replaced piece falls silent on an iPhone', async t => {
  t.mock.timers.enable({ apis:['setInterval'] });
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const run = (s) => { for (let i = 0; i < s*10; i++) { now += 100; t.mock.timers.tick(100); } };
  const made = [], heard = {};
  globalThis.Audio = class { paused = false; duration = 100; currentTime = 1; get volume() { return 1; } set volume(_) {} constructor(src) { this.src = src; made.push(this); } async play() { this.paused = false; } pause() { this.paused = true; } };
  const on = (type, f) => (heard[type] = f);
  globalThis.document = { hidden:false, addEventListener:on, baseURI:'https://test.invalid/' };
  globalThis.window = { addEventListener:on, removeEventListener(){}, setInterval:(...a) => setInterval(...a) };
  try {
    const { createTheme } = await import('./theme.ts');
    const theme = createTheme(new URLSearchParams(), false, { on:true });
    heard.pointerdown();
    run(5);
    made[0].currentTime = 98;
    document.hidden = true; heard.visibilitychange(); run(1);
    assert.ok(made[0].paused);
    document.hidden = false; heard.visibilitychange(); run(165);
    assert.equal(made.length, 2, 'the next round');
    theme.play('battle');
    run(1);
    assert.equal(made.length, 3);
    made[1].onended();
    run(4);
    assert.ok(made[1].paused, 'the old piece is over');
    assert.ok(!made[2].paused && made.length === 3, 'and does not take the new one with it');
  } finally {
    delete globalThis.document;
    delete globalThis.Audio;
  }
});

test('29 a visitor wears the same jacket in the crowd and near', async () => {
  const THREE = await import('three/webgpu');
  const { walker: figure } = await import('./room/walker.js');
  const { dyes } = await import('./ride/skin.ts');
  const colour = (salt) => {
    const a = figure({ T:THREE, phone:true, salt }).group.children[0].geometry.getAttribute('color').array;
    return a.reduce((s, x, i) => (s[i % 3] += x / (a.length / 3), s), [0,0,0]);
  };
  const seen = dyes.map((_, salt) => colour(salt));
  for (let i = 0; i < seen.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(...seen[i].map((x, k) => x - seen[j][k])) > .002, `${i} and ${j} are dressed alike`);
});

test('30 a phone holds no software rasterizer, and the packed files go once they are unpacked', async () => {
  location.search = '?touch=1';
  const phone = await import('./nanite-lib/gpu/constants.ts?case=phone');
  location.search = '';
  const desk = await import('./nanite-lib/gpu/constants.ts?case=desk');
  assert.deepEqual([phone.SOFTWARE, phone.SW_CAP, desk.SOFTWARE], [false, 1, true]);
  assert.ok(desk.SW_CAP > 1e6);
  const text = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.equal(text('./nanite-lib/gpu/culling.ts').match(/gpuOnly\(MAX_ITEMS/g), null, 'one list of work items for all sets');
  const { packedSurface } = await import('./valley.ts');
  await packedSurface();
  assert.deepEqual(await packedSurface(), [], 'handed over once');
});

test('33 a rider veers along a cut bank instead of going down its wall, and still creeps up a steep slope', async () => {
  const { Motion } = await import('./ride/rules.ts');
  const ride = (mode, land, yaw, seconds, z = 0) => {
    const s = new Motion(mode, { x:0, y:0, z, yaw }, land);
    let lean = 0, low = 0;
    for (let i = 0; i < seconds*60; i++) {
      s.step(1/60, { drive:1, turn:0, lift:0, fast:true });
      lean = Math.max(lean, Math.abs(s.pitch));
      low = Math.min(low, s.y);
    }
    return { s, lean, low };
  };
  const bank = { floor:(x,z) => z > -20 ? 0 : z > -20.4 ? (z+20)*6 : -2.4, wet:(x,z) => z < -20.5, road:() => 1, river:[], water:() => NaN };
  for (const mode of ['bike', 'horse']) for (const yaw of [0, .4, -.9]) {
    const { s, lean, low } = ride(mode, bank, yaw, 20);
    assert.ok(low > -.4, `${mode} goes down the wall to ${low.toFixed(2)} m`);
    assert.ok(lean < .7, `${mode} stands on his head: ${lean.toFixed(2)}`);
    assert.ok(Math.hypot(s.x, s.z) > 25, `${mode} is stuck ${Math.hypot(s.x, s.z).toFixed(1)} m away`);
  }
  // set down on the wall itself he finds level ground
  assert.ok(new Motion('horse', { x:0, y:0, z:-20.2, yaw:0 }, bank).y > -.4);
  // (Rustam, 25 Dec 2026: the bicycle always creeps on)
  const hill = { ...bank, floor:(x,z) => -z*1.4, wet:() => false };
  assert.ok(ride('bike', hill, 0, 20).s.z < -6);
});

test('34 a glider is carried over a wood and a river, and lands before them when there is room', async () => {
  const { Motion } = await import('./ride/rules.ts');
  const open = { floor:() => 0, wet:() => false, road:() => 1, river:[], water:() => NaN };
  const fly = (land, up) => {
    const s = new Motion('glider', { x:0, y:up, z:0, yaw:0 }, land); // (north: z falls)
    s.y = up;
    let through = 0, jerk = 0, was = 0, y = s.y;
    for (let i = 0; i < 90*60 && !s.landed; i++) {
      s.step(1/60, { drive:0, turn:0, lift:0, fast:false });
      const rise = (s.y-y)*60; y = s.y;
      if (i > 1) jerk = Math.max(jerk, Math.abs(rise-was)*60);
      was = rise;
      if (s.y < (land.tops?.(s.x, s.z) ?? 0)) through++;
    }
    return { s, through, jerk };
  };
  const wood = from => ({ ...open, tops:(x,z) => z < -from && z > -from-300 ? 18 : 0 });
  for (const [from, up] of [[150,30],[90,12],[200,24],[60,40]]) {
    const { s, through, jerk } = fly(wood(from), up);
    assert.equal(through, 0, `through the crowns, wood at ${from} m, from ${up} m`);
    assert.ok(s.landed && (s.z > -from || s.z < -from-300), `lands in the wood at ${s.z.toFixed(0)}`);
    assert.ok(jerk < 25, `a jerk of ${jerk.toFixed(0)} m/s2`);
  }
  assert.ok(fly(wood(200), 9).s.z > -200, 'low over a long meadow he simply lands');
  const { s } = fly({ ...open, floor:(x,z) => z < -80 && z > -240 ? -4 : 0, water:(x,z) => z < -80 && z > -240 ? -1 : NaN }, 16);
  assert.ok(s.landed && (s.z > -80 || s.z < -240), `in the river at ${s.z.toFixed(0)}`);
});

test('35 the theme streams through one element that a touch has started, ends softly and sleeps with the tab', async t => {
  const { Program } = await import('./sound/program.ts');
  const made = [], ramps = [];
  let allowed = false, now = 0;
  globalThis.Audio = class {
    constructor(src) { this.src = 'http://x/' + src; this.paused = true; this.currentTime = 0; this.duration = 97; this.plays = 0; made.push(this); }
    play() { if (!allowed && !this.started) return Promise.reject(Error('NotAllowed')); this.started = true; this.paused = false; this.plays++; return Promise.resolve(); }
    pause() { this.paused = true; }
  };
  t.after(() => delete globalThis.Audio);
  const node = { connect() { return node; }, disconnect() {} };
  const param = { value: 0, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime: v => ramps.push(v), setTargetAtTime: v => ramps.push(v) };
  const ctx = { get currentTime() { return now; }, createGain: () => ({ ...node, gain: param }), createMediaElementSource: () => node,
    decodeAudioData() { throw Error('decoded whole'); } };
  const settle = () => new Promise(r => setTimeout(r, 0));
  const p = new Program();
  p.choose('theme');
  p.bless(ctx); await settle();           // the finger goes down: not a gesture yet for an iPhone
  allowed = true; p.bless(ctx); allowed = false; await settle(); // it is lifted
  const [el] = made;
  assert.ok(el.started && el.paused, 'the touch starts it and it waits for the bus');
  p.tick(ctx, node); await settle();
  assert.ok(!el.paused && ramps.at(-1) > 0);
  p.hush(true); assert.ok(el.paused); p.hush(false); assert.ok(!el.paused, 'comes back with the tab');
  now = 95; el.currentTime = 95; p.tick(ctx, node);
  assert.equal(ramps.at(-1), 0, 'its last seconds go down');
  el.paused = true; el.onended();
  now = 110; p.tick(ctx, node); assert.ok(el.paused, 'the valley alone');
  now = 97 + 200; p.tick(ctx, node); await settle();
  assert.ok(!el.paused && el.currentTime === 0 && ramps.at(-1) > 0, 'the second round');
  assert.equal(made.length, 1);
});

test('36 a trunk never reaches into the corner of the picture, on a wide screen too', async () => {
  const { watchStems, clearStems, clearance } = await import('./forest/stems.ts');
  const { VARIANTS, isBush } = await import('./trees.ts');
  const tree = VARIANTS.findIndex((v) => !isBush(v)), near = .3, half = Math.tan(35*Math.PI/180);
  watchStems({ chunks:{ count:1, size:[1], start:[0], box:new Float32Array([-1,0,-1,1,20,1]) }, instA:new Float32Array([0,0,0,1]), instB:new Float32Array([1,0,tree,0]) });
  const radius = .06 + VARIANTS[tree].height*.013;
  for (const aspect of [.46, 1.78, 2.4]) {
    const room = clearance(near, 70, aspect);
    assert.ok(room < .7, `${room} m off a trunk`);
    for (let k = 0; k < 40; k++) {
      const p = { x:(k-20)*.05, z:0 };
      for (let i = 0; i < 60; i++) { p.z = -3+i*.1; clearStems(p, room, .3, 0); // he goes south and looks every way
        for (let a = 0; a < 6.3; a += .1) for (const side of [-1, 0, 1]) { // the near plane's edges and middle
          const x = p.x + near*(Math.cos(a) - side*half*aspect*Math.sin(a)), z = p.z + near*(Math.sin(a) + side*half*aspect*Math.cos(a));
          assert.ok(Math.hypot(x, z) > radius, `inside the trunk at ${p.x.toFixed(2)} ${p.z.toFixed(2)}, aspect ${aspect}`);
        }
      }
    }
  }
  watchStems(null);
});

test('37 a landed glider runs out under its wing before he steps off it', async () => {
  const { Motion } = await import('./ride/rules.ts');
  const land = { floor:()=>0, road:()=>9, wet:()=>false, water:()=>NaN, river:[] };
  const s = new Motion('glider', { x:0, y:20, z:0, yaw:0 }, land);
  const go = { drive:0, turn:0, lift:0, fast:false };
  let i = 0;
  for (; i < 6000 && !s.landed; i++) s.step(1/60, go);
  assert.ok(s.landed && !s.stopped, 'he is not off it as his feet touch');
  const touched = i, at = s.z;
  let v = s.speed;
  for (; i < 7000 && !s.stopped; i++) {
    s.step(1/60, go);
    assert.ok(s.speed <= v, 'he only slows down');
    v = s.speed;
  }
  const took = (i-touched)/60;
  assert.ok(took > .3 && took < 1.5, `${took} s`);
  assert.ok(at-s.z > .4 && at-s.z < 4, `${(at-s.z).toFixed(2)} m`);
  assert.ok(Math.abs(s.y-.5) < .05 && Math.abs(s.roll) < .05);
});

test('38 a step of the resolution keeps the last picture', async () => {
  const THREE = await import('three/webgpu');
  const { TAA } = await import('./taa.ts');
  const size = new THREE.Vector2(800, 600);
  const renderer = { coordinateSystem: THREE.WebGPUCoordinateSystem, getDrawingBufferSize: (v) => v.copy(size), setRenderTarget() {} };
  const scene = new THREE.RenderTarget(800, 600, { count: 2 });
  scene.depthTexture = new THREE.DepthTexture(800, 600);
  const taa = new TAA(renderer, scene, 1);
  let shown;
  taa.quad.render = () => { shown = { reset: taa.u.resetting.value, from: taa.historyTex.value.image.width }; };
  const camera = new THREE.PerspectiveCamera(70, 4/3, .3, 1e4), eye = new THREE.Vector3();
  const frame = () => { taa.jitter(camera, size.x, size.y); taa.resolve(camera, eye); return shown; };
  assert.equal(frame().reset, 1);
  assert.equal(frame().reset, 0);
  size.set(560, 420);
  assert.deepEqual(frame(), { reset: 0, from: 800 });
  assert.deepEqual(frame(), { reset: 0, from: 560 });
  taa.reset = true;
  assert.equal(frame().reset, 1);
});
