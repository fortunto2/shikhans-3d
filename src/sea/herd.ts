import * as T from 'three/webgpu';
import {sunPath} from '../sky/hours.ts';
import {resident} from './batches.ts';
import {pixelRadius} from './edge.ts';
import {attribute,cameraWorldMatrix,mix,vec4,normalLocal,normalWorld,positionGeometry,positionLocal,vec3} from 'three/tsl';
import {actor,random} from '../life/habitat.ts';
import {slope} from '../life/motion.ts';
import {heightAt} from '../valley.ts';
import {HILLS} from '../hill.ts';
import {centre,closest} from '../survey.ts';
import {bank} from '../river/course.ts';
import {family,mammoth,saiga} from './beasts.ts';
import {cos,sin,tau} from './form.ts';
import type {Optics} from './light.ts';

// Clear crossings from the four entries, in the starting hill's frame.
// Each route leaves room for the 38 m arc and both flanks of the herd.
const crossings={
  toratau:[-66,48],shakhtau:HILLS.shakhtau.spawn.x< -300?[-18,48]:[19,57],
  kushtau:[93,51],yuraktau:[-101,48]
};
export function crossing(eye:T.Vector3){
  const key=closest(eye.z),q=centre(key),s=HILLS[key].spawn;
  const x=q.x+s.x,z=q.z+s.z;
  if(Math.hypot(eye.x-x,eye.z-z)>5)return;
  const [yaw,range]=crossings[key];
  return {x,z,heading:yaw*Math.PI/180,range};
}

// Follow a wide arc across the valley. Choose the site once on arrival,
// favouring a gentle route visible over the intervening ridges.
function site(eye:T.Vector3,yaw:number){
  let best=Infinity,heading=yaw,range=500;
  for(const angle of [0,.26,-.26,.48,-.48,.85,-.85,1.4,-1.4,2.3,-2.3,3.14]){
    const h=yaw+angle,dx=-sin(h),dz=-cos(h);
    for(const r of (eye.y<100?[46,53,59]:[455,545,635])){
      const x=eye.x+dx*r,z=eye.z+dz*r,y=heightAt(x,z);
      let cost=4*Math.abs(angle)+.023*y+Math.abs(slope(x,z,h,12))*8;
      if((bank(x,z)?.d??100)<10)cost+=18;
      for(let i=1;i<20;i++){
        const f=i/20;
        const obstruction=heightAt(eye.x+dx*r*f,eye.z+dz*r*f)-(eye.y*(1-f)+(y+2)*f);
        if(obstruction>0)cost+=2+obstruction*.1;
      }
      if(cost<best){best=cost;heading=h;range=r;}
    }
  }
  return {heading,range};
}

