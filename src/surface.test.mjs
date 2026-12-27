import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const code = stripTypeScriptTypes(readFileSync(new URL('./surface-worker.ts', import.meta.url), 'utf8'))
  .replace(/^import .*$/gm, '').replaceAll('export ', '');
for (const [size, reject] of [[2048,false],[2048,true],[4096,false]]) {
  const calls = [];
  let closed = false;
  const decode = async (_, opts) => {
    calls.push(opts?.resizeWidth);
    if (opts && reject) throw Error('unsupported');
    return { close() { closed = true; } };
  };
  class Canvas {
    getContext() { return { drawImage() {}, getImageData: () => ({ data: new Uint8Array(8) }) }; }
  }
  const road = new Uint8Array(4096 ** 2);
  road[1] = 11; road[2] = 22;
  const run = Function('createImageBitmap','OffscreenCanvas','grab','unpack',
    code.slice(code.indexOf('async function colour'), code.indexOf('let receiveStrip')) + ';return colour');
  const pixels = await run(decode, Canvas, async () => ({blob() {}}), () => road)('', size, null);
  assert.deepEqual(calls, size === 4096 ? [undefined] : reject ? [2048,undefined] : [2048]);
  assert.equal(pixels[7], size === 4096 ? 11 : 22);
  assert.ok(closed);
}
