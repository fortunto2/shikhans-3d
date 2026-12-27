import * as T from 'three/webgpu';
import { mulberry32 } from '../noise.ts';
import { SALT } from '../seed.ts';
import { hill } from '../hill.ts';
import { heightAt, kindAt, roadDistance } from '../valley.ts';
import { nearStairs } from '../stair/way.ts';
import { inQuarry } from '../ground/quarry.ts';
import { proportions } from '../ground/stones.ts';
import { reserved } from './mask.ts';

type Rock={body:number,x:number,y:number,z:number,size:number,yaw:number,tilt:number,reach:number,tall:number,deep:number,roll:number};
// Angular bodies of ground/fracture.ts. On the photographs of 2011 and 2012 the ribs are one pale mass split by joints into blocks that sit
// in it; loose rounded stones on them there are none. (Two worn slabs one over the other on every rib read as sandwiches: Rustam, 26 Dec 2026.)
const BODIES=[8,10,0,2,3,1,6], ANGULAR=5;
const up=new T.Vector3(0,1,0);

// Cache 16 by 16 geological samples. Adjoining views reuse every
// accepted head and its complete downslope fan, even across tile edges.
const span=16*6.5;
function tile(i:number,j:number) {
  const [ox,oz]=hill.at;
  const out:Rock[]=[];
  const slope=(x:number,z:number)=>[(heightAt(x+3,z)-heightAt(x-3,z))/6,(heightAt(x,z+3)-heightAt(x,z-3))/6];
  for(let b=16*j;b<16*j+16;b++) for(let a=16*i;a<16*i+16;a++) {
    const rand=mulberry32(Math.imul(a,73856093)^Math.imul(b,19349663)^SALT^3091);
    const x=(a+.8*rand()-.4)*6.5-ox,z=(b+.8*rand()-.4)*6.5-oz;
    if(rand()>.32 || inQuarry(x,z)) continue;
    const kind=kindAt(x,z);
    if(kind!==1 && kind!==2) continue;
    const [gx,gz]=slope(x,z),s=Math.hypot(gx,gz);
    if(s<.34 || roadDistance(x,z)<3 || nearStairs(x+ox,z+oz) || reserved(x+ox,z+oz)) continue;
    const dx=gx/s,dz=gz/s,y=heightAt(x,z);
    // Cross-slope convexity separates a rib from the adjoining chute.
    const bulge=y-.5*(heightAt(x-8*dz,z+8*dx)+heightAt(x+8*dz,z-8*dx));
    if(bulge<.22 || rand()>Math.min(.72,(bulge-.1)*.75)*(kind===2?1:.13)) continue;
    // (one to three metres, as counted on the photograph of 2012 from (-703, -331): heads of 8 m read as boulders set on the hill)
    const size=Math.min(3.8,1.1+rand()**1.6*1.9+Math.min(.8,bulge*.5));
    const yaw=Math.atan2(-dx,-dz)+(rand()-.5)*.56;
    const form=mulberry32(Math.imul(a,92821)^Math.imul(b,68917)^SALT), pick=()=>Math.floor(form()*ANGULAR);
    // the face it sits in: turned with the slope and sunk to a third
    const lie=Math.atan(s), head=proportions(form,true), skew=(form()-.5)*1.1;
    rand();
    out.push({...head,body:pick(),x,y:y-size*(.16+.16*form()),z,size,yaw:yaw+skew,tilt:lie*(.75+.35*form()),reach:445});
    // The rib round it is broken into blocks of the same rock, close together, most of them half sunk.
    for(let k=0;k<7;k++) {
      const off=(form()-.5)*7,along=(form()-.5)*8,u=x-dx*along-dz*off,v=z-dz*along+dx*off,m=.5+form()**2*1.9;
      if(roadDistance(u,v)<2 || nearStairs(u+ox,v+oz) || reserved(u+ox,v+oz) || kindAt(u,v)===4) continue;
      out.push({...proportions(form,true),body:pick(),x:u,y:heightAt(u,v)-m*(.12+.2*form()),z:v,size:m,
        yaw:yaw+(form()-.5)*2.4,tilt:lie*(.5+.7*form()),reach:200+m*110});
    }
    // Broken shoulders stay fused to the bed below the head.
    const ledge=size*.41;
    if(form()<.55) out.push({...proportions(form,true),body:pick(),x:x-dx*ledge,y:heightAt(x-dx*ledge,z-dz*ledge)-size*.1,z:z-dz*ledge,size:size*(.35+.4*form()),
      yaw:yaw+form()*3,tilt:lie*(.6+.5*form()),reach:397});
    const chips=mulberry32(Math.imul(a,49531)^Math.imul(b,73191)^SALT);
    const count=4+Math.floor(rand()*6), run=8+rand()*12;
    for(let k=0;k<count;k++) {
      const t=k/count, fall=2+t*run, side=(rand()-.5)*(2+t*6);
      const u=x-fall*dx-dz*side,v=z-fall*dz+dx*side;
      if(roadDistance(u,v)<2 || nearStairs(u+ox,v+oz) || reserved(u+ox,v+oz) || kindAt(u,v)===4) continue;
      const scale=(.38+rand()**2*2.15)*(1-.69*t);
      const loose=5+Math.floor(rand()*2);
      out.push({...proportions(form,false),body:form()<.6?pick():loose,x:u,y:heightAt(u,v)-scale*.055,z:v,size:scale,
        yaw:yaw+rand()*2,tilt:(rand()-.5)*1.4,reach:52+scale*14});
      // Gravel follows the axis of the slide, with coarser loose
      // blocks spilling well past either side of the central tongue.
      for(let j=0;j<3;j++) {
        const roll=fall+chips()*2.5,offset=(chips()-.5)*(1.5+3*t)+side*.32;
        const q=x-roll*dx-dz*offset,p=z-roll*dz+dx*offset;
        if(nearStairs(q+ox,p+oz) || roadDistance(q,p)<1.5 || reserved(q+ox,p+oz)) continue;
        const chip=(.18+chips()*.61)*(1-.58*t);
        out.push({tall:1,deep:1,roll:0,body:6,x:q,z:p,y:heightAt(q,p)-chip*.04,size:chip,
          yaw:yaw+chips()-.5,tilt:Math.min(.73,s*.68)+chips()*.42-.21,reach:42});
      }
    }
  }
  return out;
}

