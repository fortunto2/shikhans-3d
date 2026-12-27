import {T,bank} from './moves-real.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const y=await import('./years/index.ts');
const go=async t=>{await y.setYear(t);y.advanceYear(3);};
const {houses,...inventory}=await import('./village/data.ts');
const {clearWalls}=await import('./village/collide.ts');
const {villages}=await import('./village/scene.ts');
window.dispatchEvent=()=>{};

test('building dates govern both roofs and collisions, with ruin footprints reserved',async()=>{
 const present=inventory.standing??(()=>true), counts=[];
 assert.equal(houses.length,4607);
 for(const date of y.years){
   await go(date);
   counts.push(houses.filter(m=>present(m)).length);
 }
 console.log('homes',counts);
 assert.ok(counts[0]<counts[1] && counts[1]>100 && counts[1]<counts[2] && counts[2]<counts[3]);
 assert.ok(counts.every((n,i)=>!i || n>=counts[i-1]));
 assert.equal(counts.at(-1),houses.length);
 const wall=m=>clearWalls({x:m.x+.15,z:m.z+.08},.35);
 const sites=houses.filter(m=>m.outline.length===0 && m.kind===1 && wall(m));
 await go(1949);
 assert.ok(sites.filter(m=>!present(m)&&!wall(m)).length>1000);
 assert.equal(houses.filter(m=>inventory.barrack(m)).length,3);
 await go(2024);
});

test('a narrow-gauge bridge crosses both banks in 1949, then handover to two and three operating loops',async()=>{
 const scene=new T.Scene(),c=new T.PerspectiveCamera(),update=villages(scene,c);
 const moving=()=>scene.children.find(o=>o.name==='Limestone buckets');
 const view=(x,z)=>{c.position.set(x,32,z);update();};
 const positions=()=>scene.children.filter(o=>o.name==='Village').flatMap(o=>{
   const p=o.geometry.attributes.position, rows=[];
   for(let i=0;i<p.count;i++)if(p.getX(i)<-6070 && p.getX(i)>-6440 && Math.abs(p.getZ(i)+9435)<50)
     rows.push([p.getX(i),p.getY(i),p.getZ(i)]);
   return rows;
 });
 await go(1949);view(-6260,-9435);
 assert.equal(moving(),undefined);
 const trestle=positions();
 assert.ok(trestle.length>500,'missing pile bridge');
 assert.ok(trestle.some(([x,y,z])=>{const b=bank(x,z);return b && b.d<-10 && y>b.level+2;}));
 assert.ok(trestle.some(([x,y,z])=>{const b=bank(x,z);return b && b.d<-10 && y<b.level;}));
 await go(1962);view(-6260,-9435);
 assert.ok(positions().length<trestle.length/2);
 view(-2530,-9860);
 const buckets=moving();
 assert.ok(buckets?.isInstancedMesh && buckets.count>12);
 const count=buckets.count;
 const before=buckets.instanceMatrix.array.slice(0,count*16);
 update();
 assert.notDeepEqual(buckets.instanceMatrix.array.slice(0,count*16),before);
 await go(1975);update();
 assert.ok(moving().count>count*1.3);
 for(const date of [2012,2016,2022,2024]){
   await go(date);update();
   assert.ok(moving().count>count*1.3);
   assert.ok(moving().instanceMatrix.array.every(Number.isFinite));
 }
 await go(1949);update();
 assert.equal(moving(),undefined);
 await go(2024);update();
 assert.equal(scene.children.filter(o=>o.name==='Limestone buckets').length,1);
});

test('plank roofs at Toratau are down by 1962',async()=>{
 const scene=new T.Scene(),c=new T.PerspectiveCamera(),update=villages(scene,c);
 c.position.set(-489,75,289.5);
 const count=()=>{
   update();let n=0;
   for(const o of scene.children.filter(o=>o.name==='Village')){
     const p=o.geometry.attributes.position;
     for(let i=0;i<p.count;i++)
       if(Math.hypot(p.getX(i)+489,p.getZ(i)-289.5)<10 && p.getY(i)>67.1)n++;
   }
   return n;
 };
 await go(1949);const high=count();
 await go(1962);const low=count();
 console.log('barrack upper vertices',high,low);
 assert.ok(high>20 && high>low*2);
 await go(2024);assert.equal(count(),low);
});

