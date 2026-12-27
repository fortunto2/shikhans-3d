import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';

registerHooks({
  load(url, ctx, next) {
    if (!url.endsWith('?raw')) return next(url, ctx);
    const source = readFileSync(new URL(url.slice(0, -4)), 'utf8');
    return { shortCircuit: true, format: 'module', source: 'export default ' + JSON.stringify(source) };
  }
});
globalThis.location = { search: '' };
globalThis.GPUBufferUsage = { STORAGE: 1, COPY_SRC: 2, UNIFORM: 4 };
const { format, stack } = await import('./encode.ts');

function card(...codecs) {
  return { features: new Set(codecs.map(c => 'texture-compression-' + c)),
    limits: { maxStorageBuffersPerShaderStage: 8, minUniformBufferOffsetAlignment: 256 } };
}

test('Unsupported, ETC2-only and disabled paths leave raw pixels and renderer untouched', () => {
  const t = new THREE.DataTexture(new Uint8Array(64), 4, 4);
  for (const device of [card(), card('etc2'), card('astc','bc')]) {
    location.search = device.features.size === 2 ? '?squeeze=0' : '';
    assert.equal(format(device), undefined);
    assert.equal(stack({ backend: { device } }, t), false);
    assert.equal(t.format, THREE.RGBAFormat);
    assert.equal(t.image.data.byteLength, 64);
  }
  location.search = '';
});

test('Prefer ASTC then BC and honour forced BC', () => {
  const both = card('bc', 'astc');
  assert.equal(format(both), THREE.RGBA_ASTC_4x4_Format);
  assert.equal(format(card('bc')), THREE.RGBA_BPTC_Format);
  location.search = '?squeeze=bc';
  assert.equal(format(both), THREE.RGBA_BPTC_Format);
  assert.equal(format(card('astc')), undefined);
  location.search = '';
});

// Model queue ordering and ownership. This deliberately exposes no timer API.
function fixture(lose) {
  const log = [], copies = [], cuts = [], buffers = [];
  const device = Object.assign(card('astc'), {
    createShaderModule({code}) {
      assert.equal(code.match(/var<storage/g).length, 1);
    },
    createComputePipeline: () => ({ getBindGroupLayout() {} }),
    createBuffer({size, usage}) {
      if (lose === 'allocation' && buffers.length) throw Error('device lost');
      const b = { usage, unmap() {}, getMappedRange: () => new ArrayBuffer(size), destroy() { b.freed = true; } };
      buffers.push(b);
      return b;
    },
    createBindGroup({entries}) {
      assert.equal(entries.filter(e => e.resource.buffer?.usage & GPUBufferUsage.STORAGE).length, 1);
      cuts.push(entries[2].resource.offset);
    },
    createCommandEncoder: () => ({
      beginComputePass: () => ({ setPipeline(){}, setBindGroup(){}, dispatchWorkgroups(){}, end(){} }),
      copyBufferToTexture(src, dst, extent) { copies.push([src.bytesPerRow, ...dst.origin, ...extent]); },
      finish(){}
    }),
    queue: {
      writeTexture() { log.push('write'); },
      submit() {
        if (lose === 'submit') throw Error('device lost');
        log.push('submit');
      }
    }
  });
  const t = new THREE.DataArrayTexture(new Uint8Array(0), 8, 8, 2);
  t.userData.alphaScales = Array(8).fill(1);
  const layers = [0,1].map(() => ({px: new Uint8ClampedArray(256)}));
  const renderer = {
    initTexture(tex) {
      if (tex !== t) tex.addEventListener('dispose', () => log.push('disposed'));
    },
    backend: { device, generateMipmaps() { log.push('mips'); },
      get: tex => ({ texture: tex === t ? { format:'astc-4x4-unorm', width:8, height:8, mipLevelCount:4 }
        : { createView: () => ({}) } }) }
  };
  const run = () => stack(renderer, t, {layers, cutout:true});
  return { run, log, copies, cuts, layers, buffers };
}

