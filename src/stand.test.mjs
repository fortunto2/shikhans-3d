import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { plants, habit, BELL, slots } from './colonies.ts';

// Evaluate the actual compute expression on scalar inputs, without a GPU.
// p is a survey coordinate in 20 m cells. Noise warp is zero for these probes.
class Value {
  constructor(x) { this.x = x; }
  valueOf() { return this.x; }
  toVar() { return this; }
  add(v) { return n(+this + +v); }
  sub(v) { return n(this-v); }
  mul(v) { return n(this*v); }
  min(v) { return n(Math.min(this,v)); }
  floor() { return n(Math.floor(this)); }
  fract() { return this.sub(this.floor()); }
  lessThan(v) { return n(+this < +v); }
  lessThanEqual(v) { return n(+this <= +v); }
  greaterThan(v) { return n(+this > +v); }
  greaterThanEqual(v) { return n(+this >= +v); }
  equal(v) { return n(+this === +v); }
  notEqual(v) { return n(+this !== +v); }
  and(v) { return n(+this && +v); }
  not() { return n(!+this); }
}
const n = x => new Value(x);
const mocks = {
  'three/tsl': { float:n, int:Number, vec4:n, smoothstep:n, select:(c,a,b)=>+c?a:b,
    mix:(a,b,t)=>n(a*(1-t)+b*t), uniformArray: rows=>({element:i=>rows[i]}) },
  'three/webgpu': { Vector4: class {
    constructor(a,b,c,d) { this.xz={toVar(){return this},x:n(a),y:n(c)}; this.yw={toVar(){return this},x:n(b),y:n(d)}; }
  }},
  './autumn.ts': { season:n(0) }, './seed.ts': { SALT:0 },
  './noise-map.ts': { noiseSlope:()=>({yz:0}), noiseAt:n },
  './ground-map.ts': { colonyKind:(p,_,j)=>n(Math.floor(+p+.58*j)) },
};
globalThis.standMocks = mocks;
const hooks = registerHooks({resolve(id,ctx,next) {
  if (!Object.hasOwn(mocks,id)) return next(id,ctx);
  const code = 'export const {'+Object.keys(mocks[id])+'}=globalThis.standMocks['+JSON.stringify(id)+']';
  return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(code)};
}});
const {standAt} = await import('./bloom.ts');
hooks.deregister();
delete globalThis.standMocks;
function sample(slot,{i=0,j=0,own=.1,stone=0,patch=0,jitter=.5}={}) {
  const leaf = {mod:m=>({equal:k=>({all:()=>n([i,j].every(v=>(v%m+m)%m===k))})})};
  const {plant,density} = standAt(n(slot),leaf,n(jitter),n(own),n(stone),n(patch),n(patch),n(patch));
  return {id:Math.floor(plant),density:+density};
}
const source = file => readFileSync(new URL(file,import.meta.url),'utf8');
const flowers = source('flowers.ts');
const share = Number(flowers.match(/get\('flowers'\) \?\? ([.\d]+)/)[1]);
test('singles, groups and mats respond differently to a drift',()=>{
  assert.equal(new Set(habit).size,plants.length);
  const response = (slot,stone=0)=>sample(slot,{stone,patch:1}).density-sample(slot,{stone}).density;
  assert.ok(response(5)<.05 && response(0)>.1 && response(11,1)>.32);
  for (const [k,row] of slots.entries()) for (let side=0;side<4;side++) {
    const q=sample(k+.5,{stone:side%2,own:side<2?.1:.9,i:2,j:2});
    assert.equal(q.id,row[side]);
    assert.ok(Math.abs(q.density-(k===4||k===5?.2:.105)*(1-.45*habit[q.id])*
      (k>=13 && !(side%2) && q.id!==BELL?.26:1))<1e-6);
  }
});
test('bells have a companion and at most one eligible root per aligned square metre',()=>{
  let found=0;
  for(let k=0;k<16;k++) for(const stone of [0,1]) for(const own of [.1,.9]){
    const ids=[];
    for(let i=-5;i<0;i++) for(let j=0;j<5;j++)ids.push(sample(k,{stone,own,i,j}).id);
    const bells=ids.filter(id=>id===BELL).length;
    assert.ok(bells<=1);
    if(bells){assert.equal(new Set(ids).size,2);found++;}
  }
  assert.ok(found>=5);
});
test('no species fills a fifth of candidate cells in expectation, even at peak',()=>{
  for(let k=0;k<16;k++) for(const stone of [0,1]){
    const sums=plants.map(()=>0);
    for(let i=0;i<100;i++){
      const q=sample(k,{stone,own:(i+.5)/100,patch:1});
      sums[q.id]+=q.density*share/100;
    }
    assert.ok(Math.max(...sums)<.2);
    if(k>=13&&!stone)assert.ok(Math.max(...sums)<.05);
  }
  assert.match(source('bloom.ts'),/grain\)\.mul\(\.18\)/);
});
test('pasture keeps visible heads in quiet grass, with more on woodland margins',()=>{
  const pasture=Number(source('fields/atlas.ts').match(/crop.equal\(5\),float\(([.\d]+)\)/)[1]);
  const visible=(k,f)=>2500*(share*f-.055)*(sample(k).density-.045);
  assert.ok(visible(2,pasture)>5);
  assert.ok(visible(4,1)>2*visible(0,1));
  assert.match(flowers,/smoothstep\(0, 0.055, chance.*smoothstep\(0, 0.045, keep/);
  assert.match(flowers,/standAt\(at, leaf, rnd\(31\), rnd\(24\)/);
});
test('two sides blend over the survey boundary',()=>{
  const weights=[.65,.85,1.05,1.25].map(x=>Array.from({length:100},(_,i)=>
    sample(x,{jitter:(i+.5)/100}).id===slots[1][0]).filter(Boolean).length);
  assert.ok(weights[0]>0 && weights[3]<100 && weights.every((w,i)=>!i||w>weights[i-1]));
});
