import {writeFileSync} from 'node:fs';
import {T,controls} from '../moves-real.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const y=await import('../years/index.ts');
const ice=-20000,reef=-293000000;
async function go(year,dt=6){await y.setYear(year); y.advanceYear(dt);}
test('the ancient stops share the 1949 survey and reverse a six-second tide',async()=>{
 await go(1949);
 const field=y.field.slice();
 await go(ice);assert.deepEqual(y.field,field);
 await go(reef,3);assert.equal(y.tide,.5);assert.ok(y.moving());
 await go(ice,0);assert.equal(y.tide,.5);
 y.advanceYear(6);assert.equal(y.tide,0);
 await go(reef);assert.equal(y.tide,1);assert.deepEqual(y.field,field);
 await go(2024);assert.equal(y.tide,0);assert.ok(!y.active);
});

test('the swimmer leaves the horse, eases into motion, respects the bed and can board',async()=>{
 const {pilot,board}=await import('./pilot.ts');
 const {floorAt,level}=await import('./bed.ts');
 const c=controls(0,0,0);
 c.rides.select('horse');
 await go(reef);
 pilot(c,1/60);
 assert.ok(!c.rides.state && !c.walking);
 const p=c.camera.position;
 c.keys.add('ControlLeft');
 for(let i=0;i<120;i++){
   pilot(c,1/60);
   if(!i)assert.ok(c.velocity.length()<1);
   assert.ok(p.y>=floorAt(p.x,p.z)+.55);
 }
 board.on=true;pilot(c,.016);
 assert.ok(p.y>level());
 await go(2024);
 board.on=false;
});
// Use the backend's layout builder. Large instance matrices may appear as
// four shader attributes on one buffer, small ones as a uniform instead.
function limits(r,mesh,b){
 const attrs=b.getAttributesArray().map(a=>a.node?.attribute??mesh.geometry.getAttribute(a.name));
 const layouts=r.backend.attributeUtils.createShaderVertexBuffers({getAttributes:()=>attrs});
 const outputs=b.vertexShader.match(/struct VaryingsStruct\s*\{([^}]*)\}/);
 assert.ok(outputs,mesh.name);
 const stages=[b.vertexShader,b.fragmentShader];
 const maximum=re=>Math.max(...stages.map(s=>s.match(re)?.length??0));
 return {
   buffers:layouts.length,
   attributes:layouts.reduce((n,v)=>n+v.attributes.length,0),
   varyings:outputs[1].match(/@location\s*\(/g)?.length??0,
   storage:maximum(/var\s*<\s*storage\b/g),
   samplers:maximum(/:\s*sampler(?:_comparison)?\b/g)
 };
}
for(const phone of [false,true])test('ancient scene uses only its own draws and fits WebGPU limits on '+(phone?'touch':'desktop'),async()=>{
 const {pastFrame}=await import('./frame.ts'),{haste}=await import('../jump.ts');
 const c=controls(0,0,0);
 const current=new T.Scene(),modern=['trees','grass','flowers','roads','houses','stones','river','insects','birds','traces'];
 for(const name of modern){const m=new T.Mesh();m.name=name;current.add(m);}
 const r=new T.WebGPURenderer({canvas:{width:1,height:1,addEventListener(){},style:{}}});
 r.hasFeature=()=>false;r.backend.device={limits:{maxUniformBufferBindingSize:65536}};
 const rendered=[],built=new Set(),over=[],names=new Map();
 const caps={buffers:8,attributes:16,varyings:16,storage:8,samplers:16};
 const draw=(scene,camera)=>{
   scene.traverseVisible(o=>{if(o.isMesh && o.count)rendered.push(o.name);});
   // Include empty or hidden batches and all LODs even on shared materials.
   scene.traverse(o=>{
     if(!o.isMesh || built.has(o))return;
     for(const a of Object.values(o.geometry.attributes))assert.equal(a.itemSize*a.array.BYTES_PER_ELEMENT%4,0,o.name);
     const b=r.backend.createNodeBuilder(o,r);b.camera=camera;b.scene=scene;b.build();
     if(process.env.SEA_WGSL && phone===!!process.env.MOVES_PHONE){
       const n=names.get(o.name)??0;
       names.set(o.name,n+1);
       for(const shader of ['vertexShader','fragmentShader'])
         writeFileSync('_look/wgsl/'+o.name+(n?'-'+n:'')+'-'+shader+'.wgsl',b[shader]);
     }
     const src=b.vertexShader+b.fragmentShader;
     assert.ok(src.length>1000 && !src.includes('undefined'));
     const used=limits(r,o,b);
     for(const [key,n] of Object.entries(used)){
       if(n>caps[key])over.push(o.name+' '+key+' '+n+' > '+caps[key]);
     }
     if(['Mammoths','Calves','Saiga'].includes(o.name) && used.buffers>7)over.push(o.name+' needs headroom');
     if(process.env.SEA_WGSL)console.log('WGSL',phone?'touch':'desk',o.name,JSON.stringify(used));
     built.add(o);
   });
 };
 const {softEdges}=await import('./edge.ts');
 const mat=new T.NodeMaterial();
 mat.fragmentNode=softEdges(new T.RenderTarget(1200,800));
 const composite=new T.QuadMesh(mat),post=new T.Scene();
 composite.name='Spatial resolve';
 post.add(composite);draw(post,composite.camera);
 const render=pastFrame(c,draw,undefined,phone,async(_,move)=>{move();haste.on=true;});
 for(const t of [ice,reef,ice,reef]){
   await go(t);
   if(t===ice){
     c.camera.position.set(-2650,16,0);
     if(!render(.016,3))draw(current,c.camera);
   }
   for(const h of [297,330]){
     const {board}=await import('./pilot.ts');
     board.on=h===330 && t===reef;
     c.camera.position.set(0,h,0);
     if(!render(.016,3))draw(current,c.camera);
   }
 }
 for(const name of modern)assert.equal(rendered.filter(n=>n===name).length,0);
 for(const name of ['Shelf','Surface','Marine snow','Board','School','Whorl','Nautiloid','Ammonoids','Straw','Wormwood','Litter','Distant straw','Larch','Birch','Scree','Spindrift','Mammoths','Saiga','Breath','Tracks'])assert.ok(rendered.includes(name),name);
 assert.deepEqual(over,[]);
 haste.on=false;
 await go(2024);
 // The last old picture stays until the cover over the way home is up.
 assert.equal(render(.016,4),true);assert.equal(haste.on,true);
 assert.equal(render(.016,4),false);
 haste.on=false;
});

