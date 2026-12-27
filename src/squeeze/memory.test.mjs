import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { float } from 'three/tsl';
globalThis.matchMedia=()=>({matches:false});
globalThis.location={search:'?touch=1'};

test('Plants keep every type, autumn bucket, shortened basis and signed limits',async()=>{
  const {packPlant,readPlant}=await import('../nanite-lib/gpu/plant-record.ts');
  const p=new Uint32Array(12).fill(0xffffffff), out=new Float32Array(8);
  for(let t=0;t<32;t++)for(let level=0;level<16;level++)for(const phase of [.00001,3.1,Math.PI*2-.00001]){
    const src=new Float32Array([-16384,-128,32768-1/256,4-1/4096,-.98,1,t,level*Math.PI*2+phase]);
    packPlant(p,4,src,0);
    readPlant(p,4,out);
    for(let j=0;j<7;j++)assert.ok(Math.abs(src[j]-out[j])<.000062);
    assert.equal(Math.floor(out[7]/(2*Math.PI)),level);
    assert.equal(Math.floor(Math.fround(out[7]/Math.fround(2*Math.PI))),level);
    assert.ok(Math.abs(src[7]-out[7])<.00155);
    assert.equal(p[3],0xffffffff);assert.equal(p[8],0xffffffff);
  }
  for(const [j,v] of [16384,896,-32769,4,1.1,-1.1,32,101].entries()){
    const src=new Float32Array(8);src[j]=v;
    assert.throws(()=>packPlant(p,4,src,0), RangeError);
    src[j]=NaN;
    assert.throws(()=>packPlant(p,4,src,0), RangeError);
  }
});

test('Five words per vertex, both hemispheres, negative UVs and unchanged positions',async()=>{
  const {storeVertices}=await import('../nanite-lib/gpu/vertex-record.ts');
  const {fromOct}=await import('../nanite-lib/model/decode.ts');
  const dst=new Uint32Array(10), p=new Float32Array(dst.buffer);
  for(const z of [-1,-.001,0,.001,1])for(const x of [-1,0,1])for(const y of [-1,0,1]){
    const n=Math.hypot(x,y,z);if(!n)continue;
    storeVertices(dst,1,new Float32Array([-1,2,3,-.5,x/n,y/n,z/n,8.25]));
    assert.deepEqual([...p.slice(5,8)],[-1,2,3]);
    assert.equal(THREE.DataUtils.fromHalfFloat(dst[8]&65535),-.5);
    const offset=(dst[9]&7)+((dst[9]>>>16)&3)*8;
    assert.equal(THREE.DataUtils.fromHalfFloat(dst[8]>>>16)+3*offset,8.25);
    const d=fromOct((dst[9]&65528)<<16>>16,(dst[9]>>16)&~3);
    assert.ok(Math.hypot(d[0]-x/n,d[1]-y/n,d[2]-z/n)<.001);
  }
});
test('Large UV offsets retain their fractional repeats',async()=>{
  const {storeVertices}=await import('../nanite-lib/gpu/vertex-record.ts');
  const dst=new Uint32Array(5);
  for(const y of [63.99,64,64.01,74.199,0.08,0,21.2666,17.3225]){
    storeVertices(dst,0,new Float32Array([0,0,0,-1,0,0,1,y]));
    const decoded=THREE.DataUtils.fromHalfFloat(dst[3]>>>16)+3*((dst[4]&7)+((dst[4]>>>16)&3)*8);
    assert.ok(Math.abs(decoded-y)<.001);
  }
});
test('After a hill switch the startup survey no longer retains either original fine grid',async()=>{
  globalThis.self=new EventTarget();
  const v=await import('../valley.ts');
  const files=Array.from({length:7},()=>new ArrayBuffer(8));
  v.supplyValley('toratau',files.slice());
  await v.valleyReady;
  const received=[];
  const get=()=>v.handValley({postMessage:m=>received.push(m.valley)});
  await get();
  v.installFine('kushtau',new ArrayBuffer(18),new ArrayBuffer(0));
  await get();
  for(const i of [1,5]){
    assert.equal(received[0][i],files[i]);
    assert.equal(received[1][i].byteLength,0);
  }
  for(const i of [0,2,3,4,6])assert.equal(received[1][i],files[i]);
  assert.equal(v.HILL.h.length,9);
});

