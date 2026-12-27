import * as T from 'three/webgpu';
import {createPeople} from '../people/index.ts';
import init,{Swarm} from '../generated/toratau.js';
import type {Play} from '../play.ts';
import {places} from '../story.ts';
import {bake,cardWidth,cardHeight,cardBase,gear,paint} from './baked.ts';
import {fieldView} from './view.ts';

const {PI,atan2,round,abs,min,max}=Math;
const stride=8;
const detailed=4;

// A persistent view of the Rust-owned frame. Pointers are read once, never
// returned across the bridge per person. Rebind on unrelated WASM growth.
export class Host {
  sim:Swarm;
  positions:Float32Array;
  counters:Uint32Array;
  memory:WebAssembly.Memory;
  private xy:number;private counts:number;
  n:number;
  constructor(memory:WebAssembly.Memory,n:number,seed:number){
    if(!Number.isInteger(n)||n<0||n>4096||n%2)throw Error('Invalid host size');
    this.n=n;this.memory=memory;
    this.sim=new Swarm(n,seed);
    this.xy=this.sim.positions();this.counts=this.sim.counters();
    this.positions=new Float32Array(memory.buffer,this.xy,stride*n);
    this.counters=new Uint32Array(memory.buffer,this.counts,8);
  }
  step(dt:number,red=1,blue=1){
    this.sim.advance(dt,red,blue);
    if(this.positions.buffer!==this.memory.buffer){
      this.positions=new Float32Array(this.memory.buffer,this.xy,stride*this.n);
      this.counters=new Uint32Array(this.memory.buffer,this.counts,8);
    }
  }
  dispose(){this.sim.free()}
}

function cards(map:T.DataTexture,capacity:number){
  const g=new T.BufferGeometry(),p=new T.BufferAttribute(new Float32Array(capacity*12),3);
  const uv=new T.BufferAttribute(new Float32Array(capacity*8),2);
  const index=new Uint16Array(6*capacity);
  for(let i=0;i<capacity;i++){
    const j=i*4;
    index.set([j,j+1,j+2,j,j+2,j+3],i*6);
  }
  g.setIndex(new T.BufferAttribute(index,1));g.setAttribute('position',p);g.setAttribute('uv',uv);
  const layer=new T.Mesh(g,new T.MeshBasicMaterial({map,alphaTest:.38,side:T.DoubleSide}));
  layer.frustumCulled=false;layer.castShadow=layer.receiveShadow=false;
  const right=new T.Vector3(),up=new T.Vector3();
  let count=0;
  function reset(camera:T.Camera){
    count=0;
    right.setFromMatrixColumn(camera.matrixWorld,0).multiplyScalar(cardWidth*.5);
    up.setFromMatrixColumn(camera.matrixWorld,1).multiplyScalar(cardHeight*.5);
  }
  function put(x:number,y:number,z:number,angle:number,tile:number){
    const j=count++*4;
    y+=cardBase;
    p.setXYZ(j,x-right.x-up.x,y-right.y-up.y,z-right.z-up.z);
    p.setXYZ(j+1,x+right.x-up.x,y+right.y-up.y,z+right.z-up.z);
    p.setXYZ(j+2,x+right.x+up.x,y+right.y+up.y,z+right.z+up.z);
    p.setXYZ(j+3,x-right.x+up.x,y-right.y+up.y,z-right.z+up.z);
    const u=angle/8,v=tile/32;
    uv.setXY(j,u,v);uv.setXY(j+1,u+1/8,v);uv.setXY(j+2,u+1/8,v+1/32);uv.setXY(j+3,u,v+1/32);
  }
  function commit(){
    layer.visible=count>0;g.setDrawRange(0,count*6);
    if(count){p.needsUpdate=true;uv.needsUpdate=true}
    return count;
  }
  return {layer,reset,put,commit};
}