test('year panel handles deep links, brackets, touch input and return to today',async()=>{
 const controls=[];
 const make=tag=>{const a={tag,style:{},kids:[],append(...b){this.kids.push(...b);},replaceChildren(){this.kids=[];},blur(){},setAttribute(k,v){this[k]=v;},addEventListener(k,f){this[k]=f;}};
 controls.push(a);return a;};
 Object.assign(document,{documentElement:{},querySelectorAll:()=>[],createElement:make});
 Object.assign(location,{search:'?lang=en&hill=toratau&year=1962',href:'https://example.org/?lang=en&hill=toratau&year=1962'});
 globalThis.history={replaceState(_,__,url){location.href=String(url);}};
 const {createYears}=await import('./clock.ts');
 assert.equal(typeof createYears,'function');
 const seen=[], line=make('div');let opened=0;
 const key=createYears(line,make('div'),{open(){opened++;},year(){},see:name=>()=>seen.push(name)});
 for(let i=0;i<200 && y.yearNow!==1962;i++)await new Promise(r=>setTimeout(r,10));
 const bar=controls.find(c=>c.tag==='input');
 assert.equal(y.yearNow,1962);
 assert.equal(bar['aria-valuetext'],'1962');
 key('BracketRight');assert.equal(y.yearNow,1975);
 key('BracketLeft');assert.equal(y.yearNow,1962);
 assert.ok(line.kids.includes(bar)); // (on the panel itself, in sight)
 assert.equal(opened,0);
 bar.value='0';bar.input();assert.equal(y.yearNow,1949);
 assert.equal(opened,1); // (what is known of the year comes up with it)
 const ways=controls.find(c=>c['aria-label']==='Go and see');
 assert.deepEqual(ways.kids.map(b=>b.textContent),['Shakhtau whole','Narrow gauge','The camp']);
 ways.kids[1].click();await new Promise(r=>setTimeout(r));
 assert.deepEqual(seen,['rail']);
 const left=ways.kids[2];
 key('BracketRight');left.click();await new Promise(r=>setTimeout(r)); // (a button of the year one has just left leads nowhere)
 assert.deepEqual(seen,['rail']);
 bar.value='0';bar.input();
 const today=controls.find(c=>c.tag==='button');
 today.click();
 assert.equal(y.yearNow,2024);
 assert.equal(today['aria-pressed'],'true');
 assert.ok(location.href.includes('hill=toratau') && !location.href.includes('year='));
 y.advanceYear(3);
});

test('rails under all four vehicles are level with the bridge',async()=>{
  const {railway}=await import('./years/rail.ts');
  const {Batch}=await import('./village/batch.ts');
  await go(1949);
  const b=new Batch(false), heights=[];
  b.face=(color,...points)=>{
    if(color!==0x463a2b && color!==0x513421)return;
    if(!points.every(p=>Math.abs(p[2])===1.14 || Math.abs(p[2])===1.42))return;
    for(const p of points){
      const [x]=b.point(p[0],p[2]);
      if(x>=-6330 && x<=-6149 && Math.abs(p[2])>1)heights.push(p[1]);
    }
  };
  railway((x,z,draw)=>{if(x<=-6120 && x>=-6370)draw(b,2);});
  assert.ok(heights.length>80);
  assert.ok(Math.max(...heights)-Math.min(...heights)<.001);
  await go(2024);
});

test('changing the quarry alone keeps the village meshes in place',async t=>{
  const scene=new T.Scene(),c=new T.PerspectiveCamera(),update=villages(scene,c);
  c.position.set(-2530,32,-9860);
  // On a slow machine the budget ends after one block: what the first look built must not wait to be built again.
  const now=performance.now.bind(performance);let late=0;
  t.mock.method(performance,'now',()=>now()+(late+=10));
  await go(2016);update();
  const ids=()=>scene.children.filter(o=>o.name==='Village').map(o=>o.id);
  const before=ids();
  for(let i=0;i<300;i++)update();
  assert.ok(before.length>0);
  assert.deepEqual(ids(),before);
  await go(2022);
  for(let i=0;i<300;i++)update();
  assert.ok(before.every(id=>ids().includes(id)));
  await go(2024);
});

