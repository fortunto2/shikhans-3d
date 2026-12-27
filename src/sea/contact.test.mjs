// Independent height check. Locate emitted anchors by projecting the
// indexed surface triangles into metre buckets, including both diagonals.
import {readFileSync} from 'node:fs';
import {T,controls} from '../moves-real.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const y=await import('../years/index.ts'),v=await import('../valley.ts');
const {contactGrid}=await import('./grid.ts');
const {garden}=await import('./garden.ts');
const {floorAt}=await import('./bed.ts');
const {optics}=await import('./light.ts');
const {centre,keys,folder}=await import('../survey.ts');

async function install(key){
 const f=async name=>{
   const b=readFileSync(new URL('../../public/'+folder(key)+name,import.meta.url));
   return v.unpack(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));
 };
 v.installFine(key,await f('hill.bin'),key==='toratau'?await f('detail.bin'):new ArrayBuffer(0));
}

function surface(g,p){
 const index=g.index.array,pos=g.attributes.position;
 const vertices=Array.from({length:pos.count},(_,i)=>{
   const x=pos.getX(i),z=pos.getZ(i);
   return [x,Math.fround(floorAt(x,z)),z];
 });
 const bins=new Map();
 for(let i=0;i<index.length;i+=3){
   const a=vertices[index[i]],b=vertices[index[i+1]],c=vertices[index[i+2]];
   const x=Math.max(-50,Math.floor(Math.min(a[0],b[0],c[0])-p.x));
   const z=Math.max(-50,Math.floor(Math.min(a[2],b[2],c[2])-p.z));
   const r=Math.min(50,Math.floor(Math.max(a[0],b[0],c[0])-p.x));
   const s=Math.min(50,Math.floor(Math.max(a[2],b[2],c[2])-p.z));
   for(let j=z;j<=s;j++)for(let h=x;h<=r;h++){
     const k=h*128+j;
     if(!bins.has(k))bins.set(k,[]);
     bins.get(k).push(i);
   }
 }
 return (x,z)=>{
   for(const i of bins.get(Math.floor(x-p.x)*128+Math.floor(z-p.z))??[]){
     const a=vertices[index[i]],b=vertices[index[i+1]],c=vertices[index[i+2]];
     const u=b[0]-a[0],w=b[2]-a[2],r=c[0]-a[0],s=c[2]-a[2];
     const d=u*s-r*w,l=((x-a[0])*s-(z-a[2])*r)/d,h=((z-a[2])*u-(x-a[0])*w)/d;
     if(l>=-1e-6 && h>=-1e-6 && h+l<=1.000001){
       const weights=[1-l-h,l,h];
       for(let j=0;j<3;j++)if(weights[j]>1e-5){
         const k=index[i+j];assert.ok(Math.abs(pos.getY(k)-vertices[k][1])<.001);
       }
       return a[1]*(1-l-h)+b[1]*l+c[1]*h;
     }
   }
   throw Error('Off grid '+[x,z]);
 };
}

test('every root is within two centimetres of the submitted bed on all four crowns',async()=>{
 await y.setYear(y.reef);y.advanceYear(6);
 let bad=0;
 for(const key of [...keys].reverse()){
   await install(key);
   const q=centre(key),x=q.x+(key==='shakhtau'?-300:key==='kushtau'?-78:0),z=q.z+16;
   for(const phone of [false,true]){
     const bed=contactGrid(phone,floorAt),scene=new T.Scene(),update=garden(scene,optics(),phone,bed);
     const p=new T.Vector3(x,floorAt(x,z)+2,z);
     const matrix=new T.Matrix4();
     let missed=0,total=0,worst=0;
     for(const shift of [0,.37]){
       p.x=x+shift;update(p);
       const height=surface(bed.geometry,p);
       for(const m of scene.children)if(m.visible)for(let i=0;i<m.count;i++){
         m.getMatrixAt(i,matrix);
         const [a,h,b]=matrix.elements.slice(12,15);
         const error=Math.abs(h-height(a,b));
         worst=Math.max(worst,error);
         if(error>.02)missed++;
         total++;
       }
     }
     console.log(key,phone?'touch':'desk',missed,'/',total,'worst cm',+(worst*100).toFixed(3));
     bad+=missed;assert.ok(total>100);
   }
 }
 assert.equal(bad,0);
});

