import { controls } from './moves-real.mjs';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { centre } from './survey.ts';
const v=await import('./valley.ts');
const y=await import('./years/index.ts');
const {rectangle}=await import('./years/upload.ts');
// CPU reference for the WGSL grid coordinates, including f32 storage
// and the sub-rectangle of the original texture backed up on the card.
function shader(n,layer) {
  const {i,j,w,h,start,step}=rectangle(n,layer),f=Math.fround;
  const at=(u,v)=>y.field[v*y.width+u];
  return (x,z)=>{
    const dx=x-i,dz=z-j;
    if(!y.active || dx<0 || dz<0 || dx>=w || dz>=h)return 0;
    const a=f(f(start[0])+f(dx*f(step[0]))),b=f(f(start[1])+f(dz*f(step[1])));
    if(a<0 || a>=y.width-1 || b<0 || b>=y.depth-1)return 0;
    const k=Math.floor(a),l=Math.floor(b);
    const row=v=>at(k,v)*(1-a+k)+at(k+1,v)*(a-k);
    return f(row(l)*(1-b+l)+row(l+1)*(b-l));
  };
}
const {x:cx,z:cz}=centre('shakhtau');
const grid=async n=>v.unpack(Uint8Array.from(readFileSync(new URL('../public/valley/'+n,import.meta.url))).buffer);
const sh=await grid('shakhtau/hill.bin'), to=await grid('hill.bin'), detail=await grid('detail.bin');
const here=()=>v.installFine('shakhtau',sh,new ArrayBuffer(0));
const h=(x,z)=>v.heightAt(cx+x,cz+z);
here();
const summit=[-159,99], start=h(...summit);
const tick=async t=>{await y.setYear(t);y.advanceYear(3);};
test('Shakhtau anchors, actual loaded texture lattices at both resolutions', async()=>{
  assert.equal(y.yearNow,2024);
  assert.equal(y.active,false);
  assert.ok(readFileSync('public/valley/years.bin').length<2500000);
  for(const n of [2401,1201]){
    y.textureSize(n);
    const fine=shader(n,0), strip=shader(n,1);
    let worst=0, seam=0, last=1e4;
    for(const t of y.years){
      await tick(t);
      const top=h(...summit);
      if(t===1949)assert.ok(Math.abs(top-221)<.25,`missing summit ${top}`);
      assert.ok(top<=last+.01);last=top;
      for(let k=0;k<2000;k++){
        const x=(k*117.157%2500)-1100,z=(k*378.329%1850)-1050;
        const s=3200/(n-1), u=(x+1600)/s, w=(z+1600)/s,i=Math.floor(u),j=Math.floor(w);
        const tex=(a,b)=>{
          const X=(i+a)*s-1600,Z=(j+b)*s-1600;
          return Math.fround(Math.fround(v.surveyHeight(cx+X,cz+Z))+fine(i+a,j+b));
        };
        const row=b=>tex(0,b)*(1-u+i)+tex(1,b)*(u-i);
        const actual=row(0)*(1-w+j)+row(1)*(w-j);
        if(t===2024){
          assert.equal(v.relief(cx+x,cz+z),v.surveyHeight(cx+x,cz+z));
          assert.equal(fine(i,j),0);
        }else{
          worst=Math.max(worst,Math.abs(v.relief(cx+x,cz+z)-actual));
          const sx=12800/(n-1),sz=33600/(n-1);
          const a=(x+cx)/sx+(n-1)/2,b=(z+cz+10400)/sz+(n-1)/2;
          const I=Math.floor(a),J=Math.floor(b);
          const coarse=(u,vv)=>Math.fround(Math.fround(v.surveyHeight((I+u-(n-1)/2)*sx,(J+vv-(n-1)/2)*sz-10400,false))+strip(I+u,J+vv));
          const r=vv=>coarse(0,vv)*(1-a+I)+coarse(1,vv)*(a-I);
          worst=Math.max(worst,Math.abs(v.relief(cx+x,cz+z,false)-(r(0)*(1-b+J)+r(1)*(b-J))));
        }
      }
      for(let a=-1600;a<=1600;a+=8)for(const sign of [-1,1])for(const edge of [1600,1552,1200,928,1120]){
        const b=sign*edge;
        seam=Math.max(seam,Math.abs(h(a,b-.01)-h(a,b+.01)),Math.abs(h(b-.01,a)-h(b+.01,a)));
      }
    }
    assert.equal(h(...summit),start);
    console.log({n,worst,seam});
    assert.ok(worst<.002 && seam<.3);
  }
});
test('three-second sink under the real walker, retarget and swap surveys',async()=>{
  await tick(1949);
  const [x,z]=summit, c=controls(cx+x,cz+z,0), dt=1/60;
  const frame=()=>{y.moveWithYear(c,dt);c.update(dt);c.follow(dt);c.cut=false;};
  frame();
  await y.setYear(2024);
  let error=0;
  for(let i=0;i<180;i++){
    frame();
    error=Math.max(error,Math.abs(c.camera.position.y-h(x,z)-c.eye));
    if(i===89)assert.ok(Math.abs(h(x,z)-(221+start)/2)<.25);
  }
  assert.equal(h(x,z),start);
  assert.ok(error<.001,`${error} m off the ground`);
  await y.setYear(1949);y.advanceYear(1.5);
  const halfway=h(x,z);
  await y.setYear(1975);
  assert.ok(Math.abs(halfway-h(x,z))<.001);
  v.fadeFine(0);const wide=h(x,z);
  v.installFine('toratau',to,detail);v.fadeFine(1);
  assert.equal(h(x,z),wide);
  y.advanceYear(1.5);
  assert.ok(h(x,z)>start+15 && v.heightAt(0,0)>100);
  here();y.advanceYear(1.5);
  assert.equal(y.yearNow,1975);
  await tick(2024);
  console.log('walker error',error);
});
test('a house and a mounted rider remain on the moving surface',async()=>{
  const {Batch,followFoundations}=await import('./village/batch.ts');
  const b=new Batch(false),x=cx-300,z=cz-48;
  b.frame(x,v.heightAt(x,z),z,0);b.box(0,0,0,8,3,4,0xffffff);
  const mesh=b.mesh(), c=controls(x,z,0);
  c.rides.select('horse');
  await y.setYear(1949);
  for(let i=0;i<90;i++){
    y.moveWithYear(c,1/30);c.update(1/30);c.follow(1/30);
    followFoundations?.();
    assert.ok(Math.abs(mesh.geometry.getAttribute('position').getY(0)-v.heightAt(x,z))<.001,'foundation slipped');
    const s=c.rides.state;
    assert.ok(Math.abs(s.y-v.heightAt(s.x,s.z))<.12,'horse slipped');
  }
  mesh.geometry.dispose();
  await tick(2024);
});
test('the streaming slot moves a root and its culling box, then restores both',async()=>{
  const {carryRoots}=await import('./forest-window.ts');
  const x=cx+summit[0],z=cz+summit[1];
  const data=new Float32Array([x,start-.25,z,1,0,1,0,0]);
  const forest={chunks:{size:[1],start:[0],box:new Float32Array(6)},instA:data.slice(0,4),instB:data.slice(4),
    inst:{value:{}},typeValues:[{z:2,w:10}]};
  const device={queue:{writeBuffer(){}}};
  const renderer={backend:{get:()=>({buffer:{}}),device}};
  const carried=new Map();
  await tick(1949);
  carryRoots?.(forest,renderer,carried,0);
  assert.ok(Math.abs(forest.instA[1]+.25-h(...summit))<.01,'root suspended');
  assert.ok(forest.chunks.box[4]>220);
  await tick(2024);
  carryRoots(forest,renderer,carried,0);
  assert.equal(forest.instA[1],data[1]);
});
test('crowns that were out while the year changed come back on the ground of the new year',async()=>{
  const {carryRoots}=await import('./forest-window.ts');
  const data=new Float32Array([cx-300,start-.25,cz-48,1,0,1,0,0]);
  const forest={chunks:{size:[1],start:[0],box:new Float32Array(6)},instA:data.slice(0,4),instB:data.slice(4),
    inst:{value:{}},typeValues:[{z:2,w:10}]};
  const renderer={backend:{get:()=>({buffer:{}}),device:{queue:{writeBuffer(){}}}}},roots=new Map();
  await tick(1949);
  carryRoots(forest,renderer,roots,0);
  assert.ok(forest.instA[1]>data[1]+50,'lifted in 1949');
  forest.chunks.size[0]=0; // the hill's own trees stand: the square is out
  await tick(2024);
  carryRoots(forest,renderer,roots,0);
  forest.chunks.size[0]=1;
  carryRoots(forest,renderer,roots,0);
  assert.equal(forest.instA[1],data[1]);
  assert.equal(roots.size,0);
});
test('the quarry only goes down, inferred eastern spoil only goes up',async()=>{
  let last,first,wrong=0,fill=0;
  for(const year of y.years) {
    await tick(year);
    first??=y.field.slice();
    if(last)for(let k=0;k<last.length;k++){
      const spoil=first[k]<0;
      const delta=y.field[k]-last[k];
      if(spoil && delta>0)fill++;
      if(spoil?delta<0:delta>0)wrong++;
    }
    last=y.field.slice();
  }
  console.log({wrong,fill});
  assert.ok(fill>1000);
  assert.equal(wrong,0);
});
test('the Seleuk keeps its water past the foot in every year',async()=>{
  const river=JSON.parse(readFileSync(new URL('../land/lakes.json',import.meta.url),'utf8'));
  const line=(function find(o){
    if(!o||typeof o!=='object')return;
    if(o.osm===128969127)return o.points;
    for(const k of Object.values(o)){const r=find(k);if(r)return r;}
  })(river);
  const nodes=[];
  for(let k=1;k<line.length;k++){
    const [ax,az]=line[k-1],[bx,bz]=line[k],m=Math.ceil(Math.hypot(bx-ax,bz-az)/8);
    for(let s=0;s<m;s++){
      const x=ax+(bx-ax)*s/m,z=az+(bz-az)*s/m;
      if(Math.abs(x-cx)<1200&&Math.abs(z-cz)<900)nodes.push([x,z]);
    }
  }
  // Today's cover is not loaded here: call all of it water, so only a dated mask can take it away.
  const cover=v.COVER.d;
  v.COVER.d=new Uint8Array(v.COVER.n*v.COVER.n*4).fill(255);
  await tick(2024);
  const wet=nodes.filter(([x,z])=>v.coverAt(x,z,3)>127), dry={};
  for(const year of y.years.slice(0,-1)){
    await tick(year);
    dry[year]=wet.filter(([x,z])=>v.coverAt(x,z,3)<=127).length;
  }
  console.log({wet:wet.length,dry});
  assert.ok(wet.length>100);
  v.COVER.d=cover;
  assert.deepEqual(Object.values(dry).filter(Boolean),[]);
  await tick(2024);
});
test('the pit has a level pond only since 2016, with a higher sill all around it',async()=>{
  for(const year of y.years.slice(0,-1)){
    await tick(year);
    let wet=0, high=-Infinity,low=Infinity,rim=Infinity;
    // A concave shore can turn back across a cardinal ray. Verify a
    // continuous dry ring at six 4 m cells from the nearest wet texel.
    const boundary=new Set(), stride=512;
    const key=(x,z)=>(z+1200)/4*stride+(x+1200)/4;
    const water=(x,z)=>v.coverAt(cx+x,cz+z,3)>127;
    for(let z=-560;z<=480;z+=4)for(let x=-680;x<140;x+=4){
      if(!water(x,z))continue;
      const level=h(x,z);
      wet++;high=Math.max(high,level);low=Math.min(low,level);
      for(const [u,w] of [[1,0],[-1,0],[0,1],[0,-1]]){
        if(!water(x+4*u,z+4*w))boundary.add(key(x,z));
      }
    }
    if(year<2016)assert.equal(wet,0);
    else {
      let front=boundary;
      const seen=new Set(front);
      for(let n=1;n<=6;n++){
        const next=new Set();
        for(const k of front)for(const d of [1,-1,stride,-stride]){
          const a=k+d,x=a%stride*4-1200,z=Math.floor(a/stride)*4-1200;
          if(seen.has(a)||water(x,z))continue;
          next.add(a);seen.add(a);
          if(n===6)rim=Math.min(rim,h(x,z));
        }
        front=next;
      }
      assert.ok(front.size>100);
      console.log({year,wet,low,high,rim});
      assert.ok(wet>(year===2016?400:12000) && high-low<.01 && rim>high);
    }
  }
  await tick(2024);
});
test('the stair strip, collision, deck and visible mesh use the same date',async()=>{
  const {nearStairs}=await import('./stair/way.ts');
  const {deckAt,clearRails,staircase}=await import('./stair/index.ts');
  const {T}=await import('./moves-real.mjs');
  v.installFine('toratau',to,detail);
  const camera=new T.PerspectiveCamera(),scene=new T.Scene(),x=303,z=-35.4;
  camera.position.set(x,v.heightAt(x,z)+1.7,z);
  const show=staircase(scene,camera);
  await tick(2024);show();
  assert.ok(nearStairs(x,z) && Number.isFinite(deckAt(x,z)) && scene.children.length);
  await tick(2022);show();
  assert.ok(!nearStairs(x,z) && !Number.isFinite(deckAt(x,z)) && !scene.children.length);
  assert.equal(clearRails({x,z},1),false);
  await tick(2024);show();
  assert.ok(nearStairs(x,z) && Number.isFinite(deckAt(x,z)) && scene.children.length);
  here();
});
test('packed phone roots upload only their slot and round once even through a retarget',async()=>{
  const {packPlant,readPlant}=await import('./nanite-lib/gpu/plant-record.ts');
  const {carryRoots}=await import('./forest-window.ts');
  const {touch}=await import('./crew.ts');
  if(process.env.MOVES_PHONE)assert.ok(touch);
  here();await tick(2024);y.textureSize(1201);
  const packed=new Uint32Array(16).fill(0xbadcafe);
  packPlant(packed,4,new Float32Array([cx+summit[0],start-.253,cz+summit[1],1.1,.7,-.6,1,75.7]),0);
  packPlant(packed,8,new Float32Array([cx+1700,13,cz+72,1,.33,.82,0,3.7]),0);
  const original=packed.slice(),root=new Float32Array(8);
  readPlant(packed,4,root);
  const forest={packed,instA:new Float32Array(),instB:new Float32Array(),
    chunks:{size:[2],start:[1],box:new Float32Array(6)},inst:{value:{}},typeValues:[{z:2,w:10},{z:2,w:12}]};
  let writes=0;
  const renderer={backend:{get:()=>({buffer:{}}),device:{queue:{writeBuffer(_,offset,buf,src,n){
    writes++;assert.deepEqual([offset,src,n],[16,16,32]);assert.equal(buf,packed.buffer);
  }}}}};
  const roots=new Map(),sample=new Float32Array(8);
  for(const [t,frames] of [[1949,60],[2016,17],[1962,14],[2024,60]]){
    await y.setYear(t);
    for(let i=0;i<frames;i++){
      y.advanceYear(.05);
      carryRoots(forest,renderer,roots,0);
      readPlant(packed,4,sample);
      const dy=y.onGrid(root[0]-cx,root[2]-cz,false,()=>0);
      assert.equal(sample[1],Math.round((root[1]+dy)*256)/256,'packed root height');
      assert.equal(packed[6]>>>18,original[6]>>>18);
      for(let k=0;k<packed.length;k++)if(k!==6)assert.equal(packed[k],original[k]);
    }
    if(t===1949)assert.ok(forest.chunks.box[4]>220);
  }
  assert.ok(writes>120);
  assert.deepEqual(packed,original);
  assert.equal(roots.size,0);
});
test('moving the ground translates both eye points without cancelling a seat change',async()=>{
  here();await tick(2024);
  const c=controls(cx-300,cz-48,0),p=c.camera.position;
  const prev=p.clone();prev.x+=3;
  c.picture.reset(prev,true);
  c.picture.track(p.clone(),1/60,false,true,null);
  const off=c.picture.off.clone(),before=p.y,asked=c.picture.asked.y,last=c.picture.last.y;
  await y.setYear(1949);
  y.moveWithYear(c,.1);
  const dy=p.y-before;
  assert.ok(dy>.1 && off.length()>2);
  assert.ok(c.picture.off.equals(off),'seat braking was reset');
  assert.equal(c.picture.asked.y,asked+dy);
  assert.equal(c.picture.last.y,last+dy);
  await tick(2024);
});

