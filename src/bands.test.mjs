import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const code = stripTypeScriptTypes(readFileSync(new URL('./band-worker.ts', import.meta.url), 'utf8'))
  .replace(/^import .*$/gm, '');
const open = Function('self','grab','createImageBitmap','OffscreenCanvas','autumnAt', code +
  ';return load => { read = load; return bake }');
for (const mode of ['ignored','rejected','ok']) {
  const sources = [], sent = [], calls = [];
  const decode = async (...args) => {
    calls.push(args.length);
    if (mode === 'rejected' && args.length > 5) throw Error('unsupported');
    return {width:mode === 'ok' ? args[5].resizeWidth : 4096, close() {}};
  };
  class Canvas {
    getContext() { return this; } fillRect() {}
    drawImage(image, x, y, w = image.width, h = image.width/16) {
      assert.deepEqual([x,y,w,h],[0,0,2048,128]);
    }
    getImageData() { return {data:new Uint8Array(2048*128*4)}; }
  }
  const bake = open({postMessage: b => sent.push(b)},async () => ({blob(){}}),decode,Canvas,()=>0)
    (async () => { const a = new Uint8Array(4096*256); sources.push(a); return a; });
  const run = url => bake({data:{url,width:2048,x:0,z:0,row:-8,density:1}});
  await run('A'); assert.deepEqual(calls,mode === 'rejected' ? [6,5] : [6]);
  await run('A'); assert.equal(sources.length,2);
  await run('B'); assert.deepEqual(sources.slice(0,2).map(a=>a.byteLength),[0,0]);
  assert.equal(sent[0].road.length,4096*256);
}