test('one comes back to where one stood when the water came, on foot',async()=>{
 const {pastFrame}=await import('./frame.ts'),{haste}=await import('../jump.ts');
 const moves=[],cover=async(_,move)=>{moves.push(move);haste.on=true;move();haste.on=false;};
 const visit=(x,z)=>{const c=controls(x,z,1.2);c.walkEnabled=c.walking=true;return [c,pastFrame(c,()=>{},undefined,false,cover)];};
 // reef -> the ice, one notch, and on to today
 for(const next of [ice,2024]){
   await go(2024);
   const [c,render]=visit(-1450,620),p=c.camera.position,y0=p.y;
   await go(reef);
   for(let i=0;i<4;i++)render(.1,i);
   assert.ok(Math.hypot(p.x+1450,p.z-620)>1000 && !c.walking);
   await go(next);
   for(let i=0;i<4;i++)render(.1,9+i);
   assert.ok(Math.hypot(p.x+1450,p.z-620)<.1,'back at '+p.x+','+p.z);
   assert.ok(c.walking && Math.abs(p.y-y0)<3,String(next));
   assert.equal(moves.length,next===ice?1:2);
   // (a second call of the move does not pull back one who walked on)
   p.x+=20;moves.at(-1)();assert.ok(Math.abs(p.x+1430)<.1);
 }
 // from the ice, from the same place, no cover is needed; from half a kilometre off, it is
 for(const far of [0,500]){
   await go(2024);
   const [c,render]=visit(-1450,620),n=moves.length;
   await go(ice);render(.1,0);
   c.camera.position.x+=far;
   await go(2024);
   assert.equal(render(.1,1),far>0);
   assert.equal(moves.length-n,far?1:0);
   assert.ok(Math.abs(c.camera.position.x+1450-far)<.1);
 }
});