test('a deep link can edit before precompile and releases both backups on return',async()=>{
  const {yearUploads}=await import('./years/upload.ts');
  here();
  const allocated=new Set(),textures=new Map(),saved=[],restored=[];
  const pass={setPipeline(){},setBindGroup(){},setScissorRect(){},draw(){},end(){}};
  const device={
    createShaderModule(){},createRenderPipeline(){return {getBindGroupLayout(){}};},
    createBindGroup(){},queue:{writeBuffer(){},submit(){}},
    createBuffer(){const b={destroy(){allocated.delete(b);}};allocated.add(b);return b;},
    createCommandEncoder(){return {
      copyTextureToBuffer({texture,mipLevel}){saved.push([texture.name,mipLevel]);},
      copyBufferToTexture(src,{texture,mipLevel}){restored.push([texture.name,mipLevel]);},
      beginRenderPass(){return pass;},finish(){}
    };}
  };
  const renderer={backend:{device,get(t){return {texture:textures.get(t)};}},
    initTexture(name){textures.set(name,{name,width:1201,mipLevelCount:11,createView(){}});}};
  globalThis.GPUBufferUsage={};globalThis.GPUColorWrite={};
  const upload=yearUploads(renderer,1201,['fine','strip'],'normals','cover');
  upload();assert.equal(textures.size,0);
  await tick(1949);upload();upload();
  assert.equal(saved.length,24);
  await tick(2024);upload();
  assert.deepEqual(restored,saved);
  assert.equal(allocated.size,0);
});
