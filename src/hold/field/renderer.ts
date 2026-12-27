import {fieldView} from './view.ts';
import {Lines} from './lines.ts';
// The playable field and the local benchmark share the same rendering path.
// One independent skeleton per front-rank fighter. Reserves share 16 phases per side.
import * as T from 'three/webgpu';
import {attribute,Fn,vec3,normalLocal} from 'three/tsl';
import {wardrobe,stride,limit} from '../people/gpu.ts';
import {createPeople} from '../people/index.ts';
import {Person} from '../people/pose.ts';
import {grip} from '../arms.ts';
import {places} from '../story.ts';
import type {Play} from '../play.ts';
const V=T.Vector3,up=new V(0,1,0);
const {sin,cos,PI}=Math;
const phases=16;
const tint=[0xab3220,0xffd0a4,0xc67748,0xe19b5b,0xc4b9b2,0x9d755e];
const facing=-PI/2;

// A single greyscale hide covering, tinted by the unit's instance colour.
// Both caps share the stamp. The edge UVs stay within the bound outer rim.
function hide(){
  const n=256,pixels=new Uint8Array(n*n*4);
  for(let i=0;i<n*n;i++){
    const x=i%n-127.5,y=Math.floor(i/n)-127.5,r=Math.hypot(x,y);
    const grain=9*sin(x*1.2+sin(y*.12)+.3*sin(x+y)) + 6*sin(i*217);
    const a=Math.atan2(y,x);
    const edge=r>115;
    let light=edge?112:r>108||r<49&&r>42?243:211;
    if(r>119&&r<124&&cos(a*42)>.81)light=218;
    if(r>83&&r<104&&Math.abs(r-93)+Math.abs(12*sin(a*16))<9)light=139;
    if(Math.abs(r-107)<1.5||Math.abs(r-51)<1||r<41)light=98;
    const j=i*4;
    pixels[j]=pixels[j+1]=pixels[j+2]=light+grain;pixels[j+3]=255;
  }
  const map=new T.DataTexture(pixels,n,n);
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;return map;
}