test('a hill chosen from the menu under water is where one stands after it, a view from the air stays in the air',async()=>{
 const {pastFrame}=await import('./frame.ts'),{haste}=await import('../jump.ts'),{heightAt}=await import('../valley.ts');
 const cover=async(_,move)=>{haste.on=true;move();haste.on=false;};
 for(const [up,walking] of [[1.7,true],[25,false]]) for(const next of [2024,ice]){
   await go(2024);
   const c=controls(-1450,620,1.2),p=c.camera.position,render=pastFrame(c,()=>{},undefined,false,cover);c.walkEnabled=c.walking=true;
   await go(reef);for(let i=0;i<4;i++)render(.1,i);
   haste.on=true;p.set(900,heightAt(900,400)+up,400);c.walking=walking;render(.1,5);haste.on=false;for(let i=0;i<4;i++)render(.1,6+i);
   await go(next);for(let i=0;i<4;i++)render(.1,12+i);
   assert.ok(Math.hypot(p.x-900,p.z-400)<.1,'at '+p.x+','+p.z);
   assert.equal(c.walking,walking);
   assert.ok(Math.abs(p.y-heightAt(p.x,p.z)-up)<.6,`${up} m became ${p.y-heightAt(p.x,p.z)}`);
 }
});

test('west shelf, east trough, eight colonies with three decreasing resolutions',async()=>{
 const {floorAt}=await import('./bed.ts');
 await go(reef);
 assert.ok(floorAt(-3200,0)>floorAt(3200,0)+180,'missing trough');
 const {colony,names}=await import('./colony.ts');
 assert.equal(names.length,8);
 for(let k=0;k<names.length;k++){
   let last=Infinity;
   for(const lod of [0,1,2]){
     const g=colony(k,lod);
     assert.ok(g.index.count<last && g.index.count>0,names[k]);
     for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite));
     last=g.index.count;
   }
 }
 await go(2024);
});
test('patches follow slopes, touch saves triangles, mud has no gardens',async()=>{
 const {garden}=await import('./garden.ts'),{optics}=await import('./light.ts');
 const {floorAt}=await import('./bed.ts');
 await go(reef);
 let prev=Infinity;
 for(const phone of [false,true]){
   const {contactGrid}=await import('./grid.ts');
   const support=contactGrid(phone,floorAt);
   const scene=new T.Scene(),update=garden(scene,optics(),phone,support);
   const p=new T.Vector3(0,floorAt(0,14)+2,14);
   const draws=()=>scene.children.filter(m=>m.visible && m.count);
   update(p);
   const list=draws(),total=list.reduce((n,m)=>n+m.count,0);
   const tris=list.reduce((n,m)=>n+m.count*m.geometry.index.count/3,0);
   const bytes=scene.children.reduce((n,m)=>n+m.instanceMatrix.array.byteLength+m.geometry.index.array.byteLength+Object.values(m.geometry.attributes).reduce((v,a)=>v+a.array.byteLength,0),0);
   console.log({phone,total,tris,bytes,draws:list.length});
   assert.ok(total>90 && tris<prev && tris<(phone?140000:440000));
   assert.equal(new Set(list.map(m=>m.material)).size,1);
   prev=tris;
   const m=new T.Matrix4();
   for(const batch of list)for(let j=0;j<batch.count;j++){
     batch.getMatrixAt(j,m);
     const [x,h,z]=m.elements.slice(12,15);
     assert.ok(Math.abs(h-support.at(x,z))<.02);
   }
   p.set(4300,floorAt(4300,0)+2,0);update(p);assert.equal(draws().length,0);
 }
 await go(2024);
});