test('a second change of year starts again with the nearest blocks',async t=>{
  const scene=new T.Scene(),c=new T.PerspectiveCamera(),update=villages(scene,c),box=new T.Box3();
  c.position.set(-2487,32,-9828);
  const now=performance.now.bind(performance);let late=0;
  t.mock.method(performance,'now',()=>now()+(late+=10));
  await go(2024);for(let i=0;i<300;i++)update();
  const far=o=>box.setFromObject(o).distanceToPoint(c.position);
  const all=()=>new Map(scene.children.filter(o=>o.name==='Village').map(o=>[o.id,far(o)]));
  const order=n=>{
    const out=[];
    for(let i=0;i<n;i++){
      const was=all();update();const is=all();
      const built=[...is].filter(([id])=>!was.has(id)).map(([,d])=>d);
      if(built.length)out.push(Math.min(...built));
    }
    return out;
  };
  await go(1949);
  for(let i=0;i<6;i++)update();
  await go(2024);
  const again=order(300);
  // (the blocks taken away beside the viewer come back first, not behind all that still waited)
  assert.ok(again.length>4 && Math.max(...again)>100);
  assert.ok(again[0]<30 && Math.max(...again.slice(0,3))<Math.max(...again)/2,again.map(Math.round).join(' '));
});

test('the grass window releases house plots in the early valley and reserves the track',async()=>{
  const {occupied,grassPlots}=await import('./village/mask.ts');
  await go(1949);
  const at=grassPlots?.()??occupied;
  assert.ok(houses.filter(m=>!inventory.standing(m) && !at(m.x,m.z)).length>4000);
  assert.ok(houses.every(m=>!inventory.standing(m) || at(m.x,m.z)));
  assert.ok(at(-6160,-9433));
  await go(2024);
  assert.ok(houses.every(m=>grassPlots()(m.x,m.z)));
});

test('the rider loses the same modern roads as the historical ground',async()=>{
  const {roadDistance}=await import('./valley.ts');
  const count=()=>{
    let n=0;
    for(let z=-1800;z<1800;z+=10)for(let x=-1800;x<1800;x+=10)
      if(roadDistance(x,z)<=0)n++;
    return n;
  };
  const now=count();assert.ok(now>1000);
  await go(1949);assert.ok(count()<now/4);
  await go(2024);assert.equal(count(),now);
});

test('the 1949 bridge carries a walker and ends at its sides',async()=>{
  const {trackFloor,railway}=await import('./years/rail.ts');
  const {trackZ}=await import('./years/route.ts');
  const {Batch}=await import('./village/batch.ts');
  const x=-6250,z=trackZ(x);
  await go(1949);
  railway((u,v,draw)=>{if(Math.abs(u-x)<30)draw(new Batch(false),1);});
  assert.equal(typeof trackFloor,'function');
  assert.ok(Math.abs(trackFloor(x,z)-bank(x,z).level-5.14)<.1);
  assert.equal(trackFloor(x,z+1.6),-Infinity);
  await go(1962);
  assert.equal(trackFloor(x,z),-Infinity);
  await go(2024);
});

test('a change of year is spread over frames and ends in the village a fresh visit finds',async()=>{
 const size=s=>s.children.filter(o=>o.name==='Village' && o.geometry).reduce((n,o)=>n+o.geometry.attributes.position.count,0);
 const longest=[];
 for(const [x,z] of [[-2530,-9860],[-6260,-9435],[-442,-7400]]) {
   const scene=new T.Scene(),c=new T.PerspectiveCamera();
   c.position.set(x,40,z);
   await go(2024);
   const update=villages(scene,c); update();
   for(const date of [1949,1962,1984,2012,1949,2024]) {
     await go(date);
     let most=0,frames=0,last=-1;
     for(let i=0;i<180;i++) {
       const t=performance.now(); update(); most=Math.max(most,performance.now()-t);
       const now=size(scene); if(now!==last){last=now;frames=i+1;}
     }
     longest.push([date,+most.toFixed(1),frames]);
     const fresh=new T.Scene(); villages(fresh,c)();
     assert.equal(size(scene),size(fresh),`${date} at ${x}, ${z}`);
   }
 }
 console.log('year, longest update ms, frames',JSON.stringify(longest));
 assert.ok(longest.every(([,,n])=>n<150));
 await go(2024);
});