export async function createField(play:Play,capacity=4096) {
  const {w}=play,{camera,h}=w;
  const stage=new T.Group();stage.name='Toratau · Muster';
  const [close,kit]=await Promise.all([createPeople(stage,h,true),wardrobe(true,true)]);
  const soldiers=Array.from({length:limit},(_,i)=>close.add(i%4?'man':'smith',0,0,facing,1+.04*sin(i*4),1,i%2?0x8cc8e2:tint[i%6]));

  const {mesh,g}=kit.groups[8]; // standard adult silhouette, 382 triangles
  const skin=mesh.material.positionNode as import('../../nanite-lib/types.ts').Vec3;
  mesh.material.positionNode=Fn(()=>{
    const root=skin.xyz.toVar();
    const sc=attribute('turn','vec2');
    const n=normalLocal.toVar();
    normalLocal.assign(vec3(n.x.mul(sc.y).add(n.z.mul(sc.x)),n.y,n.z.mul(sc.y).sub(n.x.mul(sc.x))));
    return vec3(root.x.mul(sc.y).add(root.z.mul(sc.x)),root.y,root.z.mul(sc.y).sub(root.x.mul(sc.x))).add(attribute('post','vec3'));
  })();
  mesh.castShadow=false;
  stage.add(mesh);
  const actors=new T.InstancedBufferAttribute(new Float32Array(capacity),1);
  const turns=new T.InstancedBufferAttribute(new Float32Array(capacity*2),2);
  g.setAttribute('turn',turns);
  const posts=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3);
  const dyes=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3);
  g.setAttribute('actor',actors);g.setAttribute('post',posts);g.setAttribute('dye',dyes);
  const samples=Array.from({length:32},(_,i)=>{
    const p=new Person('man',0,0,facing,()=>0,1+.047*cos(i*4));
    p.time=i*1.671;return p;
  });
  const covering=hide();
  const shield=new T.InstancedMesh(new T.CylinderGeometry(.37,.36,.054,20).rotateX(PI/2),new T.MeshStandardMaterial({map:covering}),capacity);
  const staff=new T.InstancedMesh(new T.CylinderGeometry(.016,.026,2.03,5).translate(0,.37,0),new T.MeshStandardMaterial({color:0x794f30}),capacity);
  const boss=new T.InstancedMesh(new T.ConeGeometry(.127,.083,12).rotateX(PI/2).translate(0,0,.048),new T.MeshStandardMaterial({color:0xc38744}),capacity);
  shield.setColorAt(0,new T.Color(0xb56839));
  for(const a of [shield,staff,boss]){a.frustumCulled=false;stage.add(a)}
  const slot=new T.Object3D(),hand=new V(),direction=new V();
  const unit=(p:Person)=>{
    slot.position.copy(grip(p,false));slot.position.x+=.11*sin(p.yaw);slot.position.z+=.11*cos(p.yaw);
    slot.rotation.set(-.07,p.yaw-.17,0,'YXZ');slot.updateMatrix();
    const shieldMatrix=slot.matrix.clone();
    hand.copy(grip(p,true));
    direction.set(.08,1-p.swing,.37+p.swing*.72).normalize().applyAxisAngle(up,p.yaw);
    slot.quaternion.setFromUnitVectors(up,direction);slot.position.copy(hand);slot.updateMatrix();
    return {shieldMatrix,spear:slot.matrix.clone()};
  };
  const temp=new T.Matrix4(),post=new V(),spin=new T.Matrix4();
  function equip(i:number,arm:ReturnType<typeof unit>,offset:T.Vector3,rotation=0){
    if(rotation)spin.makeRotationY(rotation);
    temp.copy(arm.shieldMatrix);if(rotation)temp.premultiply(spin);temp.elements[12]+=offset.x;temp.elements[13]+=offset.y;temp.elements[14]+=offset.z;
    shield.setMatrixAt(i,temp);boss.setMatrixAt(i,temp);
    temp.copy(arm.spear);if(rotation)temp.premultiply(spin);temp.elements[12]+=offset.x;temp.elements[13]+=offset.y;temp.elements[14]+=offset.z;
    staff.setMatrixAt(i,temp);
  }
  const goal=places.gate;
  const positions:T.Vector3[]=[];
  // Fan out over the real eastern slope. Front and reserve stand in the same ranks.
  for(let row=0;positions.length<capacity;row++){
    const width=8+row*2;
    for(let col=0;col<width;col++){
      const i=positions.length;
      const x=goal.x+6.8+1.46*row+.34*sin(i*7.1);
      const z=goal.z+(col-width*.5+.5)*1.26+.19*cos(i*19);
      positions.push(new V(x,h(x,z),z));
    }
  }
  const origin=new V(goal.x+1,0,goal.z),look=origin.clone();
  let n=0,near=0,t=0,lines:Lines|undefined;
  const marching=Array.from({length:capacity},()=>new V());
  let pos=positions;
  // Keep stable slots for nearby actors. Exchanging two on the same side keeps
  // shield ownership and coat dye intact as the fight moves across the slope.
  const order=new Uint16Array(capacity),score=new Float32Array(capacity);
  let review=0,lastView=-1;
  function rank(){
    if(!lines||near===0||n===near)return;
    for(let i=0;i<n;i++){
      const index=order[i],p=pos[index];
      score[i]=p.distanceToSquared(camera.position)+(i<near?-9:0);
    }
    for(let team=0;team<2;team++){
      const close:number[]=[],far:number[]=[];
      for(let slot=team;slot<n;slot+=2)(slot<near?close:far).push(slot);
      close.sort((a,b)=>score[b]-score[a]);
      const cutoff=score[close[0]];
      const eligible=far.filter(i=>score[i]<cutoff).sort((a,b)=>score[a]-score[b]);
      for(let i=0;i<Math.min(close.length,eligible.length);i++){
        const a=close[i],b=eligible[i];
        if(score[a]<=score[b])break;
        const tmp=order[a];order[a]=order[b];order[b]=tmp;
        const fighter=soldiers[a],p=pos[order[a]];
        fighter.place(p.x,p.z,team?PI:0);
        fighter.kneel=lines.stamina[order[a]]===0?1:0;
      }
    }
  }
  function advance(dt:number){
    if(!lines)return;
    lines.advance(dt);
    for(let i=0;i<n;i++){
      const x=goal.x+lines.x[i],z=goal.z+lines.z[i];
      pos[i].set(x,h(x,z),z);
    }
  }
  function set(total:number,individual:number,high=false,battle=false,seed=591,range?:number){
    if(!Number.isInteger(total)||total<0||total>capacity||!Number.isInteger(individual)||individual<0||individual>limit||individual>total)throw Error('Invalid formation');
    n=total;near=individual;t=0;review=0;lastView=-1;
    for(let i=0;i<n;i++)order[i]=i;
    lines=battle?new Lines(n,seed):undefined;
    pos=battle?marching:positions;
    advance(0);
    for(const [i,p] of samples.entries())p.place(0,0,battle?i%2?PI:0:facing);
    origin.x=goal.x+1;origin.z=goal.z;origin.y=h(origin.x,origin.z)+(high?18:5.4);
    look.x=goal.x+(high?38:14);look.y=h(look.x,look.z)+.8;
    if(battle&&range!==undefined)view(range);
    else w.aim(origin,look,high?68:60);
    const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem);
    let inView=0,detailed=0;
    for(const [i,p] of soldiers.entries()){
      p.hidden=i>=near;
      if(!p.hidden){
        const a=pos[i];p.place(a.x,a.z,battle?i%2?PI:0:facing+.1*cos(i));p.time=i*.23;
      }
    }
    rank();
    const color=new T.Color();
    for(let i=0;i<n;i++){
      const a=pos[order[i]];
      if(frustum.containsPoint(post.copy(a).add(up))){
        inView++;
        if(i<near&&Math.hypot(a.x-origin.x,a.z-origin.z)<=27)detailed++;
      }
      shield.setColorAt(i,color.setHex(battle&&i%2?i%5?0x226e8c:0x3b7d92:i%3?0xa33821:0x97371d));
      if(i<near)continue;
      turns.setXY(i-near,0,1);actors.setX(i-near,(i*5)%phases);posts.setXYZ(i-near,a.x,a.y,a.z);
      color.setHex(battle&&i%2?0x82bedb:tint[i%4]);dyes.setXYZ(i-near,color.r,color.g,color.b);
    }
    if(shield.instanceColor)shield.instanceColor.needsUpdate=true;
    for(const a of [actors,posts,dyes,turns])a.needsUpdate=true;
    g.instanceCount=n-near;mesh.visible=n>near;
    for(const a of [shield,staff,boss])a.count=n;
    return {n,near,detailed,inView,high,battle,range};
  }
  function pose(p:Person,i:number,dt:number){
    const phase=(t+i*1.349)%(2.08+.16*(i%3));
    const action=phase<.73?'strike':phase<1.24?'brace':'ready';
    if(p.action!==action)p.act(action);
    p.age=(phase-(phase<.73?0:phase<1.24?.73:1.24))-dt;
  }
  function frame(dt:number){
    t+=dt;advance(dt);
    if(t>=review){rank();review=t+.57}
    w.tick(t,dt,play.hero);
    for(let slot=0;slot<near;slot++){
      const p=soldiers[slot],i=order[slot];
      if(!lines){pose(p,i,dt);continue}
      const enemy=lines.foe[i],a=pos[i],target=enemy<0?undefined:pos[enemy];
      const down=lines.stamina[i]<=0;
      const action=down?'kneel':lines.delay[i]>.93&&target?'strike':target?'brace':'ready';
      if(p.action!==action)p.act(action);
      if(target&&!down)p.turn(Math.atan2(target.x-p.x,target.z-p.z));
      if(!down&&Math.hypot(a.x-p.x,a.z-p.z)>1.2){p.x=a.x;p.z=a.z}
      if(!down&&Math.hypot(a.x-p.x,a.z-p.z)>.12)p.goal={x:a.x,z:a.z,speed:1.5};
      else p.goal=undefined;
    }
    close.update(dt,camera);
    post.set(0,0,0);
    for(let i=0;i<near;i++)equip(order[i],unit(soldiers[i]),post);
    if(n>near){
      const arms=samples.map((p,i)=>{
        if(!lines)pose(p,i,dt);
        else {
          const band=i>>1;
          if(band===15){p.act('kneel');p.kneel=1}
          else if(band===14)p.act('brace');
          else if(band<8){p.act('strike');p.age=band*.087}
          else {
            p.act('ready');
            // One gait cycle, sampled at six offsets on a flat local root.
            const dir=i%2?-1:1;
            p.goal={x:0,z:dir*4,speed:.69};
            p.speed=.69;
            if(t<=dt)p.update((band-8)*.153);
          }
        }
        p.update(dt);
        if(lines)p.z=0;

        for(const [j,b] of p.matrices.entries())b.toArray(kit.palette.array,(i*stride+j)*16);
        return unit(p);
      });
      kit.palette.needsUpdate=true;
      for(let index=near;index<n;index++){
        const i=order[index];
        let id=(i*5)%phases,spin=0;
        if(lines){
          const slot=lines.stamina[i]<=0?15:lines.foe[i]<0?8+(i>>1)%6:lines.delay[i]>.84?Math.min(7,Math.floor((1.68-lines.delay[i])*9)):14;
          id=slot*2+i%2;
          actors.setX(index-near,id);
          const a=pos[i];posts.setXYZ(index-near,a.x,a.y,a.z);
          const j=lines.foe[i];
          if(j!==-1)spin=Math.atan2(pos[j].x-a.x,pos[j].z-a.z)-(i%2?PI:0);
          else if(lines.stamina[i]&&Math.abs(lines.vx[i])>.12)
            spin=Math.atan2(lines.vx[i],lines.vz[i])-(i%2?PI:0);
          turns.setXY(index-near,sin(spin),cos(spin));
        }
        equip(i,arms[id],pos[i],spin);
      }
      if(lines){actors.needsUpdate=true;posts.needsUpdate=true;turns.needsUpdate=true}
    }
    for(const a of [shield,staff,boss])a.instanceMatrix.needsUpdate=true;
  }
  function view(range:number){
    if(!lines)return;
    if(lastView!==range){lastView=range;review=0}
    fieldView(w,lines.deep,lines.middle,range,origin,look);
  }
  function dispose(){
    stage.removeFromParent();close.dispose();covering.dispose();
    for(const a of [shield,staff,boss]){a.dispose();a.material.dispose();a.geometry.dispose()}
    for(const a of kit.groups)a.g.dispose();
    mesh.material.dispose();
  }
  w.stage.add(stage);
  return {stage,set,frame,view,dispose,get lines(){return lines!}};
}
export type Field=Awaited<ReturnType<typeof createField>>;