test('Two layers without timers on an eight-buffer device, physical tail blocks and aligned rows', () => {
  const f = fixture();
  assert.equal(f.run(), true);
  assert.deepEqual(f.log, ['write','mips','submit','write','mips','submit','disposed']);
  assert.deepEqual(f.cuts, Array.from({length:8}, (_,i) => 256*i));
  assert.deepEqual(f.copies, [0,1].flatMap(z => [8,4,4,4].map(w => [256,0,0,z,w,w,1])));
  assert.ok(f.buffers.every(b => b.freed));
  assert.ok(f.layers.every(l => !l.px.byteLength));
});

for (const at of ['allocation', 'submit']) test('Synchronous loss at ' + at + ' releases pending sources and scratch', () => {
  const f = fixture(at);
  assert.throws(f.run, /device lost/);
  assert.ok(f.buffers.every(b => b.freed));
  assert.ok(f.layers.every(l => !l.px.byteLength));
  if (at === 'submit') assert.equal(f.log.at(-1),'disposed');
});

const { squeezeFloor } = await import('./floor.ts');
for (const codec of ['bc','astc']) test(codec+' floor staging preserves exact keys, heights and layer order', () => {
  const count = 4, width = 8, n = width * width;
  const rgba = (kind=0) => Uint8Array.from({length:4*n}, (_,i) => (kind*37+i)%256);
  const tex = () => new THREE.DataTexture(rgba(),width,width);
  const all = Uint8Array.from({length:4*n*count}, (_,i) => (i+37*Math.floor(i/(4*n)))%256);
  const maps = { map:tex(), height:tex(), normal:tex(), leaves:new THREE.DataArrayTexture(all.slice(),width,width,count) };
  const raw = new Map(), written = [];
  const device = card(codec);
  Object.assign(device, {
    createShaderModule(){}, createComputePipeline:()=>({ getBindGroupLayout(){} }),
    createBuffer:({size})=>({getMappedRange:()=>new ArrayBuffer(size), unmap(){}, destroy(){}}),
    createBindGroup(){},
    createCommandEncoder:()=>({
      beginComputePass:()=>({setPipeline(){},setBindGroup(){},dispatchWorkgroups(){},end(){}}),
      copyBufferToTexture(){},finish(){}
    }),
    queue:{
      submit(){},
      writeTexture(dst,bytes) { written.push(bytes.slice()); }
    }
  });
  const renderer = {
    initTexture(t) {
      if (t.source.dataReady && t.image.data) raw.set(t,t.image.data.slice());
    },
    backend: { device, generateMipmaps(){},
      get(t) { return {texture:{format:t.format===THREE.RGBA_ASTC_4x4_Format?'astc-4x4-unorm':'bc5-rg-unorm',
        width,height:width,mipLevelCount:4,createView:()=>({})}}; }
    }
  };
  squeezeFloor(renderer,maps);
  assert.deepEqual(raw.get(maps.height),rgba().filter((_,i)=>i%4===0));
  assert.deepEqual(written[1],rgba());
  for(const t of [maps.map,maps.normal,maps.leaves,maps.height])assert.equal(t.image.data.byteLength,0);
  if(codec==='bc'){
    assert.equal(maps.slopes.format,THREE.RED_GREEN_RGTC2_Format);
    assert.equal(maps.slopes.image.depth,5);
    assert.deepEqual(raw.get(maps.leaves),all.filter((_,i)=>i%4===0||i%4===3));
    for(let z=0;z<count;z++){
      assert.deepEqual(written[2+z].filter((_,i)=>i%4<2),rgba(z).filter((_,i)=>i%4===1||i%4===2));
    }
  }else{
    assert.equal(maps.normal.format,THREE.RGBA_ASTC_4x4_Format);
    assert.deepEqual(raw.get(maps.leaves),all);
  }
});
