import {surface} from './textures.ts';
import * as T from 'three/webgpu';
import { at, places, type Point } from './story.ts';
import type { Ground } from '../people/walk.ts';
import { fireside } from './people/props.ts';

const {cos,sin,PI,abs,min,max}=Math;
export const up=new T.Vector3(0,1,0);
export const position=(h:Ground,p:Point,lift=0)=>new T.Vector3(p.x,h(p.x,p.z)+lift,p.z);
export function wood(color:number){
  return new T.MeshStandardMaterial({color,roughness:.95,side:T.DoubleSide});
}
export function pole(a:T.Vector3,b:T.Vector3,r:number,mat:T.Material,tip=r,n=9) {
  const v=b.clone().sub(a);
  const m=new T.Mesh(new T.CylinderGeometry(tip,r,v.length(),n),mat);
  m.position.lerpVectors(a,b,.5);m.quaternion.setFromUnitVectors(up,v.normalize());
  m.castShadow=m.receiveShadow=true;
  return m;
}
const post=0x805134, ash=0x392622, rope=0xc69359, red=0x8a3625;
export const passage=-13.26;
export const wall=(dz:number)=>places.gate.x-.006*dz*dz;
export function fort(parent:T.Object3D,h:Ground) {
  const root=new T.Group();parent.add(root);
  let seed=152;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const batches=new Map<T.BufferGeometry,{matrix:T.Matrix4;color:T.Color}[]>();
  const hide=new T.BoxGeometry(),log=new T.CylinderGeometry(.88,1,1,9),spike=new T.CylinderGeometry(.06,.88,1,7),
    stone=new T.DodecahedronGeometry(1),box=new T.BoxGeometry(),pot=new T.LatheGeometry([[.48,-.5],[.72,-.43],[.96,-.23],[1,.035],[.97,.21],[.86,.345],[.92,.475],[.966,.5]].map(([x,y])=>new T.Vector2(x,y)),24),
    bowl=new T.TorusGeometry(.95,.07,6,24), thatch=new T.CylinderGeometry(.14,1,1,24);
  const transform=new T.Object3D();
  function instance(geo:T.BufferGeometry,color:number,x:number,y:number,z:number,w:number,d:number,b:number,
    rot:number|T.Quaternion=0,brightness=.82+.32*rnd()){
    transform.position.set(x,y,z);transform.scale.set(w,d,b);
    if(typeof rot==='number')transform.rotation.set(0,rot,0);else transform.quaternion.copy(rot);
    transform.updateMatrix();
    if(!batches.has(geo))batches.set(geo,[]);
    batches.get(geo)!.push({matrix:transform.matrix.clone(),color:new T.Color(color).multiplyScalar(brightness)});
  }
  function beam(a:T.Vector3,b:T.Vector3,r:number,col=post,geo:T.BufferGeometry=log){
    const v=b.clone().sub(a),p=a.clone().lerp(b,.5);
    instance(geo,col,p.x,p.y,p.z,r,v.length(),r,new T.Quaternion().setFromUnitVectors(up,v.normalize()));
  }
  const V=T.Vector3;
  const gate=places.gate, y=h(gate.x,gate.z);
  // Uneven log wall. Retain an open runway for the relay fire, and a raised dry crossing.
  for(const side of [-1,1]){
    let prev: T.Vector3|null=null;
    for(let i=0;i<122;i++){
      const dz=(2.04+i*.362)*side,z=gate.z+dz,x=wall(dz)+rnd()*.086,low=h(x,z);
      if(abs(dz-passage)<1.17){prev=null;continue}
      const length=2.24+.46*rnd()+.21*cos(dz);
      const a=new V(x,low-.24,z),b=new V(x+.094*rnd(),low+length,z);
      beam(a,b,.196,i%4===0?0x795541:i%7===0?0x754737:0x916449);
      beam(b,b.clone().add(new V(.02,.19+.09*cos(31*dz),0)),.178,0xb3845d,spike);
      if(i%3===0){
        const q=new T.Quaternion().setFromAxisAngle(new V(1,0,0),PI/2);
        for(let j=0;j<3;j++)instance(bowl,rope,x+.025,low+1.36+.036*j,z,.214,.218,.247,q);
      }
      if(i%9===0){
        const p=new V(x-.19,low+1.41,z);
        if(prev)beam(prev,p,.086,ash);
        prev=p;
        beam(new V(x-1.1,h(x-1.1,z)-.1,z),p,.086);
      }
      if(i<2) continue;
      instance(stone,0x8e7242,x,low+.05,z,1.42,.65+rnd()*.36,.88,rnd()*.16);
      for(const dx of [1.8,3.6]){
        instance(stone,0x92734e,x+dx,h(x+dx,z),z,.62,.36+rnd()*.25,.82,.18*rnd());
      }
    }
    const z=gate.z+side*1.95;
    beam(new V(gate.x,y-.77,z),new V(gate.x,y+3.55,z),.28,ash);
    for(let i=0;i<4;i++)instance(bowl,rope,gate.x,y+2.78+.078*i,z,.267,.267,.26,new T.Quaternion().setFromAxisAngle(new V(1,0,0),PI/2));
    // Tapered and split cloth pennants on the interior side of each jamb.
    for(let i=0;i<9;i++)instance(box,i===2||i===7?rope:red,gate.x-.29,y+2.85-i*.148,z+side*1.03,.046,.158,.74-i*.026,.12*sin(i));
  }
  beam(new V(gate.x,y+3.01,gate.z-2.6),new V(gate.x,y+3.01,gate.z+2.6),.194,ash);
  for(let j=0;j<13;j++){
    const z=gate.z-1.5+j*.25;
    instance(box,0x8d5336,gate.x,y+3.55,z,.15,.8+.38*sin(j/12*PI),.246);
  }
  for(let j=0;j<4;j++)beam(new V(gate.x-.1,y+3.23+j*.16,gate.z-1.53),new V(gate.x-.1,y+3.23+j*.16,gate.z+1.53),.034,rope);
  const sideDoor=new T.Group();root.add(sideDoor);
  const lintel=wall(passage),base=h(lintel,gate.z+passage);
  for(const offset of [-1.23,1.23]){
    const z=gate.z+passage+offset;
    beam(new V(lintel,base-.47,z),new V(lintel,base+2.54,z),.18,ash);
  }
  beam(new V(lintel,base+2.28,gate.z+passage-1.42),new V(lintel,base+2.28,gate.z+passage+1.42),.16);
  const mat=new T.Mesh(box,surface('log',0x895937));
  mat.position.set(lintel,base+1,gate.z+passage);mat.scale.set(.16,2.38,2.37);
  sideDoor.add(mat);
  const leaf=new T.Group();root.add(leaf);leaf.position.set(gate.x,y,gate.z-1.86);
  for(let i=0;i<17;i++){
    const p=new T.Mesh(box,surface('log',i%4===2?0x83513a:0x9c6945));
    p.scale.set(.157,2.55+.12*rnd(),.211);p.position.set(0,1.17,.105+i*.217);
    p.castShadow=p.receiveShadow=true;leaf.add(p);
  }
  for(const j of [.36,1.94])leaf.add(pole(new V(-.12,j,.04),new V(-.12,j,3.64),.091,wood(ash)));
  const bar=pole(new V(-.25,1.19,-.38),new V(-.25,1.19,4.09),.108,wood(0x573221));leaf.add(bar);
  for(const dz of [-1.42,1.42])instance(box,ash,gate.x-.29,y+1.01,gate.z+dz,.45,.21,.24);
  const houses:{p:Point;r:number}[]=[];
  function house(p:Point,r:number,door:number,store=false){
    houses.push({p,r:r+.39});
    const {x,z}=p,base=h(x,z),roof=base+2.12;
    const edge=(a:number,b:number,height:number)=>new V(x+sin(a)*b,height,z+cos(a)*b);
    const centre=new V(x,roof+1.86,z);
    for(let i=0;i<48;i++){
      const a=door+i*PI/24, next=a+PI/24;
      const v=edge(a,r,roof),u=edge(next,r,roof);
      if(i>1&&i<47){
        const depth=max(.55,roof-h(v.x,v.z)+.35);
        instance(store?box:hide,store?0x976543:0xdbc89e,v.x,roof-depth/2,v.z,.14*r,depth,.16,a);
        if(i%4===0)beam(v.clone().setY(roof-depth),v,.09,ash);
        for(const f of [.18,.44,1.48]){
          const A=edge(a,r+.099,roof-f), B=edge(next,r+.099,roof-f);
          beam(A,B,f===.44?.051:.032,f===.44?red:post);
        }
      }
      beam(edge(a,r+.43,roof-.17),centre,.12,0xb18951);
      if(i%4===0)beam(edge(a,r+.56,roof-.07),centre.clone().add(new V(0,.19,0)),.052,ash);
    }
    for(let i=0;i<120;i++){
      const a=i*PI/60;
      const length=.22+.18*sin(23*a)+.08*cos(52*a);
      beam(edge(a,r+.44,roof+.08),edge(a,r+.54,roof-length),.031,0xbd8d51);
    }
    instance(thatch,0xd39f58,x,roof+.81,z,r+.49,1.98,r+.49,door);
    instance(log,ash,x,roof+1.92,z,.43,.18,.43);
    const d=edge(door,r,base+1.01);
    instance(box,ash,d.x,d.y,d.z,1.6,2.11,.09,door);
    for(const side of [-1,1]){
      const v=edge(door+side*.245,r+.14,roof);
      beam(v.clone().setY(h(v.x,v.z)-.18),v,.1);
    }
  }
  for(const side of [-1,1])for(const dx of [-20,0,20])house(at('store',dx,side*14),3.35+rnd()*.67,side<0?0:PI);
  house(at('store',-9,2),2.71,PI/2,true);
  for(let i=0;i<15;i++){
    const p=at('store',-6.2+rnd()*2,-3.2+rnd()*2),r=.18+rnd()*.156,b=h(p.x,p.z);
    instance(pot,0xbb7046,p.x,b+r,p.z,r,2*r,r);
    instance(log,ash,p.x,b+2*r+.002,p.z,r*.97,.01,r*.97);
    instance(bowl,rope,p.x,b+2*r,p.z,r,r,r,new T.Quaternion().setFromAxisAngle(new V(1,0,0),PI/2));
  }
  const shelter=at('gate',-5,5);
  const top=h(shelter.x,shelter.z)+2.4;
  for(let i=0;i<21;i++){
    const x=shelter.x+i*.18-1.8;
    beam(new V(x,top+.25,shelter.z-1.4),new V(x,top-.25,shelter.z+1.4),.12,0xb38242);
    if(i===0||i===20)for(const d of [-1,1])beam(new V(x,h(x,shelter.z+d)-.3,shelter.z+d),new V(x,top-d*.2,shelter.z+d),.085);
  }
  for(const p of [at('store',9,-6),at('store',-12,-6),places.summit]){
    const r=p===places.summit?1.55:.79;
    for(let i=0;i<19;i++){
      const x=p.x+r*sin(2*PI*i/19),z=p.z+r*cos(2*PI*i/19);
      instance(stone,0x655043,x,h(x,z)+.08,z,.32,.23,.32,rnd()*6);
    }
  }
  const timber=surface('log');
  const finishes=new Map<T.BufferGeometry,T.Material>([
    [log,timber],[box,timber],[spike,timber],[thatch,surface('reed')],[pot,surface('clay')],
    [stone,surface('stone')],[hide,surface('felt')]
  ]);
  for(const [geo,list] of batches){
    const mesh=new T.InstancedMesh(geo,finishes.get(geo)??wood(0xffffff),list.length);
    list.forEach((entry,i)=>{mesh.setMatrixAt(i,entry.matrix);mesh.setColorAt(i,entry.color)});
    mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);
  }
  const hearth=new T.Group();root.add(hearth);
  const fires=[fireside(hearth,0,0,()=>0),fireside(root,gate.x-2,gate.z-3.4,h)];
  hearth.position.copy(position(h,places.summit));hearth.scale.setScalar(4.6);
  const torch=new T.Group();root.add(torch);torch.position.copy(position(h,places.relay,.75));
  const flame=fireside(torch,0,0,()=>0);torch.scale.setScalar(1.45);
  const roofFire=new T.Group();root.add(roofFire);roofFire.position.copy(position(h,shelter,2.44));
  const burn=fireside(roofFire,0,0,()=>0);roofFire.scale.setScalar(2.36);
  function free(p:Point){
    const dz=p.z-gate.z;
    if(!sideDoor.visible&&abs(dz-passage)<.94)return true;
    if(abs(dz)<44&&abs(p.x-wall(dz))<.64&&(abs(dz)>1.44||leaf.rotation.y>-.94))return false;
    return !houses.some(({p:q,r})=>(p.x-q.x)**2+(p.z-q.z)**2<r*r);
  }
  function update(t:number,dt:number,open:boolean,lift:number,lit:boolean,relay:boolean,burning:boolean){
    leaf.rotation.y=T.MathUtils.damp(leaf.rotation.y,open?-1.55:0,3,dt);
    bar.position.y=1.19+lift*.74;
    hearth.visible=lit;torch.visible=relay;roofFire.visible=burning;
    fires.forEach(f=>f(t));flame(t);burn(t);
  }
  const ram=pole(new V(-1.86,0,0),new V(1.86,0,0),.163,wood(0x906543),.14,11);
  const crack=new T.Group(),spill=new T.Group(),sacks=new T.Group();
  const light=new T.Mesh(new T.SphereGeometry(.17,10,8),new T.MeshBasicMaterial({color:0xffad39}));
  leaf.add(crack);root.add(spill,ram,light,sacks);
  for(const m of [crack,spill,sacks,light,ram])m.visible=false;
  crack.position.set(0,2.39,1.87);
  const dark=wood(0x160e0a);
  for(const side of [-1,1]){
    let prev=new V(.098*side,0,0);
    for(let i=1;i<=9;i++){
      const next=new V(.098*side,-i*.263,.054*(i%2)+.047*Math.sin(i*4));
      crack.add(pole(prev,next,.069-i*.004,dark));prev=next;
    }
  }
  // A flat base, gathered shoulders and a tied mouth. Keep each sack a single mesh.
  const profile=[[0,0],[.24,0],[.32,.08],[.34,.25],[.3,.49],[.23,.62],[.071,.71],
    [.085,.72],[.085,.752],[.067,.76],[.15,.88],[.115,.89],[0,.8]];
  const bagShape=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),24);
  const vertices=bagShape.getAttribute('position'),colors:number[]=[];
  for(let i=0;i<vertices.count;i++){
    const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i),angle=Math.atan2(x,z);
    const tie=y>=.72&&y<=.752;
    const fold=1+(tie?0:y>.48?.13:.035)*sin(angle*9+y*3);
    vertices.setXYZ(i,x*fold+.083*y*y,y+(y>.85?.031*cos(angle*4):0),z*fold*.79);
    colors.push(...new T.Color(tie?0x59331c:0xab8256).multiplyScalar(fold).toArray());
  }
  bagShape.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  bagShape.computeVertexNormals();
  const sack=new T.Mesh(bagShape,new T.MeshStandardMaterial({vertexColors:true,roughness:1}));
  for(let i=0;i<5;i++){
    const bag=sack.clone();
    bag.rotation.y=i*2.17;bag.scale.y=.93+.12*sin(i*4);
    bag.position.copy(position(h,at('gate',-3.5-i%2,2.1+Math.floor(i/2)*.7),-.035));
    bag.castShadow=bag.receiveShadow=true;sacks.add(bag);
  }
  const oats=new T.InstancedMesh(new T.IcosahedronGeometry(.034),wood(0xe7b966),250);
  for(let i=0;i<250;i++){
    const point=at('gate',-3.4+1.33*Math.cos(i*2.14)*Math.sin(i*7),1.44+Math.sin(i)*1.42);
    oats.setMatrixAt(i,new T.Matrix4().makeTranslation(position(h,point,.036)));
  }
  spill.add(oats);
  return {root,free,update,leaf,sideDoor,shelter,houses,crack,ram,light,sacks,spill};
}
