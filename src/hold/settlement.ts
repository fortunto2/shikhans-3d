import {snapFence,overlap,supports} from './layout.ts';
import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type World } from './world.ts';
import { type Build, type Resource, type Structure, Camp, closest, raw } from './camp.ts';
import { pole, position, wood, up } from './fort.ts';
import { distance, places, type Point } from './story.ts';
import { grip } from './arms.ts';
import type {Person} from './people/pose.ts';

const V=T.Vector3,{sin,cos,PI,min,max}=Math;
// Flatten small props once. One draw per material family, independent of the number of bundles on the slope.
export function shape(kind:Resource|Structure|'wisp'){
  const parts:T.BufferGeometry[]=[];
  const add=(g:T.BufferGeometry,color:number)=>{
    const flat=g.index?g.toNonIndexed():g;
    const c=new T.Color(color),n=flat.getAttribute('position').count,colors=new Float32Array(n*3);
    for(let i=0;i<n;i++)c.toArray(colors,3*i);
    flat.deleteAttribute('uv');
    flat.setAttribute('color',new T.BufferAttribute(colors,3));
    parts.push(flat);
  };
  function rod(a:T.Vector3,b:T.Vector3,r:number,color:number,end=r,n=8){
    const d=b.clone().sub(a),p=a.clone().lerp(b,.5);
    add(new T.CylinderGeometry(end,r,d.length(),n).applyQuaternion(new T.Quaternion().setFromUnitVectors(up,d.normalize())).translate(p.x,p.y,p.z),color);
  }
  const node=(x:number,y:number,z:number,r:number,c:number)=>add(new T.DodecahedronGeometry(r).translate(x,y,z),c);
  switch(kind){
    case 'branch':
      for(let i=0;i<7;i++){
        const z=.13*cos(i*2),y=.19+.09*sin(i*2);
        rod(new V(-.59,y,z),new V(.48+.16*sin(i*23),y+.12,z+.072),.053,i%2?0x643b20:0x9c693c,.035);
      }
      for(const x of [-.24,.23])add(new T.TorusGeometry(.172,.026,6,16).rotateY(PI/2).translate(x,.245,.03),0xcfa160);
      break;
    case 'reed':
    case 'berry':
      for(let i=0;i<15;i++){
        const x=sin(i*7)*.33,z=cos(i*7)*.31;
        const a=new V(.17*x,0,.18*z),b=new V(x,.57+.19*sin(i*4),z);
        rod(a,b,.019,kind==='reed'?0xafa147:0x4a6626,.008,4);
        if(kind==='reed')rod(b,b.clone().add(new V(x*.22,.235,z*.22)),.042,0xe5ae4c,.008);
        else{
          node(x,.41+.16*sin(i),z,.174,0x526629);node(x,.65+.12*sin(i),z,.048,0xcd2c13);
        }
      }
      break;
    case 'flint':
      for(let i=0;i<7;i++)node(sin(i*7)*.21,.124+.095*cos(i),cos(i*7)*.19,.165,i%3?0x765d50:0xb7b6ac);
      break;
    case 'hearth':
      for(let i=0;i<11;i++)node(sin(i*PI/5.5)*.64,.14,cos(i*PI/5.5)*.64,.21,0x6a5950);
      for(let j=0;j<6;j++)rod(new V(sin(j)*.54,.09,cos(j)*.54),new V(0,.54,0),.088,0x442718);
      break;
    case 'totem':
      rod(new V(0,-.38,0),new V(0,2.12,0),.072,0x714223,.047);
      rod(new V(-.38,1.82,0),new V(.38,1.82,0),.044,0xa56434);
      for(const x of [-.26,.26]){
        rod(new V(x,1.86,0),new V(x,1.48,0),.008,0xd3984e);
        rod(new V(x,1.37,0),new V(x,1.5,0),.118,0xd69848,.048);
        node(x,1.33,0,.036,0x543737);
      }
      for(let i=0;i<8;i++)add(new T.BoxGeometry(.15,.083,.067).translate(.08*sin(i*.5),2.14-i*.082,.071),i%3?0xb7311d:0xf4b651);
      break;
    case 'fence':
      for(let i=0;i<9;i++){
        const x=i*.31-1.24;
        rod(new V(x,-.34,0),new V(x,1.4+.15*sin(i),.07),.104,0x865939,.061);
      }
      for(const y of [.38,.46,1.08,1.16])rod(new V(-1.37,y,.08),new V(1.37,y,.08),.035,0xba7648);
      break;
    case 'tent':
      for(const s of [-1,1]){
        for(const d of [-1,1])rod(new V(1.65*s,-.35,1.48*d),new V(-.18*s,2.39,1.48*d),.061,0x6a3821);
        for(let i=0;i<14;i++){
          add(new T.BoxGeometry(2.76,.067,.251).rotateZ(-s*.885).translate(.86*s,1.13,(i-6.5)*.247),i===1||i===12?0x992818:i%2?0xb68454:0xc49362);
        }
      }
      rod(new V(0,2.23,-1.83),new V(0,2.23,1.83),.077,0x422618);
      break;
    case 'wisp':
      // A suspended mask of white limestone. The branching silhouette and trailing strands
      // are a fabrication for this story and intentionally do not match a ritual object.
      add(new T.OctahedronGeometry(.33,1).scale(.76,1.76,.51),0x8ce5da);
      for(const s of [-1,1]){
        node(s*.096,.07,.139,.047,0xf9e194);
        for(let j=0;j<5;j++){
          const a=new V(s*(.12+j*.13),.32+j*j*.031,0),b=new V(s*(.25+j*.13),.32+(j+1)**2*.031,0);
          rod(a,b,.037-j*.005,0xc2fff3,.03-j*.005,5);
          rod(a,a.clone().add(new V(s*.019,.27,-.03)),.026,0x88cabe,.002,5);
        }
        for(let i=0;i<5;i++)rod(new V(.06*s*i,-.13,0),new V(.13*s*i,-1+.24*sin(i*4),-.52),.039,0x53b4ba,.001);
      }
  }
  const geom=mergeGeometries(parts);
  for(const g of parts)g.dispose();
  return geom;
}
export function settlement(w:World,c:Camp,hero:Person){
  const stage=new T.Group();w.stage.add(stage);
  const resources=new Map<Resource,T.InstancedMesh>();
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.91,side:T.DoubleSide});
  const transform=new T.Object3D();
  for(const k of raw){
    const m=new T.InstancedMesh(shape(k),material,c.loot.length);
    m.castShadow=m.receiveShadow=true;m.frustumCulled=false;stage.add(m);resources.set(k,m);
  }
  const plans={tent:shape('tent'),hearth:shape('hearth'),fence:shape('fence'),totem:shape('totem')};
  const preview=new T.Mesh(plans.fence,new T.MeshBasicMaterial({color:0x8bedb2,transparent:true,opacity:.54,depthWrite:false}));
  preview.visible=false;stage.add(preview);
  const built=new Map<Build,T.Mesh>();
  const spirit=shape('wisp');
  const ghosts=Array.from({length:6},()=>{
    const m=new T.Mesh(spirit,new T.MeshBasicMaterial({transparent:true,vertexColors:true,depthWrite:false,blending:T.AdditiveBlending}));
    stage.add(m);return m;
  });
  const spark=new T.ConeGeometry(.148,.56,7),ember=new T.MeshBasicMaterial({color:0xff8b31});
  const flames=new T.InstancedMesh(spark,ember,80*6);flames.frustumCulled=false;stage.add(flames);
  const torch=new T.Group();torch.add(pole(new V(0,-.25,0),new V(0,.46,0),.027,wood(0x54331b)),
    pole(new V(0,.32,0),new V(0,.51,0),.057,wood(0x351a10)));
  stage.add(torch);
  const light=new T.PointLight(0xff9a48,0,8,1.7);stage.add(light);
  const around=(a:Point,p:Point,yaw:number)=>{
    const x=p.x-a.x,z=p.z-a.z;
    return {x:x*cos(yaw)-z*sin(yaw),z:z*cos(yaw)+x*sin(yaw)};
  };
  function free(p:Point){
    return c.buildings.every(a=>{
      const {x,z}=around(a,p,a.yaw);
      if(a.kind==='fence')return Math.abs(x)>1.61||Math.abs(z)>.42;
      if(a.kind==='tent')return Math.abs(x)<1.06||Math.abs(x)>2||Math.abs(z)>1.72;
      return distance(p,a)>(a.kind==='hearth'?.88:.42);
    });
  }
  function blueprint(kind:Structure|null,yaw:number,angle:number){
    preview.visible=!!kind;if(!kind)return null;
    const span=kind==='tent'?4:kind==='fence'?2.75:2;
    const aim={x:Math.round((hero.x+span*sin(yaw))*2)/2,z:Math.round((hero.z+span*cos(yaw))*2)/2};
    const p=kind==='fence'?snapFence(aim,angle,c.buildings):aim;
    const plot={kind,...p,yaw:angle};
    const v=position(w.h,p);
    preview.position.copy(v);preview.geometry=plans[kind];preview.rotation.y=angle;
    const ok=distance(p,places.store)<82&&c.buildings.length<80&&
      !c.buildings.some(b=>overlap(plot,b))&&
      !Object.values(w.cast).some(a=>!a.hidden&&overlap(plot,{kind:'hearth',yaw:0,x:a.x,z:a.z}))&&
      supports(plot,q=>w.fort.free(q)&&Math.abs(w.h(q.x,q.z)-v.y)<.34);
    preview.material.color.set(ok?0x87ffac:0xf35232);
    return {ok,p,joined:p!==aim};
  }
  let last=-1;
  function tick(t:number){
    if(last<0||c.time-last>.25||c.free){
      last=c.time;for(const m of resources.values())m.count=0;
      for(const [i,p] of c.loot.entries()){
        if(p.ready>c.time||distance(hero,p)>38||!w.fort.free(p)||!free(p))continue;
        const m=resources.get(p.kind)!;
        transform.position.copy(position(w.h,p,.028));transform.rotation.set(0,i*7,0);transform.scale.setScalar(1);transform.updateMatrix();
        m.setMatrixAt(m.count++,transform.matrix);
      }
      for(const m of resources.values())m.instanceMatrix.needsUpdate=true;
    }
    for(const [b,m] of built)if(!c.buildings.includes(b)){stage.remove(m);built.delete(b)}
    for(const b of c.buildings)if(!built.has(b)){
      const m=new T.Mesh(plans[b.kind],material);
      m.position.copy(position(w.h,b));m.rotation.y=b.yaw;m.castShadow=m.receiveShadow=true;stage.add(m);built.set(b,m);
    }
    flames.count=0;
    function fire(v:T.Vector3,s:number,count:number){
      for(let i=0;i<count;i++){
        transform.position.copy(v).add(new V(.21*sin(i),.31+.13*sin(9*t+i),.21*cos(i)).multiplyScalar(s));
        transform.rotation.set(.13*sin(t*5+i),i*3,.28*cos(t*4+i));transform.scale.set(s,s*(1+.45*sin(t*8+i)),s);
        transform.updateMatrix();flames.setMatrixAt(flames.count++,transform.matrix);
      }
    }
    for(const f of c.fire)fire(position(w.h,f,.27),1.14,5);
    torch.visible=c.light>0;
    const near=closest(hero,c.fire,10);
    light.intensity=0;
    if(near){light.position.copy(position(w.h,near,1.1));light.intensity=13+sin(t*7)}
    if(torch.visible){
      torch.position.copy(grip(hero,true));
      light.position.copy(torch.position).add(new V(0,.58,0));light.intensity=15;
      fire(light.position,.48,4);
    }
    flames.instanceMatrix.needsUpdate=true;
    ghosts.forEach((m,i)=>{
      const g=c.ghosts[i];m.visible=!!g;if(!g)return;
      m.position.copy(position(w.h,g,1.42+.21*sin(t*3+i)+g.fade));
      m.rotation.set(.12*cos(t*3),Math.atan2(hero.x-g.x,hero.z-g.z),.15*sin(2*t+i));
      m.scale.setScalar(g.stun>0?.74:1);
      m.material.opacity=min(.84,g.age*.55)*max(0,1-1.3*g.fade);
    });
  }
  function dispose(){
    w.stage.remove(stage);
    const owned=new Set<T.Material|T.BufferGeometry>();
    stage.traverse(o=>{if(o instanceof T.Mesh){owned.add(o.geometry);owned.add(o.material);if(o instanceof T.InstancedMesh)o.dispose()}});
    for(const g of Object.values(plans))owned.add(g);
    for(const obj of owned)obj.dispose();
  }
  return {stage,free,blueprint,tick,dispose};
}
