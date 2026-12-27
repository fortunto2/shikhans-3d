import * as T from 'three/webgpu';
import {wardrobe} from '../people/gpu.ts';
import {Person} from '../people/pose.ts';
import {grip} from '../arms.ts';

const {sin,cos,PI,min,max,floor,ceil}=Math;
const V=T.Vector3;
const w=64,h=80,scale=27;
export const cardWidth=w/scale,cardHeight=h/scale,cardBase=1.29;
export const paint=[0xa43c28,0x2c7692];
const up=new V(0,1,0);

// The same contact points drive the detailed shields and the baked ones.
export function gear(p:Person,shield:T.Matrix4,staff:T.Matrix4){
  const center=grip(p,false);
  center.x+=.11*sin(p.yaw);center.z+=.11*cos(p.yaw);
  shield.makeRotationFromEuler(new T.Euler(-.07,p.yaw-.17,0,'YXZ')).setPosition(center);
  const direction=new V(.08,1-p.swing,.37+p.swing*.72).normalize().applyAxisAngle(up,p.yaw);
  staff.makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(up,direction)).setPosition(grip(p,true));
}

// Four footfalls, two swing phases, guard and kneel. Always bake in the
// local frame. A turn or a change of formation never rebakes a vertex.
function phase(k:number){
  const p=new Person('man',0,0,0,()=>0);
  p.time=.43*k;
  if(k<4){
    p.act('ready');p.goal={x:0,z:5,speed:1.1};p.speed=1.1;
    p.update(.4+k*.16);
    p.z=0;p.phase=k*.25;
  }else if(k<6){p.act('strike');p.age=k===4?.19:.38}
  else if(k===6)p.act('brace');
  else {p.act('kneel');p.kneel=1}
  p.pose();
  return p;
}

function poseGeometry(body:T.BufferGeometry,p:Person,team:number){
  const xyz:number[]=[],rgb:number[]=[],indices:number[]=[];
  const dye=new T.Color(paint[team]);
  const coat=new T.Color(team?0x8fc5df:0xe89366);
  const a=new V(),b=new V(),color=new T.Color();
  function append(g:T.BufferGeometry,matrix?:T.Matrix4,tint?:T.Color){
    const start=xyz.length/3;
    const {position,joint}=g.attributes;
    for(let i=0;i<position.count;i++){
      a.fromBufferAttribute(position,i);
      if(matrix){
        a.applyMatrix4(matrix);
        color.copy(tint!);
      }else{
        color.fromBufferAttribute(g.attributes.color as T.BufferAttribute,i);
        if(a.y>.44&&a.y<1.42)color.multiply(coat);
        b.copy(a).applyMatrix4(p.matrices[joint.getY(i)]);
        a.applyMatrix4(p.matrices[joint.getX(i)]).lerp(b,joint.getZ(i));
      }
      xyz.push(a.x,a.y,a.z);rgb.push(color.r,color.g,color.b);
    }
    for(const j of g.index!.array)indices.push(start+j);
  }
  const guard=new T.Matrix4(),shaft=new T.Matrix4();
  gear(p,guard,shaft);
  append(body);
  append(new T.CylinderGeometry(.37,.36,.054,10).rotateX(PI/2),guard,dye);
  append(new T.ConeGeometry(.117,.083,6).rotateX(PI/2).translate(0,0,.049),guard,new T.Color(0xd29c55));
  append(new T.CylinderGeometry(.02,.027,2.03,4).translate(0,.37,0),shaft,new T.Color(0x8d5632));
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}

// A tiny orthographic depth pass. Atlas pixels come from the actual equipped
// poses, lit from above. Eight azimuths and two elevations preserve the shield
// silhouette in the overview. Alpha-tested cards need no blending or sorting.
function atlas(poses:T.BufferGeometry[]){
  const pixels=new Uint8Array(w*8*h*32*4),depth=new Float32Array(w*h);
  const scratch=new Float32Array(6*max(...poses.map(g=>g.attributes.position.count)));
  const point=new V(),normal=new V(),col=new T.Color();
  for(let row=0;row<32;row++)for(let colId=0;colId<8;colId++){
    const g=poses[row%16],yaw=colId*PI/4,elevation=row>=16?.83:.18;
    const right=new V(cos(yaw),0,-sin(yaw));
    const eye=new V(sin(yaw)*cos(elevation),sin(elevation),cos(yaw)*cos(elevation));
    const vertical=new V().crossVectors(eye,right);
    depth.fill(-Infinity);
    const {position,color,normal:n}=g.attributes;
    for(let i=0;i<position.count;i++){
      point.fromBufferAttribute(position,i);point.y-=cardBase;
      normal.fromBufferAttribute(n,i);
      const sun=max(0,normal.x*.37+normal.y*.83+normal.z*.42);
      col.fromBufferAttribute(color as T.BufferAttribute,i).multiplyScalar(.47+.87*sun).convertLinearToSRGB();
      const k=6*i;
      scratch[k]=w*.5+scale*point.dot(right);scratch[k+1]=h*.5+scale*point.dot(vertical);
      scratch[k+2]=point.dot(eye);
      scratch[k+3]=col.r*255;scratch[k+4]=col.g*255;scratch[k+5]=col.b*255;
    }
    const ix=g.index!.array;
    for(let k=0;k<ix.length;k+=3){
      const a=6*ix[k],b=6*ix[k+1],c=6*ix[k+2],x=scratch[a],y=scratch[a+1];
      const u=scratch[b]-x,v=scratch[b+1]-y,s=scratch[c]-x,t=scratch[c+1]-y;
      const det=u*t-v*s;
      if(Math.abs(det)<.00001)continue;
      const x0=max(0,ceil(x+min(0,u,s))),x1=min(w-1,floor(x+max(0,u,s)));
      const y0=max(0,ceil(y+min(0,v,t))),y1=min(h-1,floor(y+max(0,v,t)));
      for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
        const B=((i-x)*t-(j-y)*s)/det,C=((j-y)*u-(i-x)*v)/det,A=1-B-C;
        if(min(A,B,C)<0)continue;
        const z=A*scratch[a+2]+B*scratch[b+2]+C*scratch[c+2],q=j*w+i;
        if(z<=depth[q])continue;
        depth[q]=z;
        const o=((row*h+j)*w*8+colId*w+i)*4;
        for(let f=0;f<3;f++)pixels[o+f]=min(255,A*scratch[a+3+f]+B*scratch[b+3+f]+C*scratch[c+3+f]);
        pixels[o+3]=255;
      }
    }
  }
  const map=new T.DataTexture(pixels,w*8,h*32);
  map.colorSpace=T.SRGBColorSpace;
  map.minFilter=map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

export async function bake(){
  const kit=await wardrobe(true,true);
  const poses=[];
  for(let k=0;k<8;k++){
    const p=phase(k);
    for(let team=0;team<2;team++)poses.push(poseGeometry(kit.groups[8].g,p,team));
  }
  kit.groups[0].mesh.material.dispose();
  for(const group of kit.groups)group.g.dispose();
  return {poses,map:atlas(poses)};
}
