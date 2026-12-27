import { test } from 'node:test';
import assert from 'node:assert/strict';
import {T,land} from './moves-real.mjs';
const {uniform}=await import('three/tsl');
const r=new T.WebGPURenderer({canvas:{width:1,height:1,addEventListener(){},style:{}}});
r.hasFeature=()=>false;
r.backend.device={limits:{maxUniformBufferBindingSize:65536}};
const camera=new T.PerspectiveCamera(70,1.5,.3,1e4);
function shader(mesh){
  assert.ok(mesh.material.maskNode,mesh.name+' has no dither gate');
  const b=r.backend.createNodeBuilder(mesh,r);
  b.camera=camera;b.scene=new T.Scene();
  b.build();
  assert.match(b.fragmentShader,/discard;/);
  return b;
}

test('both swaps submit complementary village geometry and retire it outside the guard',async()=>{
  window.dispatchEvent=()=>{};
  const {villages}=await import('./village/scene.ts');
  const scene=new T.Scene(),update=villages(scene,camera);
  const phone=!!process.env.MOVES_PHONE, x=phone?-864:-832,z=phone?-288:-320;
  const move=d=>{
    camera.position.set(x+d,land.floor(x,z)+1.7,z);update();
    return scene.children.filter(m=>m.userData.cellX===x && m.userData.cellZ===z);
  };
  for(const boundary of phone?[65,159]:[146,340]){
    const pair=move(boundary*.92);
    assert.equal(pair.length,2);
    const [a,b]=pair.map(m=>m.userData.share).sort((x,y)=>y-x);
    assert.ok(a>0 && a<1 && Math.abs(a+b+1)<1e-6);
    pair.forEach(shader);
    assert.equal(move(boundary+18).length,0);
  }
});

test('near, middle and far flowers all mask coverage, including stems',async()=>{
  const {flowerMaterial,flowerGeometry,FLOWER_RINGS}=await import('./flowers.ts');
  const {BLADE}=await import('./grass-keep.ts');
  const ctx={time:uniform(0),prevTime:uniform(0),wind:uniform(0)};
  const rings=process.env.MOVES_PHONE ? FLOWER_RINGS.map((r,i)=>({...r,radius:[7,16,37][i],florets:[12,5,2][i]})) : FLOWER_RINGS;
  for(const [i,spec] of rings.entries()){
    const a=new T.StorageBufferAttribute(4*BLADE,4,Uint32Array);
    const mat=flowerMaterial({...spec,inner:rings[i-1]?.radius??0},a,4,ctx,null,new T.Vector3(0,1,0));
    const m=new T.Mesh(flowerGeometry(spec.florets),mat);
    const b=shader(m);
    assert.ok(b.vertexShader.includes('smoothstep'));
  }
});

test('herd and contact shadow have a distance gate before CPU culling',async()=>{
  const {batch}=await import('./life/render.ts'),{contact}=await import('./life/contact.ts');
  const scene=new T.Scene(),a=new Float32Array(9);
  batch(scene,{name:'horse',index:new Uint16Array([0,1,2]),color:a,position:a,normal:a,data:new Uint16Array(24),rows:1,width:3});
  const coverage={shadow:.5}, shadows=contact(scene,coverage);
  const share=scene.children[1].geometry.attributes.contactShare;
  const horse={x:-1450,z:620,yaw:0,kind:'horse',size:1};
  for(const k of [.5,.25]){
    coverage.shadow=k;
    const version=share.version;
    shadows.add(horse,0);
    shadows.flush();
    assert.ok(share.version>version,'the new opacity must reach the next frame');
    assert.deepEqual([...share.array.slice(0,5)],Array(5).fill(k));
  }
  assert.equal(scene.children.length,2);
  for(const m of scene.children)shader(m);
});