test('on dry ground each foot follows its own support through the gait',async()=>{
 const {winter}=await import('./winter.ts');
 await y.setYear(y.ice);y.advanceYear(6);
 for(const phone of [true,false]){
   const g=contactGrid(phone,floorAt),scene=new T.Scene(),update=winter(scene,optics(),phone,g);
   const p=new T.Vector3(-1450,v.heightAt(-1450,620)+2,620),matrix=new T.Matrix4(),pt=new T.Vector3();
   let worst=0,contacts=0,slip=0;
   const planted=new Map(),print=new T.Matrix4(),at=new T.Vector3();
   const tracks=scene.getObjectByName('Tracks'),mist=scene.getObjectByName('Breath');
   assert.equal(tracks.count,8*4*3);
   assert.equal(mist.count,8*(4+5));
   let last,changed=0;
   for(let frame=0;frame<20;frame++){
     p.x+=.13;update(p,-1.1,frame*.22);
     const alpha=mist.geometry.attributes.opacity.array;
     if(last && last.some((a,i)=>Math.abs(a-alpha[i])>.02))changed++;
     last=alpha.slice();
     for(let j=0;j<mist.count;j+=9){
       assert.ok(alpha.slice(j,j+4).some(n=>n>0),'no powder at the feet');
       assert.ok(alpha.slice(j+4,j+9).some(n=>n>0),'no breath');
       for(let i=j;i<j+9;i++){
         pt.fromBufferAttribute(mist.geometry.attributes.plume,i);
         assert.ok(pt.distanceTo(p)<75,'stray plume');
       }
     }
     for(const name of ['Mammoths','Calves','Saiga']){
       const m=scene.getObjectByName(name),{stride}=m.geometry.attributes,small=name==='Saiga';
       for(let i=0;i<m.count;i++){
         m.getMatrixAt(i,matrix);
         for(let k=0;k<4;k++){
           const phase=stride.getZ(i)+(small?[0,2,2,0][k]:k)*Math.PI/2;
           const u=phase/(2*Math.PI)%1;
           const key=name+i+'-'+k;
           if(u>.6){planted.delete(key);continue;}
           const shift=m.geometry.attributes['foot'+k];
           const x=(small?.34:.98)*(k%2?1:-1)-(k%2?0:.09);
           pt.set(x,0,(small?.104:.43)*(k<2?-1:1)).applyMatrix4(matrix);
           pt.x+=shift.getX(i);pt.y+=shift.getY(i);pt.z+=shift.getZ(i);
           worst=Math.max(worst,Math.abs(pt.y-g.at(pt.x,pt.z)));
           if(!small){
             tracks.getMatrixAt((name==='Calves'?7:i)*12+k*3,print);
             at.setFromMatrixPosition(print);at.y-=.008;
             assert.ok(pt.distanceTo(at)<.005,'print missed the planted leg');
           }
           const first=planted.get(key);
           if(first)slip=Math.max(slip,Math.hypot(first.x-pt.x,first.z-pt.z));
           else planted.set(key,pt.clone());
           contacts++;
         }
       }
     }
     for(const name of ['Straw','Distant straw','Wormwood','Litter']){
       const m=scene.getObjectByName(name);assert.ok(m.count>0);
       for(let i=0;i<m.count;i++){
         m.getMatrixAt(i,matrix);pt.setFromMatrixPosition(matrix);
         assert.ok(Math.abs(g.at(pt.x,pt.z)-pt.y)<.02);
       }
     }
   }
   assert.equal(changed,19);
   console.log({phone,contacts,worst,slip});assert.ok(contacts>800 && worst<.02 && slip<.005);
 }
});

test('walking reuses dry ground, plant batches and intermediate poses until support changes',async()=>{
 const {winter}=await import('./winter.ts');
 await y.setYear(y.ice);y.advanceYear(6);
 for(const phone of [false,true]){
   const g=contactGrid(phone,floorAt),s=new T.Scene(),update=winter(s,optics(),phone,g);
   const eye=new T.Vector3(-1450,floorAt(-1450,620)+1.7,620);
   const grass=s.getObjectByName('Straw'),herd=s.getObjectByName('Mammoths');
   const pose=herd.geometry.attributes.stride.data;
   update(eye,0,0,true);
   const start=[g.version,grass.instanceMatrix.version,pose.version];
   for(let i=1;i<=120;i++){
     eye.x+=.025;update(eye,0,i/60);
   }
   const changes=[g.version,grass.instanceMatrix.version,pose.version].map((n,i)=>n-start[i]);
   assert.ok(changes[0]>=1 && changes[0]<=5);
   assert.equal(changes[1],changes[0]);
   assert.ok(changes[2]>=60 && changes[2]<=70);
   const before=pose.version;
   eye.z+=5;update(eye,0,2.001);
   assert.equal(pose.version,before+1);
 }
});