// A fixed geological grid in Toratau coordinates. Reuse the renderer’s
// own fractured bodies, including offsets, and the exact limestone shader.
export function limestone(scene:T.Scene) {
  const cache=new Map<number,Rock[]>();
  let close:Rock[]=[];
  function gather(eye:T.Vector3) {
    close=[];
    const source=scene.getObjectByName('stones');
    const group=new T.Group();
    group.name='Limestone ribs';
    if(!source?.visible) return group; // (hidden until its shader is ready: borrowed earlier it stopped the first frame)
    const bodies=BODIES, sets:Rock[][]=bodies.map(()=>[]);
    const ox=hill.at[0],oz=hill.at[1];
    const cx=Math.round((eye.x+ox)/32)*32-ox,cz=Math.round((eye.z+oz)/32)*32-oz;
    const ci=Math.floor((cx+ox)/span), cj=Math.floor((cz+oz)/span);
    if(cache.size>420) cache.clear();
    for(let j=cj-5;j<=cj+5;j++) for(let i=ci-5;i<=ci+5;i++) {
      const x=(i+.5)*span-ox,z=(j+.5)*span-oz;
      if((x-cx)**2+(z-cz)**2 > 550**2) continue;
      const id=i+j*8192;
      let rocks=cache.get(id);
      if(!rocks) cache.set(id,rocks=tile(i,j));
      for(const r of rocks) {
        const d=(r.x-cx)**2+(r.z-cz)**2;
        if(d<(r.reach+25)**2) sets[r.body].push(r);
        if(d<31**2 && r.size>.7) close.push(r);
      }
    }
    sets.forEach((records,k)=>{
      const original=source.children[bodies[k]];
      if(!records.length || !(original instanceof T.Mesh)) return;
      const g=new T.InstancedBufferGeometry(), place:number[]=[], turn:number[]=[], spread:number[]=[];
      for(const key of ['position','offset','facing']) {
        const attr=original.geometry.getAttribute(key);
        if(attr) g.setAttribute(key,attr.clone());
      }
      g.setIndex(original.geometry.index!.clone());
      for(const r of records) {
        place.push(r.x,r.y,r.z,r.size);
        const q=new T.Quaternion().setFromAxisAngle(up,r.yaw)
          .multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),r.tilt))
          .multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),r.roll));
        turn.push(...q.toArray());
        spread.push(r.reach,0,r.tall,r.deep);
      }
      for(const [key,values,n] of [['place',place,4],['turn',turn,4],['spread',spread,4]] as const)
        g.setAttribute(key,new T.InstancedBufferAttribute(new Float32Array(values),n));
      g.instanceCount=records.length;
      const mesh=new T.Mesh(g,original.material);
      const bounds=new T.Box3();
      for(const {x,y,z} of records) bounds.expandByPoint(new T.Vector3(x,y,z));
      g.boundingSphere=bounds.expandByScalar(8).getBoundingSphere(new T.Sphere());
      mesh.receiveShadow=mesh.castShadow=true;
      mesh.layers.enable(1);
      group.add(mesh);
    });
    return group;
  }

  // Match the approximate rounded support used by stones.standAt.
  function stand(x:number,z:number,y:number) {
    for(const r of close) {
      const d=((x-r.x)**2+(z-r.z)**2)/(.42*r.size)**2;
      if(d<1) y=Math.max(y,r.y+.31*r.size*Math.sqrt(1-d));
    }
    return y;
  }
  return {gather,stand,reset:()=>cache.clear()};
}
