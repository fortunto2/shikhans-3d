import * as T from 'three/webgpu';
import {position,pole,wood} from './fort.ts';
import {grip} from './arms.ts';
import {shape} from './settlement.ts';
import type {Step,Prop} from './errands.ts';
import type {Person} from './people/pose.ts';
import type {Ground} from '../people/walk.ts';
const V=T.Vector3;
// The two stones in the closing shot are ordinary field stones. Flatten
// their bases and vary the seams independently of the camera and screen.
export function keepsake(second:boolean){
  const g=new T.IcosahedronGeometry(.112,15),p=g.getAttribute('position');
  const base=new T.Color(second?0x955338:0xd2c7a2),light=new T.Color(0xe0cdab);
  const colours=new Float32Array(p.count*3);
  const {sin,cos,abs}=Math;
  for(let j=0;j<p.count;j++){
    const x=p.getX(j),y=p.getY(j),z=p.getZ(j),k=second?2:0;
    const seam=sin(16*x-12*z+24*y+k+.23*cos(42*y));
    const u=.056*sin(k+33*x+25*z)+.035*sin(61*y-44*z)+.016*cos(104*x-84*y)+.012*sin(179*z+71*x);
    const r=1+u;
    const height=Math.max(-.064,y*r*(second?.73:.615)+.016*sin(12*z+k));
    p.setXYZ(j,x*r,height,z*r*(second?.79:.94));
    base.clone().lerp(light,(second?.3:.21)*Math.max(0,1-2.5*abs(seam))).multiplyScalar(
      .68+height*3.75+u+.13*sin(341*x+127*y)*cos(276*z)).toArray(colours,3*j);
  }
  g.setAttribute('color',new T.BufferAttribute(colours,3));g.computeVertexNormals();
  const stone=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:.94}));
  stone.castShadow=true;stone.receiveShadow=true;stone.visible=false;
  stone.rotation.y=second?-.26:.1;
  return stone;
}

export function relics(stage:T.Group,h:Ground){
  const gold=wood(0xce8a39),hide=wood(0x612716),linen=wood(0xdfb77f);
  const paint=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide});
  const bell=new T.Group(),cloth=new T.Group(),tool=new T.Group(),cord=new T.Group();
  const bucket=new T.Group();
  const jug=new T.Mesh(new T.CylinderGeometry(.32,.24,.62,20),hide);
  const water=new T.Mesh(new T.CylinderGeometry(.315,.3,.01,20),wood(0x527671));
  jug.position.y=.31;water.position.y=.613;
  bucket.add(jug,water);
  for(let i=0;i<2;i++){
    const rim=new T.Mesh(new T.TorusGeometry(.253+.06*i,.017,6,18),gold);
    rim.rotation.x=Math.PI/2;rim.position.y=.11+i*.44;bucket.add(rim);
  }
  const loop=new T.Mesh(new T.TorusGeometry(.054,.009,8,20),hide);
  loop.position.y=.155;
  bell.add(pole(new V(0,-.06,0),new V(0,.129,0),.094,gold,.044,20),loop,
    pole(new V(0,-.09,0),new V(0,.04,0),.028,hide));
  for(let i=0;i<8;i++){
    const s=new T.Mesh(new T.BoxGeometry(.19,.056,.013),i===1||i===6?gold:wood(0xaa3923));
    s.position.set(.018*Math.sin(i*.58),i*.053,Math.sin(i)*.019);
    s.rotation.y=.18*Math.cos(i);cloth.add(s);
  }
  for(let i=0;i<5;i++){
    const r=new T.Mesh(new T.TorusGeometry(.148,.017,7,16),linen);
    r.position.set(.01*Math.sin(i),.035*i,.012*Math.cos(i));r.rotation.x=Math.PI/2;cord.add(r);
  }
  tool.add(pole(new V(-.4,0,0),new V(.34,.12,0),.034,hide),
    pole(new V(.28,.11,-.04),new V(.28,.11,.19),.045,wood(0x515354),.086,6));
  const props:Record<Prop,T.Object3D>={kindling:new T.Mesh(shape('branch'),paint),flint:new T.Mesh(shape('flint'),paint),
    bell,cloth,tool,cord,look:new T.Group(),bucket};
  for(const obj of Object.values(props)){
    obj.visible=false;stage.add(obj);obj.traverse(m=>{m.castShadow=true;m.receiveShadow=true});
  }
  let current:Step|undefined;
  function mark(step?:Step){
    current=step;
    for(const obj of Object.values(props))obj.visible=false;
    if(!step)return;
    const mesh=props[step.prop];
    mesh.visible=true;mesh.scale.setScalar(1);mesh.rotation.set(0,0,0);
    mesh.position.copy(position(h,step.point,step.prop==='bell'?.14:.044));
    if(step.prop==='cloth')mesh.rotation.x=Math.PI/2;
  }
  function tick(hero:Person,t:number,id:string,agidel:Person,ashak:Person,transfer:number){
    if(current||!id)return;
    if(['sleeve','bridle','meadow','posts','attack','ledge','post','buckle','tie','needle'].includes(id)){
      // One bell, from the mare's cheek directly into the torn left sleeve.
      const hand=grip(ashak,false);
      cloth.visible=!ashak.hidden;
      cloth.position.copy(hand);cloth.position.y-=.17;
      cloth.rotation.set(.12,ashak.yaw,.16*Math.sin(t*7),'YXZ');
      const knot=id!=='sleeve'||transfer>.8;
      cloth.scale.set(.86,knot?.65:1.24,knot?2.1:.82);
      bell.visible=id==='sleeve'&&!knot;
      if(bell.visible){
        bell.position.copy(position(h,agidel,1.41+.04*Math.sin(t*9)));
        bell.position.x-=.83;bell.position.z+=.16;
        bell.position.lerp(hand,Math.min(1,transfer/.8));
        bell.position.y+=Math.sin(transfer*Math.PI/.8)*.22;
        bell.rotation.set(.21*Math.sin(t*9),agidel.yaw,.33*Math.cos(t*8));
        bell.scale.setScalar(.72);
      }
      return;
    }
    const ringing=id==='rescue'||id==='return';
    if(!ringing){bell.visible=false;cloth.visible=false;return}
    const hand=grip(ashak,false);
    bell.visible=cloth.visible=true;
    cloth.position.copy(hand);cloth.position.y-=.29;cloth.rotation.set(0,hero.yaw,.31*Math.sin(t*11),'YXZ');
    cloth.scale.set(.71,.71,.71);
    bell.position.copy(hand);bell.position.y-=.265;
    bell.rotation.set(.29*Math.sin(t*6),hero.yaw,.22*Math.cos(t*9));
    bell.scale.setScalar(.66);
  }
  return {mark,tick};
}