test('the shoal opens around a swimmer and reforms, the whorl passes once per 88 seconds',async()=>{
 const {shoal}=await import('./shoal.ts'),{optics}=await import('./light.ts');
 await go(reef);
 const s=new T.Scene(),at=new T.Vector3(0,299,0),advance=shoal(s,optics(),false);
 advance(at,0,8);
 const fish=s.getObjectByName('School'),whorl=s.getObjectByName('Whorl');
 assert.ok(fish.visible && fish.count>=200 && whorl.visible);
 const m=new T.Matrix4(),pos=()=>{fish.getMatrixAt(18,m);return new T.Vector3().setFromMatrixPosition(m);};
 const first=pos();
 // Camera north is -Z. The same convention must hold after a turn.
 for(const yaw of [0,1.4,-2.7]){
   const sea=new T.Scene(),arrive=shoal(sea,optics(),true);
   // A nearby jump may face back across the same patch of reef.
   arrive(at,yaw+Math.PI,7);
   arrive(at,yaw,8,true);
   const forward=new T.Vector3(-Math.sin(yaw),0,-Math.cos(yaw));
   for(const name of ['School','Whorl']){
     const batch=sea.getObjectByName(name);
     for(let i=0;i<batch.count;i++){
       batch.getMatrixAt(i,m);
       assert.ok(new T.Vector3().setFromMatrixPosition(m).sub(at).dot(forward)>5,name);
     }
   }
 }
 advance(first,0,8);assert.ok(pos().distanceTo(first)>1);
 advance(at,0,8);assert.ok(pos().distanceTo(first)<.001);
 advance(at,0,44);assert.ok(!whorl.visible);
 advance(at,0,96);assert.ok(whorl.visible);
 advance(new T.Vector3(0,310,0),0,96);assert.ok(!fish.visible && !whorl.visible);
 await go(2024);
});

test('cold land has a calf, distant saiga, valley trees only and no plants on the summit',async()=>{
 const {winter}=await import('./winter.ts'),{optics}=await import('./light.ts');
 const {heightAt}=await import('../valley.ts'),{bank}=await import('../moves-real.mjs');
 await go(ice);
 const s=new T.Scene(),advance=winter(s,optics(),false);
 const eye=new T.Vector3(0,heightAt(0,0)+2,0);
 advance(eye,0,3);
 const lookup=n=>s.getObjectByName(n);
 const m=new T.Matrix4(),p=new T.Vector3();
 const points=(n,check)=>{
   const batch=lookup(n);
   for(let j=0;j<batch.count;j++){
     batch.getMatrixAt(j,m);p.setFromMatrixPosition(m);check(p);
   }
 };
 assert.equal(lookup('Calves').count,1);
 assert.equal(lookup('Mammoths').count,7);
 for(const name of ['Mammoths','Calves','Saiga'])points(name,p=>{
   const d=Math.hypot(p.x,p.z);
   assert.ok(d>=(name==='Saiga'?600:300) && d<=900);
 });
 for(const name of ['Larch','Birch','Straw','Distant straw','Wormwood','Litter'])assert.equal(lookup(name).count,0,name);
 let x=-5400;
 while(x<0 && Math.abs(bank(x,0)?.d??100)>6)x+=5;
 assert.ok(x<0);
 eye.set(x,heightAt(x,0)+1.8,0);
 advance(eye,0,4);
 for(const name of ['Larch','Birch']){
   assert.ok(lookup(name).count>0,name);
   points(name,p=>{const b=bank(p.x,p.z);assert.ok(b && b.d>0 && b.d<75);});
 }
 assert.ok(lookup('Straw').count>0);
 await go(reef);advance(eye,0,5);
 for(const name of ['Mammoths','Calves','Saiga','Breath','Tracks','Contact','Larch','Birch','Straw','Wormwood','Litter','Distant straw','Spindrift'])assert.equal(lookup(name).visible,false,name);
 await go(2024);
});

