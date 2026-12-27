import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { sample, position, flight, pose } from './path.ts';
import { dimensions } from './record.ts';
import { context, register, tool, onInput } from './bridge.ts';

const world = { limit:100, ceiling:200, floor:(x,z)=>Math.abs(x)<1 ? 100 : 0 };
const frames = [-10,10,20,60].map((x,i)=>({
  at:{ x,y:15,z:i*2 }, look:{ x:10,y:20,z:i }, seconds:[0,2,5,10][i],
}));
test('uneven spline hits position and aim at every key and banks between them',()=>{
  for (const k of frames) {
    const got = sample(world,frames,k.seconds);
    assert.deepEqual(got.at,k.at);
    assert.deepEqual(got.look,k.look);
  }
  assert.notEqual(sample(world,frames,3).bank,0);
});
test('clearance applies between keys and after clamping horizontal bounds',()=>{
  assert.equal(sample(world,frames.slice(0,2),1).at.y,100.6);
  assert.deepEqual(position(world,{x:200,z:-300,y:400},true),{x:100,z:-100,y:200});
  assert.equal(position(world,{x:0,z:0,height:-100},true).y,100.6);
});
test('flight and pose reject ambiguous, nonfinite, malformed or overlong requests',()=>{
  const key = { x:1,z:2,height:3,look:'toratau',seconds:0 };
  for (const seconds of [0,-1,61,Infinity,'1'])
    assert.equal(flight.safeParse({keys:[key,{...key,seconds}]}).success,false);
  assert.ok(flight.safeParse({keys:[key,{...key,seconds:60}]}).success);
  for (const input of [{},{x:NaN},{fov:Infinity},{look:'lake',yaw:10},{y:2,height:3},{extra:1}])
    assert.equal(pose.safeParse(input).success,false);
});
test('video stays in a 1080p box without upscaling',()=>{
  assert.deepEqual(dimensions(3840,2160),{width:1920,height:1080});
  assert.deepEqual(dimensions(900,1800),{width:540,height:1080});
  assert.deepEqual(dimensions(640,480),{width:640,height:480});
});
test('visitor interrupts once and listeners are removed',()=>{
  for (const name of ['keydown','touchstart','pointerdown','mousemove']) {
    const host = new EventTarget();
    let stops = 0;
    const off = onInput(host,()=>{ stops++; off(); });
    host.dispatchEvent(Object.assign(new Event(name),{buttons:1}));
    host.dispatchEvent(new Event('keydown'));
    assert.equal(stops,1);
  }
});
test('one registration per context, JSON content and errors, direct calls without WebMCP',async()=>{
  const registered = [], modelContext = {registerTool:t=>registered.push(t)};
  const page = context({modelContext},{});
  assert.equal(context({}, {modelContext}),page);
  const t = tool('camera_set','Set pose',pose,p=>p);
  for (const ctx of [context({},{}), page, page])
    register(ctx,[t],s=>z.toJSONSchema(s,{target:'draft-7',io:'input'}));
  assert.equal(registered.length,1);
  assert.deepEqual(await t.call({yaw:0}),{yaw:0});
  const [api] = registered;
  assert.equal(api.inputSchema.additionalProperties,false);
  assert.equal((await api.execute({yaw:'x'})).isError,true);
  assert.deepEqual(JSON.parse((await api.execute({yaw:2})).content[0].text),{yaw:2});
});

test('live controls share the eight WebMCP calls, cancel on input and reject missing years',async()=>{
  const { controls } = await import('../moves-real.mjs');
  Object.assign(document,{documentElement:{},querySelectorAll:()=>[]});
  const { createTools } = await import('./tools.ts');
  const c = controls(-800,600,0);
  globalThis.window = new EventTarget();
  const tools = new Map();
  const api = createTools(c,{ready:()=>true,hill:()=>'toratau'},1e6,{registerTool:t=>tools.set(t.name,t)});
  assert.equal(tools.size,8);
  assert.equal((await api.valley_places()).sights.length,10);
  assert.equal((await tools.get('world_set').execute({year:2000})).isError,true);
  const {camera} = await api.camera_set({x:50000,z:-50000,y:15000,pitch:100,fov:50});
  assert.deepEqual([camera.x,camera.z,camera.y],[27200,-27200,9000]);
  assert.ok(camera.pitch<90);
  assert.ok(Math.abs(camera.fov-50)<1e-6);
  const key = {x:900,z:500,height:140,look:'toratau',seconds:0};
  const path = {keys:[key,{...key,x:950,seconds:1}]};
  const first = api.camera_fly(path);
  const next = api.camera_fly(path);
  assert.equal((await first).status,'stopped');
  c.flight.update();
  window.dispatchEvent(new Event('keydown'));
  assert.equal((await next).status,'stopped');
  assert.equal(c.flight,undefined);
  assert.equal(c.camera.rotation.z,0);
  const y = await import('../years/index.ts');
  const reefDay = y.setYear(y.reef);
  await reefDay;
  await assert.rejects(api.camera_fly(path),/1949/);
  await y.setYear(y.today);
});