test('a short swim preserves colony identities and a round trip restores the same plots',async()=>{
 await y.setYear(y.reef);y.advanceYear(6);
 for(const phone of [false,true]){
   const scene=new T.Scene(),update=garden(scene,optics(),phone);
   const m=new T.Matrix4(),q=new T.Quaternion(),v=new T.Vector3(),s=new T.Vector3();
   const advance=x=>{
     const z=14+x*.4;
     update(new T.Vector3(x,floorAt(x,z)+2,z));
     const plots=new Map();
     for(const batch of scene.children)if(batch.visible){
       assert.ok(batch.count<batch.instanceMatrix.count,batch.name);
       for(let j=0;j<batch.count;j++){
         batch.getMatrixAt(j,m);m.decompose(v,q,s);
         plots.set(v.x+','+v.z,{name:batch.name,rotation:q.clone(),scale:s.x});
       }
     }
     return plots;
   };
   const first=advance(0);
   let prev=first,seen=0;
   for(let step=1;step<=16;step++){
     const now=advance(step*.125);
     for(const [id,a] of prev){
       const b=now.get(id);
       if(!b){assert.ok(a.scale<.24);continue;}
       assert.equal(b.name,a.name);
       assert.ok(a.rotation.angleTo(b.rotation)<.002);
       seen++;
     }
     for(const [id,b] of now)if(!prev.has(id))assert.ok(b.scale<.24);
     prev=now;
   }
   assert.ok(seen>1000);
   advance(140);
   const back=advance(0);
   assert.deepEqual([...back],[...first]);
 }
});

test('the distant reef keeps smaller neighbours and touch keeps the same sites',async()=>{
 await y.setYear(y.reef);y.advanceYear(6);
 const m=new T.Matrix4(),p=new T.Vector3(),q=new T.Quaternion(),s=new T.Vector3();
 const eye=new T.Vector3(0,floorAt(0,14)+2,14);
 const sites=new Map();
 for(const phone of [false,true]){
   const scene=new T.Scene();
   garden(scene,optics(),phone)(eye);
   const group=[];
   for(const batch of scene.children)if(batch.visible){
     assert.ok(batch.count<batch.instanceMatrix.count,batch.name);
     for(let i=0;i<batch.count;i++){
       batch.getMatrixAt(i,m);m.decompose(p,q,s);
       const d=Math.hypot(p.x-eye.x,p.z-eye.z);
       const key=p.x+','+p.z;
       if(!phone)sites.set(key,batch.name);
       else if(s.x>.24)assert.equal(sites.get(key),batch.name);
       if(d>10&&d<30&&s.x>.24)group.push({x:p.x,z:p.z,d,r:s.x});
     }
   }
   // A satellite can reach 1.77 * .74 scale. Larger instances
   // must be clump centres. Leave one metre clear at both boundaries.
   const parents=group.filter(a=>a.r>1.31&&a.d>11&&a.d<29);
   const surrounded=parents.filter(a=>group.some(b=>
     b.r<.8*a.r && (b.x-a.x)**2+(b.z-a.z)**2<.9**2));
   assert.ok(parents.length>25);
   assert.ok(surrounded.length>.9*parents.length);
 }
});

test('fixed grid sites reuse heights only while relief is unchanged',async()=>{
 await y.setYear(y.reef);y.advanceYear(6);
 for(const phone of [false,true]){
   let calls=0,base=4;
   const g=contactGrid(phone,(x,z)=>{calls++;return x+z+base;});
   const eye=new T.Vector3(-3,300,-20803);
   g.reset(eye);
   const x=eye.x+1,z=eye.z+1;
   const initial=g.at(x,z);
   assert.equal(calls,3);
   eye.x+=.125;g.reset(eye);
   assert.equal(g.at(x,z),initial);
   assert.equal(calls,3);
   base=6;v.fadeFine(.8);g.reset(eye);
   assert.equal(g.at(x,z),initial+2);
   assert.equal(calls,6);
   v.fadeFine(1);
   const {position:p}=g.geometry.attributes;
   const side=Math.sqrt(p.count);
   for(let i=1;i<side;i++){
     assert.ok(p.getX(i)>p.getX(i-1));
     assert.ok(p.getZ(i*side)>p.getZ((i-1)*side));
   }
 }
});