test('both ancient links and input keep the survey indices and reset to today',async()=>{
 const elements=[];
 const make=tag=>{
   const el={tag,style:{},append(){},replaceChildren(){},blur(){},setAttribute(k,v){this[k]=v;},addEventListener(k,f){this[k]=f;}};
   elements.push(el);return el;
 };
 Object.assign(document,{documentElement:{},querySelectorAll:()=>[],createElement:make});
 globalThis.history={replaceState(_,__,url){location.href=String(url);}};
 const {createYears}=await import('../clock.ts');
 for(const date of [reef,ice]){
   elements.length=0;
   Object.assign(location,{search:'?year='+date,href:'https://example.org/?year='+date});
   const key=createYears(make('div'),make('div'),{open(){},year(){},see(){}}),bar=elements.find(el=>el.tag==='input');
   assert.equal(y.yearNow,date);assert.equal(bar.value,date===reef?'-2':'-1');
   bar.value='-1';bar.input();assert.equal(y.yearNow,ice);
   key('BracketLeft');assert.equal(y.yearNow,reef);
   assert.match(location.href,/year=-293000000/);
   key('BracketRight');key('BracketRight');assert.equal(y.yearNow,1949);
   elements.find(el=>el.tag==='button').click();
   assert.equal(y.yearNow,2024);
 }
 y.advanceYear(6);
});

test('prepare one ancient layer per frame, before flooding, and hide late completions',async()=>{
 const {pastFrame}=await import('./frame.ts'),c=controls(0,0,0);
 const requests=[],finish=[];
 let scene;
 const render=pastFrame(c,s=>scene=s,root=>{
   assert.ok(root.children.every(m=>m.visible));
   requests.push(root.children.map(m=>m.name));
   return new Promise(resolve=>finish.push(resolve));
 },undefined,async()=>{});
 await go(2024);
 assert.equal(render(.016,0),false);
 assert.equal(requests.length,0);
 await go(ice);
 render(.016,1);
 assert.equal(requests.length,1);assert.ok(requests[0].includes('Mammoths'));
 assert.ok(!scene.getObjectByName('Mammoths'));
 await go(reef,.1);
 render(.016,2);
 assert.equal(requests.length,2);assert.ok(requests[1].includes('Tubiphytes'));
 render(.016,3);
 assert.equal(requests.length,3);assert.ok(requests[2].includes('School'));
 finish[0]();finish[1]();finish[2]();
 await new Promise(resolve=>setImmediate(resolve));
 y.advanceYear(6);
 c.camera.position.set(0,295,0);
 render(.016,4);
 assert.ok(!scene.getObjectByName('Mammoths').visible);
 assert.ok(scene.getObjectByName('School').visible);
 await go(ice);
 render(.016,5);
 assert.ok(scene.getObjectByName('Mammoths').visible);
 assert.ok(!scene.getObjectByName('School').visible);
 assert.equal(requests.length,3);
 await go(2024);
});

test('a full plant or reef batch keeps the closest roots from both sides',async()=>{
 const {slot}=await import('./batches.ts');
 const eye=new T.Vector3(8,0,5);
 for(const sign of [1,-1]){
   const a=new Float32Array(4*16);
   let count=0;
   for(const distance of [-4,-3,-2,-1,1,2,3,4]){
     const z=5+sign*distance,i=slot(a,count,eye,8,z);
     if(i<0)continue;
     if(i===count)count++;
     a[16*i+12]=8;a[16*i+14]=z;
   }
   assert.deepEqual([a[14],a[30],a[46],a[62]].sort(),[3,4,6,7]);
 }
});
