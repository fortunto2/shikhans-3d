import { worksRoof } from './works.ts';
import { chimney } from './chimney.ts';
import { facade } from './front.ts';
import { ShapeUtils, Vector2 } from 'three/webgpu';
import { mulberry32 } from '../noise.ts';
import { SALT } from '../seed.ts';
import type { House } from './data.ts';
import { Batch, ground, type P } from './batch.ts';

const iron=[0x55241a,0x371a14,0x122e21,0x566062,0x373837,0x252f31,0x6d3422,0x78796a];
const walls=[0x735339,0x93734d,0x674836,0x867659,0x473426,0x8c9e91,0x624338,0x667979];

export function house(b:Batch,m:House,lod:number,lite:boolean) {
  const rand=mulberry32(m.id^SALT);
  const {x,z,w,d,a,kind}=m;
  const works=kind===3 || (kind===1 && w*d>530);
  const h=m.h || (kind===2 ? 15.5 : works ? 7 : kind===4 || d<4 ? 2.45 : 3.1+rand()*.7);
  const wall=kind===2 ? 0xb5a991 : walls[Math.floor(rand()*walls.length)];
  const roof=works ? 0x505457 : iron[Math.floor(rand()*iron.length)];
  const rise=h>8 || works ? 0 : Math.min(3,d*(.21+.16*rand()));
  const hip=rand()<.36 ? Math.min(w*.4,d*.43) : 0;
  const base=ground(x,z);
  b.tile=-1;
  b.frame(x,base,z,a);
  if(lod===3) {
    // The terrain is coarsely tessellated here. Give a subpixel roof
    // enough coverage to survive that grid and temporal reconstruction.
    const r=w/2+1.6,t=d/2+1.6,y=h+rise*.5+1;
    const shadow=0x191911;
    b.face(shadow,[-r-2,y-.55,t+3],[r+2,y-.55,t+3],[r+2,y-.55,-t],[-r-2,y-.55,-t]);
    b.face(roof,[-r,y,t],[r,y,t],[r,y,-t],[-r,y,-t],[.84,.84,1,1]);
    return;
  }
  const factory=!lite && works && w>80 && m.outline.length>0;
  if(lod===2 && !factory) {
    b.box(0,-2,0,w,h+2+rise*.52,d,wall,roof);
    return;
  }
  if(!factory) chimney(b,m,h,rise,works,lod);
  const timber=rand()>=.47 && h<5 && !works;
  b.tile=timber?2:1;
  if(m.outline.length) {
    const ring=m.outline.map(([u,v])=>new Vector2((u-x)*b.c+(v-z)*b.s,(v-z)*b.c-(u-x)*b.s));
    const top:P[]=ring.map(v=>[v.x,h,v.y]);
    for(let i=0;i<ring.length;i++) {
      const p=top[i],q=top[(i+1)%ring.length];
      b.face(wall,p,q,[q[0],-2,q[2]],[p[0],-2,p[2]]);
    }
    // A hipped cap can fan from a point visible to every eave. Start at
    // the centre, project inward on each edge and reject an empty kernel.
    const sign=ShapeUtils.isClockWise(ring)?-1:1;
    const apex=new Vector2();
    const edges=ring.map((p,i)=>{
      const q=ring[(i+1)%ring.length];
      return {p,n:new Vector2(p.y-q.y,q.x-p.x).normalize().multiplyScalar(sign)};
    });
    for(let pass=0;pass<5;pass++) for(const {p,n} of edges) {
      const margin=apex.dot(n)-p.dot(n);
      if(margin<.45) apex.addScaledVector(n,.45-margin);
    }
    const fan=rise && edges.every(({p,n})=>apex.dot(n)-p.dot(n)>.12);
    for(let i=0;i<ring.length;i++) {
      const p=top[i],q=top[(i+1)%ring.length];
      b.frame(x,base,z,a);
      b.tile=0;
      if(fan) b.face(roof,p,q,[apex.x,h+rise,apex.y]);
      b.tile=-1;
      const len=Math.hypot(q[0]-p[0],q[2]-p[2]);
      if(lod!==0 || works || kind===4 || len<2.3) continue;
      const angle=Math.atan2(q[2]-p[2],q[0]-p[0])+a+(sign>0?Math.PI:0);
      b.frame(x,base,z,a);
      const [cx,cz]=b.point((p[0]+q[0])/2,(p[2]+q[2])/2);
      b.frame(cx,base,cz,angle);
      facade(b,len,0,h,wall,timber,rand,lod===0,i===0);
    }
    b.frame(x,base,z,a);
    if(factory) worksRoof(b,m,ring,h);
    if(!fan) for(const [i,j,k] of ShapeUtils.triangulateShape(ring,[])) b.face(roof,top[i],top[j],top[k]);
    return;
  }
  b.box(0,-2,0,w,h+2,d,wall,rise ? wall : roof);
  b.tile=-1;
  if(lod===0 && !works && kind!==4 && h>=2.7) facade(b,w,d,h,wall,timber,rand,lod===0);
  if(rise) {
    b.tile=0;
    const r=w/2+.32,t=d/2+.4,k=h+rise;
    for(const s of [-1,1]) {
      b.face(roof,[-s*r,h,s*t],[s*r,h,s*t],[s*(r-hip),k,0],[-s*(r-hip),k,0]);
      const e=s*(hip?r:w/2);
      b.face(hip?roof:wall,[e,h,s*t],[e,h,-s*t],[s*(r-hip),k,0]);
    }
    b.tile=-1;
  }
}