test('the first winter look puts the family and calf above the ridge, even in portrait',async()=>{
 const {HILLS}=await import('../hill.ts'),{pastFrame}=await import('./frame.ts');
 const {touch}=await import('../crew.ts');
 for(const key of [...keys].reverse()){
   await y.setYear(2024);y.advanceYear(6);
   await install(key);
   const s=HILLS[key].spawn,q=centre(key);
   const c=controls(q.x+s.x,q.z+s.z,s.yaw*Math.PI/180);
   const eye=c.camera,p=eye.position;
   eye.aspect=.45;eye.updateProjectionMatrix();
   const terrain=contactGrid(touch,floorAt),m=new T.Matrix4(),a=new T.Vector3();
   let check=false,seen=0,zoom=0;
   const render=pastFrame(c,(scene,camera)=>{
     zoom=camera.zoom;
     if(!check)return;
     terrain.reset(p);
     for(const name of ['Straw','Wormwood','Litter','Distant straw']){
       const plants=scene.getObjectByName(name);
       assert.ok(plants.count>0 && plants.count<plants.instanceMatrix.count,key+' '+name);
     }
     for(const name of ['Mammoths','Calves']){
       const batch=scene.getObjectByName(name);
       for(let i=0;i<batch.count;i++){
         batch.getMatrixAt(i,m);a.setFromMatrixPosition(m);
         const d=Math.hypot(a.x-p.x,a.z-p.z);
         assert.ok(d>=35 && d<=70,key);
         a.y+=name==='Mammoths'?1.8:1;
         // One metre intervals all the way to the belly.
         for(let j=1;j<d;j++){
           const t=j/d;
           assert.ok(terrain.at(p.x+t*(a.x-p.x),p.z+t*(a.z-p.z))<p.y+t*(a.y-p.y),key);
         }
         a.project(camera);
         if(Math.abs(a.x)<.97 && Math.abs(a.y)<.7 && a.z>0 && a.z<1)seen++;
         else assert.notEqual(name,"Calves",key);
       }
     }
   });
   await y.setYear(y.ice);
   for(let i=0;i<30;i++){
     check=i===29;
     y.moveWithYear(c,.1);render(.1,i*.1);
   }
   assert.equal(seen,8,key);assert.equal(zoom,1);
   assert.equal(eye.zoom,1);
   check=false;
   c.pitch=.13;c.yaw=1.1;
   for(let i=0;i<10;i++)render(.1,3+i*.1);
   assert.equal(zoom,1);assert.equal(c.pitch,.13);assert.equal(c.yaw,1.1);
 }
 await y.setYear(2024);y.advanceYear(6);
});

test('a jump frames the crossing once, manual views and binoculars stay in control',async()=>{
 const {pastFrame}=await import('./frame.ts'),{haste}=await import('../jump.ts');
 await y.setYear(y.ice);y.advanceYear(6);
 const c=controls(-1450,620,1.2);
 let zoom=0;
 const render=pastFrame(c,(_,cam)=>{zoom=cam.zoom;});
 c.walkEnabled=false;
 render(.016,0);assert.equal(c.yaw,1.2);assert.equal(zoom,1);
 c.walkEnabled=true;
 try{haste.on=true;render(.016,1);}finally{haste.on=false;}
 render(.016,2);
 assert.ok(zoom>2 && c.yaw<0);
 c.zoomTarget=5;c.yaw=1.21;
 render(.2,2.2);
 assert.equal(c.zoom,5);assert.equal(zoom,1);assert.equal(c.yaw,1.21);
 await y.setYear(2024);y.advanceYear(6);
 assert.equal(render(.016,3),false);
 assert.equal(c.camera.zoom,1);
});

test('both fragments of a limestone plate intersect the drawn slope',async()=>{
 const {winter}=await import('./winter.ts');
 await y.setYear(y.ice);y.advanceYear(6);
 await install('toratau');
 for(const phone of [false,true]){
   const scene=new T.Scene(),g=contactGrid(phone,floorAt),advance=winter(scene,optics(),phone,g);
   const rocks=scene.getObjectByName('Scree'),pts=rocks.geometry.attributes.position;
   const m=new T.Matrix4(),vtx=new T.Vector3();
   for(const [x,z] of [[117,-.5],[-132.55,45.05]]){
     advance(new T.Vector3(x,floorAt(x,z)+1.7,z),0,0);
     assert.ok(rocks.count>100 && rocks.count<rocks.instanceMatrix.count);
     for(let i=0;i<rocks.count;i++){
       rocks.getMatrixAt(i,m);
       // Each side has three triangles. Sample the feet and the peak
       // of each fragment independently on these two steep pitches.
       for(const [first,end] of [[0,63],[63,108]]){
         let lo=Infinity,hi=-Infinity;
         for(let j=first;j<end;j+=9)for(const k of [j,j+1,j+8]){
           vtx.fromBufferAttribute(pts,k).applyMatrix4(m);
           const h=vtx.y-g.at(vtx.x,vtx.z);
           lo=Math.min(lo,h);hi=Math.max(hi,h);
         }
         assert.ok(lo<.02 && hi>-.02,[x,z,phone,i,first,lo,hi].join(" "));
       }
     }
   }
 }
 await y.setYear(2024);y.advanceYear(6);
});
