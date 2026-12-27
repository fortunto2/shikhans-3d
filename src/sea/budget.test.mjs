// Run SEA_BENCH=1 node --test src/sea-budget.test.mjs in isolation for
// timing limits. Shared-suite timings include contention from other tests.
import {T,land} from '../moves-real.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const {winter}=await import('./winter.ts'),{optics}=await import('./light.ts');
const {contactGrid}=await import('./grid.ts'),{floorAt,shelf}=await import('./bed.ts');
const {setHour}=await import('../sky/hours.ts');
const y=await import('../years/index.ts');
const bench=!!process.env.SEA_BENCH;
// Estimate buffer writes from three's version/usage rules. Count
// interleaved storage only once. Include small matrix uniform blocks.
function traffic(scene){
 const last=new Map(),motions=new Set(['Mammoths','Calves','Saiga','Breath','Tracks','Contact','Spindrift']);
 return ()=>{
   let still=0,moving=0;
   for(const m of scene.children){
     if(!m.visible || !m.count)continue;
     const seen=new Set();
     for(const attr of [...Object.values(m.geometry.attributes),m.instanceMatrix]){
       if(!attr)continue;
       const a=attr.isInterleavedBufferAttribute?attr.data:attr;
       if(seen.has(a))continue;
       seen.add(a);
       const uniform=a===m.instanceMatrix && a.count<=1024 && !a.isStorageInstancedBufferAttribute;
       if(!uniform && a.usage!==T.DynamicDrawUsage && last.get(a)===a.version)continue;
       last.set(a,a.version);
       const bytes=!uniform && a.updateRanges.length?a.updateRanges.reduce((s,r)=>s+r.count*a.array.BYTES_PER_ELEMENT,0):a.array.byteLength;
       if(motions.has(m.name))moving+=bytes;else still+=bytes;
     }
   }
   return [still,moving];
 };
}
test('ice frame time and upload traffic while standing, walking and running',async()=>{
 setHour(18);await y.setYear(y.ice);y.advanceYear(6);
 const misses=[];
 const n=bench?600:150;
 for(const phone of [false,true]){
   const grid=contactGrid(phone,floorAt),scene=new T.Scene(),o=optics(),eye=new T.Vector3();
   scene.add(shelf(o,grid));
   const run=winter(scene,o,phone,grid),read=traffic(scene);
   for(const [speed,limit] of [[0,.1],[1.6,1.5],[6,2]]){
     const times=[];let fixed=0,live=0,writes=0;
     for(let i=-120;i<n;i++){
       const d=(i+120)*speed/60;
       eye.set(-1450+.914*d,0,620-.407*d);eye.y=land.floor(eye.x,eye.z)+1.7;
       const start=performance.now();
       run(eye,-1.152,(i+120)/60,i===-120);grid.flush();
       const ms=performance.now()-start;
       const [a,b]=read();
       if(i<0)continue;
       times.push(ms);fixed+=a;live+=b;if(a)writes++;
     }
     times.sort((a,b)=>a-b);
     const p95=times[Math.ceil(n*.95)-1];
     console.log({phone,speed,median:times[n/2],p95,peak:times.at(-1),fixed:fixed/n,live:live/n,writes});
     if(!speed){
       assert.equal(fixed,0,'stationary support and plants');
       assert.ok(live>0 && live/n<4096,'moving herd with a stationary viewer');
       // Repeating exactly the same instant must not even send a pose.
       run(eye,-1.152,(n+119)/60);grid.flush();
       assert.deepEqual(read(),[0,0]);
     }else{
       assert.ok(writes>0 && writes<n/3);
       assert.ok(live/n<8192,'motion batches');
     }
     if(bench && p95>=limit)misses.push({phone,speed,p95,limit});
   }
 }
 assert.deepEqual(misses,[]);
});

test('a stationary reef keeps the shelf and every colony resident',async()=>{
 const {garden}=await import('./garden.ts');
 await y.setYear(y.reef);y.advanceYear(6);
 for(const phone of [true,false]){
   const g=contactGrid(phone,floorAt),s=new T.Scene(),o=optics();
   s.add(shelf(o,g));
   const tick=garden(s,o,phone,g),read=traffic(s);
   const eye=new T.Vector3(0,floorAt(0,14)+2,14);
   tick(eye);g.flush();
   assert.ok(read()[0]>0);
   for(let i=0;i<5;i++){
     tick(eye);g.flush();
     assert.deepEqual(read(),[0,0]);
   }
 }
});