test('The wardrobe keeps only the index bytes from each group',async()=>{
  const {readFileSync}=await import('node:fs');
  const source=readFileSync(new URL('../../public/people/valley.bin',import.meta.url));
  const fetch=globalThis.fetch;
  try{
    globalThis.fetch=async()=>new Response(source);
    const {wardrobe}=await import('../people/gpu.ts');
    const {groups}=await wardrobe();
    let cursor=0;
    for(const {g} of groups){
      const count=source.readUInt32LE(cursor),indices=source.readUInt32LE(cursor+4);
      cursor+=8+count*12;
      assert.equal(g.index.array.buffer.byteLength,indices*2);
      assert.equal(Buffer.compare(Buffer.from(g.index.array.buffer),source.subarray(cursor,cursor+indices*2)),0);
      cursor+=indices*2;
    }
    assert.equal(cursor,source.length);
  }finally{globalThis.fetch=fetch}
});

test('A clipped worker tile transfers only its packed bytes, in planting order',async()=>{
  const {packTile,readPlant}=await import('../nanite-lib/gpu/plant-record.ts');
  for (const start of [0,8]) {
    const data = new Float32Array(48).fill(7);
    const src = data.subarray(start,start+32);
    for(let i=0;i<4;i++)src.set([100+i,-1,27000-i,1,.98,.1,i,7],8*i);
    const packed = packTile(src);
    assert.equal(packed.buffer.byteLength,64);
    const out = new Float32Array(8);
    for(let i=0;i<4;i++){
      readPlant(packed,4*i,out);
      assert.deepEqual([out[0],out[2],out[6]],[100+i,27000-i,i]);
    }
    if(start)assert.equal(data[0],7);
  }
});

test('Only the compact forest uses five vertex words, retaining a shared CPU and GPU plant mirror',async()=>{
  const {NaniteRenderer}=await import('../nanite-lib/gpu/renderer.ts');
  const renderer=new THREE.WebGPURenderer({canvas:{width:8,height:8}});
  renderer.backend.device={adapterInfo:{vendor:'apple'}};
  renderer.hasFeature=()=>false;
  const tree={id:0,name:'tree',height:10,radius:6,meta:new Uint32Array([0,1,0,0]),
    rec:new Float32Array(16),vtx:new Float32Array(24),idx:new Uint32Array([0,1,2]),stats:{}};
  const tex={bark:new THREE.DataArrayTexture(null,16,16,1),leaf:new THREE.DataArrayTexture(null,16,16,1),
    barkLayerOf:()=>float(0),leafLayerOf:()=>float(0),leafDither:true,alphaToCoverage:false};
  tex.leaf.userData.alphaScales=[1,1,1,1,1];
  const general=new NaniteRenderer(renderer,[tree],{a:new Float32Array(4),b:new Float32Array(4)},tex);
  assert.ok(general.arrays.vtx instanceof Float32Array);
  assert.equal(general.arrays.vtx.byteLength,96);
  const packed=new Uint32Array(4);
  const compact=new NaniteRenderer(renderer,[tree],{packed,a:new Float32Array(),b:new Float32Array()},tex);
  assert.equal(compact.instanceCount,1);
  assert.equal(compact.inst.value.array,packed);
  assert.ok(compact.arrays.vtx instanceof Uint32Array);
  assert.equal(compact.arrays.vtx.byteLength,60);
});

test('Planting workers retain the exact road samples, including adjacent runs across a boundary',async()=>{
  const {plantRoads}=await import('../plant-roads.ts');
  const source=new Uint8Array(4096*4096).fill(254);
  for(const i of [0,1,62,63,64,65,4095,4096,1024*1024-1,source.length-1]) source[i]=i&127;
  const {offsets,data}=plantRoads(source);
  assert.ok(offsets.byteLength+data.byteLength<2e6);
  for(let i=0;i<source.length;i++){
    const byte=data[offsets[i>>>6]+(i&63)];
    if(byte!==source[i])assert.fail('sample '+i);
  }
  source.fill(0);
  assert.equal(plantRoads(source),undefined);
});

test('After the synchronous bake only the worker sources are detached, leaving the renderer copies and late models',async()=>{
  const {releaseBaked}=await import('../free-memory.ts');
  const source=()=>new Float32Array(16).fill(2);
  const part=()=>({pos:source(),nrm:source(),uv:source(),idx:new Uint32Array(12)});
  const tree=()=>({vtx:source(),idx:new Uint32Array(3),rec:source(),meta:new Uint32Array(4),src:{bark:part(),leaves:part()}});
  const oak=tree(), late={...tree(),later:{}}, copy=oak.vtx.slice();
  releaseBaked([oak,late]);
  if(!ArrayBuffer.prototype.transfer)return;
  for(const a of [oak.vtx,oak.idx,oak.rec,oak.meta,...Object.values(oak.src.bark),oak.src.leaves.pos,oak.src.leaves.nrm,oak.src.leaves.uv])
    assert.equal(a.byteLength,0);
  assert.deepEqual(copy,source());
  assert.deepEqual(late.vtx,source());
  assert.deepEqual(late.src.bark.pos,source());
});
