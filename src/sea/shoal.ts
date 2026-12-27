import * as T from 'three/webgpu';
import { attribute, normalWorld, positionGeometry, positionLocal, vec3 } from 'three/tsl';
import {mulberry32} from '../noise.ts';
import {SALT} from '../seed.ts';
import {floorAt,level} from './bed.ts';
import {swimmer,shell} from './swimmers.ts';
import {sin,cos,tau} from './form.ts';
import type {Optics} from './light.ts';

export function shoal(scene:T.Scene,o:Optics,phone:boolean){
  const mat=new T.MeshBasicNodeMaterial({side:T.DoubleSide});
  const fin=attribute<'vec4'>('fin','vec4');
  const x=positionGeometry.x;
  const kick=x.mul(7).add(fin.z).add(o.state.y.mul(fin.w)).sin().mul(x.negate().add(.38).max(0).pow(2));
  mat.positionNode=positionLocal.add(vec3(fin.x,0,fin.y).mul(kick));
  mat.colorNode=o.lit(normalWorld,attribute<'vec4'>('color','vec4').rgb);
  const make=(name:string,g:T.BufferGeometry,n:number)=>{
    g.setAttribute('fin',new T.InstancedBufferAttribute(new Float32Array(n*4),4).setUsage(T.DynamicDrawUsage));
    const m=new T.InstancedMesh(g,mat,n);
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.name=name;m.frustumCulled=false;scene.add(m);return m;
  };
  const fish=make('School',swimmer(false),phone?128:248);
  const whorl=make('Whorl',swimmer(true),1);
  const ammon=make('Ammonoids',shell(false),phone?4:8),naut=make('Nautiloid',shell(true),1);
  const all=[fish,whorl,ammon,naut];
  const rng=mulberry32(SALT^42137),base=new T.Vector3(Infinity,0,0);
  const slots=Array.from({length:fish.count},()=>[rng()*tau,rng()*tau,rng(),rng(),rng()]);
  const matrix=new T.Matrix4(),size=new T.Vector3();
  let heading=0,arrived=0,gate=1,transition=false;
  const put=(m:T.InstancedMesh,i:number,x:number,y:number,z:number,a:number,r:number,phase:number,hz:number)=>{
    const bottom=floorAt(x,z)+r*.36,top=level()-r*.38;
    if(top<bottom)r=.0001; // keep the instance normal matrix invertible
    r*=gate;
    const scale=size.setScalar(r);
    matrix.makeRotationY(-a).scale(scale).setPosition(x,Math.max(bottom,Math.min(top,y)),z);
    m.setMatrixAt(i,matrix);
    m.geometry.getAttribute('fin').setXYZW(i,-sin(a)*r*.214,cos(a)*r*.214,phase,hz);
  };
  return (eye:T.Vector3,yaw:number,t:number,jumped=false)=>{
    const wet=level()>eye.y && level()-eye.y<112;
    for(const m of all)m.visible=wet;
    if(!wet){base.x=Infinity;return;}
    if(jumped || base.distanceToSquared(eye)>32**2){
      transition=!jumped && base.x!==Infinity;
      base.copy(eye);heading=yaw;arrived=t;
    }
    // Fade at the outer edge of a patch and let the next group swim in.
    gate=Math.max(.001,(1-T.MathUtils.smoothstep(base.distanceTo(eye),22,32))*(1-T.MathUtils.smoothstep(level()-eye.y,92,112)));
    if(transition)gate*=Math.max(.001,T.MathUtils.smoothstep(t-arrived,0,1.3));
    // The shoal circles a patch of water, never the camera. As the eye
    // crosses it each half of the ribbon peels away and then closes.
    // Right is (dx,dz). Forward is (dz,-dx) in the page's north
    // convention. Keep the crossing in front of the arrival view.
    const dx=cos(heading),dz=-sin(heading),phase=(t-arrived)*.21;
    for(let i=0;i<fish.count;i++){
      const [a,b,u,v,w]=slots[i],h=phase+sin(a)*u*.93,side=cos(b);
      const across=8*sin(h)+side*v*2.35,along=7+4*cos(h)+sin(b)*v*2;
      let x=base.x+dx*across+dz*along,z=base.z+dz*across-dx*along;
      let y=base.y+.5+1.8*(w-.5)+.57*sin(h*3+b*.16);
      let facing=Math.atan2(4*sin(h),8*cos(h))-heading;
      const d=Math.hypot(x-eye.x,y-eye.y,z-eye.z);
      const offset=(z-eye.z)*cos(facing)-(x-eye.x)*sin(facing);
      const push=(1-T.MathUtils.smoothstep(d,.18,4.6))*(offset<0?-1:1);
      x-=sin(facing)*2.42*push;z+=cos(facing)*2.42*push;y+=.57*push;
      facing+=.8*push;
      put(fish,i,x,y,z,facing,.14+v*.136,a,7.8+u*3);
    }
    for(const m of [ammon,naut])for(let i=0;i<m.count;i++){
      const a=m===naut?2.04:i*2.4,r=m===naut?5:3.4+i*1.35;
      const f=t*.053+a,jet=(t*.47+a)%1;
      const h=f+.19*(1-Math.exp(-jet*9)-jet);
      put(m,i,base.x+cos(h)*r,base.y+sin(f*3)*1.34,base.z+sin(h)*r,h-1.57,m===naut?1.17:.53+.28*cos(a),a,2.1);
    }
    // Keep the crossing broadside and distant. No steering towards the visitor.
    const pass=t%88;
    whorl.visible=pass<20;
    if(whorl.visible){
      const x=(pass-10)*2.28;
      put(whorl,0,base.x+dx*x+dz*18,base.y+2.4+sin(pass*.5),base.z+dz*x-dx*18,-heading,2.65,0,2.5);
    }
    for(const m of all)if(m.visible){
      m.instanceMatrix.needsUpdate=true;m.geometry.getAttribute('fin').needsUpdate=true;
    }
  };
}
