import {resident,slot,upload} from './batches.ts';
import * as T from 'three/webgpu';
import { attribute, normalWorld, positionGeometry, positionLocal, vec3 } from 'three/tsl';
import { edged,turn,widen } from './edge.ts';
import { plots, settle, species } from './plots.ts';
import { fineWeight } from '../valley.ts';
import { tide } from '../years/index.ts';
import { colony,names } from './colony.ts';
import { contactGrid } from './grid.ts';
import { floorAt,level } from './bed.ts';
import type { Optics } from './light.ts';

// One population, independently hashed per clump. Distance chooses a
// representation, never a new species or orientation.
export function garden(scene:T.Scene,o:Optics,phone:boolean,ground=contactGrid(phone,floorAt)){
  const material=new T.MeshBasicNodeMaterial({side:T.DoubleSide});
  const p=positionLocal,flex=attribute<'float'>('bend','float');
  const wave=p.x.mul(.52).add(p.z.mul(.27)).add(o.state.y.mul(.7)).sin();
  material.positionNode=widen().add(vec3(wave.mul(.134),0,wave.mul(.051)).mul(flex));
  const pigment=attribute<'vec4'>('color','vec4');
  const foot=positionGeometry.y.mul(3.4).clamp(0,1).mul(.44).add(.56);
  material.colorNode=o.lit(normalWorld,pigment.rgb.mul(foot),pigment.a);
  const batches=Array.from({length:3},(_,l)=>names.map((name,k)=>{
    const n=l===0?(phone?36:80):l===1?(phone?88:220):
      (phone?[392,312,271,394,150,174,48,150]:[984,795,680,1010,356,412,96,357])[k];
    const m=new T.InstancedMesh(edged(colony(k,l),n),material,n);
    resident(m);
    m.name=name;m.frustumCulled=false;m.visible=false;m.count=0;
    scene.add(m);return m;
  }));
  const all=batches.flat(),reach=phone?39:47;
  const nearby=plots(phone,reach);
  const last=new T.Vector3(Infinity,0,0);
  const normal=new T.Vector3(),up=new T.Vector3(0,1,0),q=new T.Quaternion(),yaw=new T.Quaternion();
  const matrix=new T.Matrix4(),pos=new T.Vector3(),size=new T.Vector3();
  let stamp=-1;
  return (eye:T.Vector3)=>{
    if(!tide || eye.y>level() || eye.y<92){
      if(last.x!==Infinity){for(const m of all)m.visible=false;last.x=Infinity;}
      return;
    }
    ground.reset(eye);
    if(last.distanceToSquared(eye)<.64 && stamp===ground.version)return;
    last.copy(eye);stamp=ground.version;
    for(const m of all)m.count=0;
    ground.shade.array.fill(0);
    const fixed=tide===1 && fineWeight===1;
    for(const p of nearby(eye.x,eye.z)){
      const {x,z}=p,d=(x-eye.x)**2+(z-eye.z)**2;
      if(d>=p.limit || d>reach*reach)continue;
      const y=ground.at(x,z,fixed?undefined:normal),dist=d+(y-eye.y)**2;
      if(dist>=reach*reach)continue;
      if(fixed){
        settle(p);
        normal.set(p.nx,1,p.nz).normalize();
      }
      const h=fixed?p.height:y,depth=level()-h;
      if(depth<.92 || depth>164 || h<112)continue;
      if(p.tolerance>1-T.MathUtils.smoothstep(depth,22,180)*.9)continue;
      const k=species(p,normal.y,normal.x);
      const l=dist<(phone?8.5:20)?0:dist<(phone?46:116)?1:2;
      const m=batches[l][k];
      const i=slot(m.instanceMatrix.array,m.count,eye,x,z);
      if(i<0)continue;
      if(i===m.count)m.count++;
      const rim=1-T.MathUtils.smoothstep(dist,reach*reach*.61,reach*reach);
      const taper=1-T.MathUtils.smoothstep(d,p.start,p.limit);
      const scale=p.scale*(k===4?.92:1)*Math.max(.001,rim*taper);
      ground.shadow(x,z,scale*(k===7||k===1?.64:k===4?.23:.43),k===3?.31:.56);
      if(k===3)normal.lerp(up,.65).normalize();
      q.setFromUnitVectors(up,normal).multiply(yaw.setFromAxisAngle(up,p.yaw));
      pos.set(x,y,z);
      matrix.compose(pos,q,size.set(scale,scale*p.stretch,scale));
      turn(m,i,q,Math.min(size.x,size.y));
      m.setMatrixAt(i,matrix);
    }
    for(const m of all){
      m.visible=m.count>0;
      if(m.visible){
        upload(m.geometry.getAttribute('turn') as T.BufferAttribute,m.count);
        upload(m.instanceMatrix,m.count);
      }
    }
  };
}
