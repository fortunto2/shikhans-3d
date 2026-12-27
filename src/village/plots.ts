import type { Batch } from './batch.ts';
import { ways } from './data.ts';
import { ground } from './batch.ts';
import { occupied } from './mask.ts';
import { hill } from '../hill.ts';
import { mulberry32 } from '../noise.ts';
import { SALT } from '../seed.ts';

export interface Plot { x:number;z:number;kind:number;a:number }
export function plots(add:(p:Plot)=>void) {
  for(const {points,kind} of ways) {
    if(kind!==18 && kind!==19 && kind!==22) continue;
    const x=points.map(p=>p[0]),z=points.map(p=>p[1]);
    const minX=Math.min(...x),maxX=Math.max(...x),minZ=Math.min(...z),maxZ=Math.max(...z);
    const step=kind===18?45:kind===19?21:15;
    let longest=0,a=0;
    for(let i=1;i<x.length;i++) {
      const dx=x[i]-x[i-1],dz=z[i]-z[i-1],len=Math.hypot(dx,dz);
      if(len>longest) { longest=len; a=Math.atan2(dz,dx); }
    }
    for(let v=minZ+step/2;v<maxZ;v+=step) for(let u=minX+step/2;u<maxX;u+=step) {
      let inside=false;
      for(let i=0,j=x.length-1;i<x.length;j=i++) {
        if((z[i]>v)!==(z[j]>v) && u<x[i]+(x[j]-x[i])*(v-z[i])/(z[j]-z[i])) inside=!inside;
      }
      if(inside && !occupied(u-hill.at[0],v-hill.at[1])) add({x:u,z:v,kind,a});
    }
  }
}

export function plot(b:Batch,p:Plot,near:boolean) {
  const {x,z,a,kind}=p;
  const rand=mulberry32(SALT^Math.imul(x,97)^z);
  b.frame(x,ground(x,z),z,a);
  if(kind===19) {
    b.box(0,-1,0,14.2,3.7,6.1,0x67493a,0x404344);
    for(let k=0;k<4;k++) b.box(k*3.5-5.25,0,3.06,3.14,2.37,.13,rand()<.5?0x322c25:0x1c3539);
  } else if(kind===18) {
    for(let j=-4;j<5;j++) {
      const u=j*2,c=rand()<.5?0x33401a:0x423325;
      const y=b.floor(u,-9)+.11,t=b.floor(u,9)+.11;
      b.face(c,[u,t,9],[u+1.72,t,9],[u+1.72,y,-9],[u,y,-9]);
    }
    if(rand()<.62) b.box(-5,-.7,6,5,3.8,4,0x59402a,0x455154);
  } else if(near) {
    for(let i=-2;i<=2;i++) for(let j=-2;j<=2;j++) {
      const u=i*2.7,v=j*2.4;
      b.box(u,b.floor(u,v)-.2,v,.62,.87+rand()*.6,.18,0x44433e);
    }
  }
}