export async function column(play:Play,capacity=1000){
  if(capacity<2||capacity>4096||capacity%2)throw Error('Invalid capacity');
  const w=play.w,{camera,h}=w,stage=new T.Group();
  const [wasm,close,{poses,map}]=await Promise.all([init(),createPeople(stage,h,true),bake()]);
  const models=Array.from({length:detailed},(_,i)=>close.add('man',0,0,0,1,1,i%2?0x8fc5df:0xe89366));
  const guard=new T.InstancedMesh(new T.CylinderGeometry(.37,.36,.054,16).rotateX(PI/2),new T.MeshStandardMaterial(),detailed);
  const staff=new T.InstancedMesh(new T.CylinderGeometry(.016,.026,2.03,5).translate(0,.37,0),new T.MeshStandardMaterial({color:0x794f30}),detailed);
  const boss=new T.InstancedMesh(new T.ConeGeometry(.127,.083,10).rotateX(PI/2).translate(0,0,.048),new T.MeshStandardMaterial({color:0xc38744}),detailed);
  const accessories=[guard,staff,boss];
  const shieldMat=new T.Matrix4(),staffMat=new T.Matrix4(),colour=new T.Color();
  const fabric=new T.MeshStandardMaterial({vertexColors:true,roughness:.93,side:T.DoubleSide});
  const middle=poses.map(g=>new T.InstancedMesh(g,fabric,capacity/2));
  for(const mesh of [...middle,...accessories]){
    mesh.frustumCulled=false;mesh.castShadow=mesh.receiveShadow=false;stage.add(mesh);
  }
  const far=cards(map,capacity);stage.add(far.layer);
  w.stage.add(stage);
  let host:Host|undefined,time=0,deep=0,center=0;
  const range2=new Float32Array(capacity);
  const ys=new Float32Array(capacity),slots=new Int32Array(detailed).fill(-1);
  const nearById=new Int16Array(capacity).fill(-1);
  const metrics={n:0,skeleton:0,baked:0,cards:0,triangles:0,draws:0,shadow:0,atlasBytes:map.image.data!.byteLength};
  function set(n:number,seed:number,range:number){
    if(n>capacity)throw Error('Capacity exceeded');
    host?.dispose();host=new Host(wasm.memory,n,seed);
    time=0;deep=max(3,Math.ceil(Math.sqrt(n*.84)));center=6+1.39*(deep-1)*.5;
    slots.fill(-1);nearById.fill(-1);
    fieldView(w,deep,center,range);
    return {n,range,near:detailed};
  }
  function draw(dt:number){
    if(!host)return;
    const {n,positions:data}=host;
    const cx=camera.position.x,cy=camera.position.y,cz=camera.position.z;
    const px=places.gate.x,pz=places.gate.z;
    for(let i=0;i<n;i++){
      const j=i*stride,x=px+data[j],z=pz+data[j+1];
      const dx=cx-x,dz=cz-z;
      const y=ys[i]=h(x,z),dy=cy-y-1;
      range2[i]=dx*dx+dy*dy+dz*dz;
    }
    // Two stable front slots per side. Avoid resorting the whole host.
    for(let k=0;k<detailed;k++){
      const old=slots[k];
      if(old>=0)nearById[old]=-1;
      let pick=-1,best=56.25;
      for(let i=k%2;i<n;i+=2){
        if(nearById[i]>=0)continue;
        const score=range2[i]-(i===old?2:0);
        if(score<best){best=score;pick=i}
      }
      const person=models[k];
      slots[k]=pick;person.hidden=pick<0;
      if(pick<0)continue;
      nearById[pick]=k;
      const j=pick*stride,x=px+data[j],z=pz+data[j+1],yaw=atan2(data[j+2],data[j+3]),phase=data[j+4];
      if(pick!==old)person.place(x,z,yaw);
      person.x=x;person.z=z;person.yaw=person.facing=yaw;
      const action=phase===7?'kneel':phase<4?'ready':phase===6?'brace':'strike';
      if(person.action!==action)person.act(action);
      if(action==='strike')person.age=phase===4?.16:.36;
      if(phase<4){person.phase=(time*1.5+.13*pick)%1;person.speed=.92}
    }
    close.update(dt,camera);
    let active=0;
    for(let i=0;i<detailed;i++){
      const person=models[i];if(person.hidden)continue;
      gear(person,shieldMat,staffMat);
      guard.setColorAt(active,colour.setHex(paint[i%2]));
      guard.setMatrixAt(active,shieldMat);boss.setMatrixAt(active,shieldMat);
      staff.setMatrixAt(active,staffMat);active++;
    }
    if(guard.instanceColor)guard.instanceColor.needsUpdate=true;
    for(let i=0;i<accessories.length;i++){
      const m=accessories[i];m.count=active;m.visible=active>0;
      if(active)m.instanceMatrix.needsUpdate=true;
    }
    far.reset(camera);
    for(let k=0;k<middle.length;k++)middle[k].count=0;
    let mid=0;
    for(let i=0;i<n;i++){
      if(nearById[i]>=0)continue;
      const j=i*stride,x=px+data[j],z=pz+data[j+1],y=ys[i];
      const s=data[j+2],c=data[j+3],tile=data[j+4]*2+(i&1);
      if(range2[i]<16*16){
        const m=middle[tile],matrix=m.instanceMatrix.array,k=16*m.count++;
        matrix[k]=c;matrix[k+1]=0;matrix[k+2]=-s;matrix[k+3]=0;
        matrix[k+4]=0;matrix[k+5]=1;matrix[k+6]=matrix[k+7]=0;
        matrix[k+8]=s;matrix[k+9]=0;matrix[k+10]=c;matrix[k+11]=0;
        matrix[k+12]=x;matrix[k+13]=y;matrix[k+14]=z;matrix[k+15]=1;
        mid++;
      }else{
        const dx=cx-x,dz=cz-z;
        const angle=round(atan2(dx*c-dz*s,dx*s+dz*c)*4/PI)&7;
        far.put(x,y,z,angle,tile+((cy-y-1)**2>range2[i]*.24?16:0));
      }
    }
    let draws=active?4:0;
    for(let k=0;k<middle.length;k++){
      const mesh=middle[k];
      mesh.visible=mesh.count>0;
      if(mesh.visible){mesh.instanceMatrix.needsUpdate=true;draws++}
    }
    const cards=far.commit();
    metrics.n=n;metrics.skeleton=active;metrics.baked=mid;metrics.cards=cards;
    metrics.shadow=active*31246;
    metrics.triangles=metrics.shadow+active*(64+20+20)+mid*450+cards*2;
    metrics.draws=draws+Number(cards>0);
  }
  function frame(dt:number,red=1,blue=1){
    time+=dt;host?.step(dt,red,blue);
    w.tick(time,dt,play.hero);draw(dt);
  }
  function dispose(){
    host?.dispose();stage.removeFromParent();close.dispose();
    for(const m of [...middle,...accessories]){m.dispose();m.geometry.dispose();m.material.dispose()}
    map.dispose();far.layer.geometry.dispose();far.layer.material.dispose();
  }
  return {stage,set,frame,draw,dispose,metrics,get host(){return host!}};
}
export type Column=Awaited<ReturnType<typeof column>>;
