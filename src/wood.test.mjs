import { T } from './moves-real.mjs';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
const {uv,float,vec3}=await import('three/tsl');
const {barkNormal}=await import('./forest/bark-look.ts');
const stems=await import('./forest/stems.ts');
// Emit real WGSL without a canvas context, adapter or GPU. Force the normal to be read.
const r=new T.WebGPURenderer({canvas:{width:1,height:1,addEventListener(){},style:{}}});
r.hasFeature=()=>false;
const m=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicNodeMaterial());
const tex=new T.DataArrayTexture(new Uint8Array(4),1,1,1);
m.material.colorNode=vec3(barkNormal(tex,uv(),float(0),float(0)));
const b=r.backend.createNodeBuilder(m,r);
b.camera=new T.PerspectiveCamera(); b.scene=new T.Scene();
b.build();
const frag=b.fragmentShader;
console.log('WGSL bytes',frag.length);
assert.ok(frag.includes('discard;'),'solid branches still cross the face');
for (const k of ['0.75','0.95','2.1','0.03']) assert.ok(frag.includes(k),k);
assert.ok(frag.indexOf('dpdx')<frag.indexOf('discard;'));
// The limb used in the walk trace is a real cross section in Lime Small.
const {generateTree}=await import('./species.ts'),{VARIANTS}=await import('./trees.ts');
const {bark}=generateTree(VARIANTS.find(v=>v.preset==='Lime Small'));
let crossed=false;
for(let i=0;i<bark.pos.length/3-6;i++){
  if(bark.uv[2*i]!==0 || bark.uv[2*i+10]!==1)continue;
  const a=new T.Vector3().fromArray(bark.pos,3*i);
  if(Math.abs(a.x+1.2)>.03 || a.y>2.1 || a.y<1.4)continue;
  const diameter=a.distanceTo(new T.Vector3().fromArray(bark.pos,3*i+3))/Math.sin(Math.PI/5);
  if(diameter>.06){crossed=true;break;}
}
assert.ok(crossed);
const p=new T.Vector3(3,5,7);
const times=[];
for(let j=0;j<100;j++) {
  const start=performance.now();
  for(let i=0;i<1000;i++)stems.partLimbs(p,1.7,i%2===0);
  times.push((performance.now()-start)/1000);
}
assert.ok(stems.walker.value.y< -1000);
stems.partLimbs(p,1.7,true);
assert.deepEqual(stems.walker.value.toArray(),[3,3.3,7]);
console.log('ms/update, median and worst batch',times.sort((a,b)=>a-b)[50],times.at(-1));
assert.ok(times.at(-1)<.05);
