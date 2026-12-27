import type {Stock} from './camp.ts';
import {surface} from './textures.ts';
import * as T from 'three/webgpu';
import type { Person } from './people/pose.ts';
import {pole,wood,up} from './fort.ts';

const V=T.Vector3,{sin,cos,PI}=Math;
export const grip=(p:Person,right:boolean)=>new V(right?.223:-.223,.759,.014).applyMatrix4(p.matrices[right?19:18]);
function shield(){
  const g=new T.Group(),timber=surface('log',0x864829),hide=surface('log',0xad7044),bronze=wood(0xb08a4f);
  const face=new T.Mesh(new T.CylinderGeometry(.39,.37,.052,36),timber);
  face.rotation.x=PI/2;g.add(face);
  for(const s of [-1,1]){
    g.add(pole(new V(-.31,s*.144,-.043),new V(.31,s*.144,-.043),.028,timber));
    const hoop=new T.Mesh(new T.TorusGeometry(.085,.014,6,12,PI),hide);
    hoop.position.set(s*.12,0,-.03);hoop.rotation.set(0,Math.PI/2,-Math.PI/2);g.add(hoop);
  }
  for(let i=-5;i<=5;i++){
    const x=i*.063;
    const slat=new T.Mesh(new T.BoxGeometry(.059,2*Math.sqrt(.38**2-x*x),.024),i%3?hide:timber);
    slat.position.set(x,0,.031);g.add(slat);
  }
  for(const r of [.388,.307,.231]){
    const band=new T.Mesh(new T.TorusGeometry(r,r>.35?.022:.011,6,32),r>.35?bronze:wood(0x8a211a));
    band.position.z=.05;g.add(band);
  }
  const boss=new T.Mesh(new T.SphereGeometry(.093,14,9),bronze);boss.position.z=.052;g.add(boss);
  for(let i=0;i<12;i++){
    const a=PI*i/6,stud=new T.Mesh(new T.SphereGeometry(.017,7,5),bronze);
    stud.position.set(.35*cos(a),.35*sin(a),.055);g.add(stud);
  }
  return g;
}
export function arrow(){
  const g=new T.Group(),shaft=wood(0xc5823e);
  g.add(pole(new V(0,0,-.75),new V(),.009,shaft),
    pole(new V(0,0,-.05),new V(0,0,.044),.026,wood(0x453830),.002),
    pole(new V(0,0,-.75),new V(0,0,-.62),.034,wood(0xb83223),.01,4));
  return g;
}
export function arms(parent:T.Object3D,p:Person){
  const kit=new T.Group(),stick=new T.Group(),guard=shield(),bow=new T.Group();
  const oak=wood(0x94562b),hide=wood(0x41291a),cord=wood(0xe7c998);
  stick.add(pole(new V(0,-.32,0),new V(0,.98,0),.022,oak,.032),
    pole(new V(0,-.11,0),new V(0,.145,0),.029,hide),
    pole(new V(0,.85,0),new V(0,.96,0),.035,cord));
  const tips=[new V(0,-.63,-.19),new V(0,.63,-.19)];
  const string=tips.map(tip=>{
    const s=pole(new V(),up,.003,cord);
    const side=Math.sign(tip.y);
    let a=new V();
    for(let i=1;i<=12;i++){
      const u=i/12,b=new V(0,.63*u*side,-.23*u*u+.04*Math.pow(u,8));
      bow.add(pole(a,b,.018-u*.008,i<3?hide:oak));a=b;
    }
    return s;
  });
  let inventory:Stock|undefined,torch=false;
  const axe=new T.Group(),cloak=new T.Group();
  function outfit(stock?:Stock,lit=false){inventory=stock;torch=lit;cloak.visible=!!stock?.coat}
  if(p.id===0){
    axe.add(pole(new V(0,-.21,0),new V(0,.48,0),.021,oak),
      pole(new V(0,.4,-.05),new V(0,.4,.174),.043,wood(0x554d41),.093,6),
      pole(new V(0,.32,0),new V(0,.46,0),.036,cord));
    kit.add(axe);
    const cape=new T.PlaneGeometry(1,1,26,11);
    const pos=cape.getAttribute('position'),rgb=[];
    for(let i=0;i<pos.count;i++){
      const s=pos.getX(i)*2,t=.5-pos.getY(i);
      pos.setXYZ(i,s*(.209+t*.076),1.477-.74*t-.064*s*s,
        -.121-.159*t+.079*s*s+.018*sin(21*s+3*t));
      const hue=new T.Color(t>.89&&t<.97?0x953428:0xb78346).multiplyScalar(.92+.16*sin(22*s+4*t));
      rgb.push(hue.r,hue.g,hue.b);
    }
    cape.setAttribute('color',new T.Float32BufferAttribute(rgb,3));cape.computeVertexNormals();
    cloak.add(new T.Mesh(cape,new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true})));
    parent.add(cloak);cloak.visible=false;cloak.matrixAutoUpdate=false;
  }
  const nock=arrow();
  kit.add(guard,stick,bow,nock,...string);parent.add(kit);
  kit.traverse(o=>{if(o instanceof T.Mesh)o.castShadow=o.receiveShadow=true});
  const aim=new V();
  function update(){
    const a=p.action,archery=a==='draw';
    if(cloak.visible){cloak.matrix.copy(p.matrices[1]);cloak.matrixWorldNeedsUpdate=true}
    kit.visible=!p.hidden && (archery||a==='chop'||['strike','brace','reel','ready'].includes(a));
    if(!kit.visible)return;
    guard.visible=!archery&&a!=='chop'&&(!inventory||!!inventory.shield);
    stick.visible=!archery&&a!=='chop'&&(!inventory||!!inventory.staff)&&!torch;
    axe.visible=a==='chop'&&!!inventory?.axe;
    bow.visible=nock.visible=archery;
    for(const s of string)s.visible=archery;
    const right=grip(p,true),left=grip(p,false);
    if(axe.visible){
      axe.position.lerpVectors(left,right,.5);
      axe.rotation.set(.54+1.76*p.swing,p.yaw,0,'YXZ');
    }
    if(archery){
      bow.position.copy(left);bow.rotation.set(0,p.yaw,0);
      const head=left.clone().add(new V(.24,0,.3).applyAxisAngle(up,p.yaw));
      nock.position.copy(right);nock.lookAt(head);
      for(const [j,s] of string.entries()){
        const v=tips[j].clone().applyQuaternion(bow.quaternion).add(left);
        s.position.lerpVectors(v,right,.5);s.scale.y=v.distanceTo(right);
        s.quaternion.setFromUnitVectors(up,v.sub(right).normalize());
      }
    }else{
      const hit=p.swing,raised=a==='brace',stun=a==='reel'?1:0;
      guard.position.copy(left).add(new V(0,.03,.115).applyAxisAngle(up,p.yaw));
      guard.rotation.set(-.09,p.yaw-(raised?.02:.36),.15*stun,'YXZ');
      stick.position.copy(right);
      aim.set(.24-.54*hit+.41*stun,.93-.98*hit,.32+.94*hit-.63*stun).normalize().applyAxisAngle(up,p.yaw);
      stick.quaternion.setFromUnitVectors(up,aim);
    }
  }
  return {kit,guard,stick,update,outfit};
}