export function herd(scene:T.Scene,o:Optics,ground:(x:number,z:number)=>number){
  const material=new T.MeshBasicNodeMaterial({side:T.DoubleSide});
  const stride=attribute<'vec4'>('stride','vec4'),leg=attribute<'float'>('bend','float');
  // The planted foot spends 60% of the stride moving against the
  // body at walking speed. The swing joins it with matching velocity.
  const index=leg.floor().mod(4);
  const feet=['foot0','foot1','foot2','foot3'];
  const [a,b,c,d]=feet.map(k=>attribute<'vec3'>(k,'vec3'));
  const offset=index.lessThan(2).select(index.equal(0).select(a,b),index.equal(2).select(c,d));
  const trunk=leg.greaterThanEqual(8),weight=trunk.select(0,leg.fract().div(.999));
  const locks=leg.greaterThanEqual(9);
  const gust=positionGeometry.x.mul(2.4).add(stride.z).add(o.state.y.mul(1.47)).sin();
  const swing=locks.select(gust.mul(.034).mul(leg.fract()),stride.z.sin().mul(.16));
  const sway=trunk.select(swing.mul(leg.fract()),0).mul(stride.w);
  const bob=stride.z.mul(2).sin().mul(.011).mul(stride.w).mul(weight.oneMinus());
  // Widen only the lower leg horizontally. Cap at the body's own
  // silhouette once even the entire saiga is smaller than two pixels.
  const radius=leg.lessThan(4).select(.09,.021).mul(stride.w);
  const spread=pixelRadius().sub(radius).clamp(0,stride.w.mul(.105)).mul(weight.mul(2).min(1));
  material.positionNode=positionLocal.add(offset.mul(weight))
    .add(vec3(stride.y.mul(sway).negate(),bob,stride.x.mul(sway)))
    .add(normalLocal.mul(vec3(spread,0,spread)));
  const coat=attribute<'vec4'>('color','vec4').rgb;
  const tone=stride.w.mul(19).sin().mul(.21).mul(coat.r.mul(2).oneMinus().max(0));
  // Snow returns diffuse light to the underside. Flatten the colour
  // contrast in the shade and preserve the warmer sunlit ridge.
  const lit=o.lit(normalWorld,coat.mul(tone.add(1)));
  const sun=sunPath.mul(vec3(1,.45,1)).normalize();
  const indirect=normalWorld.dot(sun).mul(-1.45).add(1).clamp(0,1);
  const wool=coat.r.mul(-4).add(1.71).clamp(0,1);
  const bounce=positionGeometry.y.mul(-.39).add(1.07).clamp(0,1).mul(o.state.w);
  const ash=mix(lit,vec3(lit.dot(vec3(.29,.55,.16))),indirect.mul(.82));
  const soft=ash.mul(.77).add(vec3(.017,.018,.02).mul(bounce));
  material.colorNode=mix(lit,soft,wool);
  const rng=random(2754);
  const batch=(name:string,g:T.BufferGeometry,n:number)=>{
    // One 64-byte record per animal. The four static mesh buffers
    // leave room for this single streaming buffer even on an eight-slot GPU.
    const pose=new T.InstancedInterleavedBuffer(new Float32Array(16*n),16);
    g.setAttribute('stride',new T.InterleavedBufferAttribute(pose,4,0));
    feet.forEach((key,j)=>g.setAttribute(key,new T.InterleavedBufferAttribute(pose,3,4+3*j)));
    const m=new T.InstancedMesh(g,material,n);
    m.name=name;m.frustumCulled=false;scene.add(m);return m;
  };
  const adults=batch('Mammoths',mammoth(false),family.length-1),young=batch('Calves',mammoth(true),1);
  const antelope=batch('Saiga',saiga(),13);
  // Condensation and a short puff of powder share soft, camera-facing
  // quads. Their centres travel with the air after release.
  const mist=new T.MeshBasicNodeMaterial({color:0xe1edff,depthWrite:false,transparent:true});
  const local=positionGeometry.xy;
  // Billboard in the vertex stage. The instance only supplies size
  // and position, so a camera turn costs no mist matrix rebuild.
  const centre=attribute<'vec4'>('plume','vec4');
  const shape=vec3(local.x.mul(centre.w),local.y.mul(centre.w).mul(.61),0);
  mist.positionNode=centre.xyz.add(cameraWorldMatrix.mul(vec4(shape,0)).xyz);
  const falloff=local.dot(local).mul(4).oneMinus().max(0);
  const eddy=local.y.mul(17).add(o.state.y.mul(3)).sin().mul(local.x.mul(11).sin());
  mist.opacityNode=falloff.mul(falloff).mul(attribute<'float'>('opacity','float'))
    .mul(eddy.mul(.24).add(.82)).mul(o.state.w.mul(.82).add(.18));
  const breath=new T.InstancedMesh(new T.PlaneGeometry(),mist,family.length*9);
  const opacity=new T.InstancedBufferAttribute(new Float32Array(breath.count),1);
  const plumes=new T.InstancedBufferAttribute(new Float32Array(breath.count*4),4);
  breath.geometry.setAttribute('plume',plumes);
  breath.geometry.setAttribute('opacity',opacity);
  const marks=new T.InstancedMesh(new T.SphereGeometry(1,7,3),new T.MeshBasicNodeMaterial({color:0x716451}),family.length*12);
  const shade=new T.InstancedMesh(new T.SphereGeometry(1,9,4),new T.MeshBasicNodeMaterial({
    color:0x243344,transparent:true,opacity:.34,depthWrite:false}),adults.count+young.count+antelope.count);
  breath.name='Breath';marks.name='Tracks';shade.name='Contact';
  breath.frustumCulled=marks.frustumCulled=shade.frustumCulled=false;
  scene.add(breath,marks,shade);
  const groups=[adults,young,antelope];
  const moving=[...groups,breath,marks,shade];
  for(const m of moving)resident(m);
  const entries=groups.flatMap(m=>Array.from({length:m.count},(_,i)=>{
    const calf=m===young,small=m===antelope;
    const [side,depth]=small?[(i-6)*7,sin(i*2.2)*9+rng()*3]:family[calf?family.length-1:i];
    const a=actor(m.name,side,depth,0,rng()*tau,(calf?.485:small?.89:.84)+rng()*(calf?.055:small?.15:.255));
    return {a,m,i,small};
  }));
  const foot=new T.Vector3();
  const stamp=new T.Matrix4();
  let clouds=0;
  function puff(x:number,y:number,z:number,w:number,density:number){
    plumes.setXYZW(clouds,x,y,z,w);
    opacity.setX(clouds++,density);
  }
  const start=new T.Vector3(Infinity,0,0),matrix=new T.Matrix4(),turn=new T.Matrix4(),scale=new T.Vector3();
  const steps=new Int32Array(family.length*4);
  let heading=0,range=0,began=0;
  let familyTime=-Infinity,saigaTime=-Infinity;
  // One support envelope per route, including the outer lanes,
  // swing and prints. Only these two rectangles need advance sampling.
  const routes=[{x:0,z:0,r:48},{x:0,z:0,r:78}];
  function locate(eye:T.Vector3,yaw:number,time:number,arrived:boolean){
    if(!arrived && Math.hypot(eye.x-start.x,eye.z-start.z)<=840)return false;
    const entry=crossing(eye);
    ({heading,range}=entry??site(eye,yaw));
    start.set(entry?.x??eye.x,eye.y,entry?.z??eye.z);began=time;
    for(const [i,route] of routes.entries()){
      const d=i?786+62:range+38;
      route.x=start.x-d*sin(heading);route.z=start.z-d*cos(heading);
    }
    return true;
  }
  function walk(eye:T.Vector3,yaw:number,time:number,arrived=false,changed=true){
    if(locate(eye,yaw,time,arrived))changed=true;
    // Stagger the distant saiga between family poses. At 30 Hz or
    // slower update both on the same tick. Never reuse stale support.
    const both=changed || arrived || time<familyTime || time<saigaTime;
    const familyDue=both || time-familyTime>=1/30-1e-6;
    const saigaDue=both || time-saigaTime>=(familyDue?1/20:1/30)-1e-6;
    if(!familyDue && !saigaDue)return;
    if(both)steps.fill(-1);
    if(familyDue)familyTime=time;
    if(saigaDue)saigaTime=time;
    clouds=0;let prints=0,shadows=familyDue?0:family.length,moved=false;
    for(const {a,m,i,small} of entries){
      if(small?!saigaDue:!familyDue)continue;
      const d=small?786:range,speed=small?1.04:.69;
      // Preserve spacing through the turn. Each animal follows its own
      // lane at the same angular speed. Foot timing follows arc length.
      const t=time-began,radius=small?62:38,lane=radius-a.hz;
      const arc=speed*t/radius+a.hx/lane,side=lane*sin(arc),far=d+radius-lane*cos(arc);
      a.x=start.x+side*cos(heading)-far*sin(heading);
      a.z=start.z-side*sin(heading)-far*cos(heading);
      a.yaw=-heading-arc;a.travel=speed*t*lane/radius;
      const dx=cos(a.yaw),dz=sin(a.yaw),s=a.size,y=ground(a.x,a.z);
      const r=small?.34:1;
      const pitch=Math.atan((ground(a.x+dx*r,a.z+dz*r)-ground(a.x-dx*r,a.z-dz*r))/(2*r));
      const stride=(small?1.08:2.18)*s,cycle=tau*a.travel/stride+a.phase,phase=cycle%tau;
      matrix.makeRotationY(-a.yaw).multiply(turn.makeRotationZ(pitch)).scale(scale.setScalar(s));
      m.setMatrixAt(i,matrix.setPosition(a.x,y,a.z));
      m.geometry.getAttribute('stride').setXYZW(i,dx,dz,phase,stride);
      // Evaluate the arc at the middle of the planted step. Even on
      // the inside of a turn the foot and its print share one position.
      const {x:cx,z:cz}=routes[small?1:0];
      for(let j=0;j<4;j++){
        const f=j%2?1:-1,side=j<2?-1:1;
        const angle=phase+(small?(f===side?0:2):j)*Math.PI/2;
        const u=angle/tau%1,w=Math.max(0,(u-.6)*2.5);
        const along=f*(small?.34:.98)+(f<0?-.09:0),across=side*(small?.104:.43);
        foot.set(along,0,across).applyMatrix4(matrix);
        const stand=arc+(.3-u)*stride/lane;
        const reach=stand+w*w*(3-2*w)*stride/lane;
        const lift=1.52*w*w*(1-w)**2*stride;
        const path=lane+across*s;
        const sn=sin(heading+reach),cs=cos(heading+reach);
        const X=cx+sn*path+cs*along*s;
        const Z=cz+cs*path-sn*along*s;
        const h=ground(X,Z);
        m.geometry.getAttribute(feet[j]).setXYZ(i,X-foot.x,h+lift-foot.y,Z-foot.z);
        if(small)continue;
        const k=prints/3,stepIndex=Math.floor(cycle/tau+j*.25);
        if(steps[k]!==stepIndex){
          steps[k]=stepIndex;moved=true;
          for(let back=0;back<3;back++){
            const step=heading+stand-back*stride/lane;
            const sn=sin(step),cs=cos(step);
            const x=cx+sn*path+cs*along*s,z=cz+cs*path-sn*along*s;
            marks.setMatrixAt(prints+back,stamp.makeScale(.27*s,.036*s,.243*s).setPosition(x,ground(x,z)+.008,z));
          }
        }
        const age=w,r=(.29+.84*age)*s,cloud=sin(age*Math.PI);
        const src=marks.instanceMatrix.array,offset=prints*16+12;
        puff(src[offset]+.49*age-dx*.23,src[offset+1]-.008+(.13+.51*cloud)*s,src[offset+2]+.08*age-dz*.23,
          r*1.7,.67*cloud*cloud);
        prints+=3;
      }
      if(!small){
        foot.set(2.84,m===young?.99:.66,.12).applyMatrix4(matrix);
        for(let j=0;j<5;j++){
          const u=(time*.29+a.phase+j*.072)%1,r=s*(.27+1.31*u);
          const offset=(sin(phase-u*5)*.19+sin(j*2.4)*u*.23)*s;
          puff(foot.x+1.84*u+dx*(.19-u)-dz*offset,foot.y+s*(u*2.31+.12*sin(j*5)),
            foot.z+.2*u+dz*(.19-u)+dx*offset,r*1.61,.31*sin(u*Math.PI)**2);
        }
      }
      if(!small)o.bodies[m===young?adults.count:i].set(a.x,y,a.z,s);
      const footprint=small?.31:1;
      shade.setMatrixAt(shadows++,matrix.scale(scale.set(1.82*footprint,.091,.85*footprint)).setPosition(a.x,y+.014,a.z));
    }
    if(familyDue)opacity.needsUpdate=plumes.needsUpdate=true;
    for(const m of groups){
      if(m===antelope?!saigaDue:!familyDue)continue;
      m.geometry.getAttribute('stride').needsUpdate=true;
      m.instanceMatrix.needsUpdate=true;
    }
    const first=familyDue?0:family.length;
    shade.instanceMatrix.clearUpdateRanges();
    shade.instanceMatrix.addUpdateRange(first*16,(shadows-first)*16);
    shade.instanceMatrix.needsUpdate=true;
    if(moved)marks.instanceMatrix.needsUpdate=true;
  }
  return Object.assign(walk,{locate,routes});
}
