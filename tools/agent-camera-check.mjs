// Run beside npm run dev or npm run preview. No harness flag or real input.
import assert from 'node:assert/strict';
import { mkdir, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const port = Number(process.argv[2]);
assert(Number.isInteger(port) && port > 0 && port <= 65535, 'Usage: node tools/agent-camera-check.mjs PORT');
const out = resolve('tools/out/agent-camera');
process.env.TMPDIR = process.env.TEMP = process.env.TMP = resolve('tools/tmp/browser');
for (const dir of [out,process.env.TMPDIR]) await mkdir(dir,{recursive:true});
const start = Date.now();
const log = message => console.log(((Date.now()-start)/1000).toFixed(1)+'s',message);
log('1. Opening headless Chrome');
const browser = await chromium.launch({
  channel:'chrome', headless:true, args:['--enable-gpu','--ignore-gpu-blocklist','--enable-unsafe-webgpu'],
});
try {
  const page = await browser.newPage({ viewport:{width:1280,height:720}, acceptDownloads:true });
  page.on('pageerror',e=>console.error(e.message));
  await page.addInitScript(()=>{
    window.tools = new Map();
    Object.defineProperty(document,'modelContext',{ value:{ registerTool(tool) {
      if (window.tools.has(tool.name)) throw Error('Duplicate tool '+tool.name);
      window.tools.set(tool.name,tool);
    }}});
  });
  log('2. Waiting for the production controls and WebGPU');
  await page.goto('http://localhost:'+port+'/?hill=toratau&lang=en&room=off');
  // (an async predicate inside waitForFunction is a promise, always true: ask from here instead)
  const until = async(what,probe,ms)=>{
    for (const end = Date.now()+ms; !(await page.evaluate(probe)); await page.waitForTimeout(100))
      if (Date.now() > end) throw Error('Timed out: '+what);
  };
  await until('ready',async()=>window.tools.size===8 && (await window.valley.valley_state()).ready,180000);
  const call = (name,input={})=>page.evaluate(async([name,input])=>{
    const reply = await window.tools.get(name).execute(input);
    if (reply.isError) throw Error(name+' '+reply.content[0].text);
    return JSON.parse(reply.content[0].text);
  },[name,input]);
  log('3. Checking places, light, rides and camera');
  assert.equal((await call('valley_state')).origin,'toratau');
  const places = await call('valley_places');
  assert.equal(places.hills.length,4);
  await call('world_set',{year:2024,hour:places.hours.gold,autumn:false});
  assert.equal((await call('ride_start',{mode:'horse'})).ride,'horse');
  assert.equal((await call('ride_stop')).ride,null);
  const key = (angle,seconds) => ({
    x:950*Math.sin(angle), z:950*Math.cos(angle), height:460, look:'toratau', seconds,
  });
  await call('camera_set',{x:-300,z:1050,height:480,fov:58,look:'toratau'});
  const approach = await call('camera_fly',{keys:[key(-.3,0),key(0,1)]});
  assert.equal(approach.status,'completed');
  log('4. Filming a ten-second circuit and saving four frames');
  const keys = Array.from({length:9},(_,i)=>key(i*Math.PI/4,i*1.25));
  const [film,download] = await Promise.all([
    call('film_record',{keys}),
    page.waitForEvent('download',{timeout:30000}),
    (async()=>{
      await until('flying',async()=>(await window.valley.valley_state()).flying,5000);
      const t = Date.now();
      for (let i=0;i<4;i++) {
        await page.waitForTimeout(Math.max(0,t+750+2500*i-Date.now()));
        assert.ok((await page.evaluate(()=>window.valley.valley_state())).flying);
        await page.screenshot({path:resolve(out,'frame-'+(i+1)+'.png')});
      }
    })(),
  ]);
  assert.equal(film.status,'completed');
  const file = resolve(out,download.suggestedFilename());
  await download.saveAs(file);
  assert.ok((await stat(file)).size>0);
  log('5. Saved four frames and '+file);
} finally {
  await browser.close();
}
