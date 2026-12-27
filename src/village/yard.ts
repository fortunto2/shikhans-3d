import { boundary, driveway } from './boundary.ts';
import { kitchen } from './kitchen.ts';
import { Batch } from './batch.ts';
import type { House } from './data.ts';
import { ways } from './data.ts';
import { mulberry32 } from '../noise.ts';
import { SALT } from '../seed.ts';

// Find the front boundary on a parallel to the closest mapped street.
// Limit the frontage and stop it short of a bend or an adjoining lot.
const streets=ways.filter(w=>w.kind===10 || w.kind===11);
function street(m:House) {
  let best=47,out;
  for(const {points} of streets) for(let i=1;i<points.length;i++) {
    const [x,z]=points[i-1],dx=points[i][0]-x,dz=points[i][1]-z;
    const len=Math.hypot(dx,dz);
    if(!len || Math.abs(x-m.x)>best+len || Math.abs(z-m.z)>best+len) continue;
    const t=Math.max(0,Math.min(1,((m.x-x)*dx+(m.z-z)*dz)/(len*len)));
    const u=x+t*dx,v=z+t*dz,dist=Math.hypot(m.x-u,m.z-v);
    if(dist>=best) continue;
    const dir=(m.x-u)*dz-(m.z-v)*dx>0?1:-1;
    best=dist;
    out={u,v,a:Math.atan2(dz*dir,dx*dir),dist};
  }
  return out;
}

const fence=[0x442a1e,0x58503a,0x172f27,0x495c5a,0x6c372b,0x304238];
export function yard(b:Batch,m:House,near:boolean) {
  if(m.kind!==1 || m.w*m.d>360 || m.d<4) return;
  const edge=street(m);
  if(!edge || edge.dist<8) return;
  const rand=mulberry32(SALT^m.id^0x5712);
  const col=fence[Math.floor(rand()*fence.length)],type=Math.floor(rand()*3);
  const h=1.1+rand()*.73,r=Math.min(10,m.d*.45+5),z=-4.8-rand()*1.35;
  b.frame(edge.u,0,edge.v,edge.a);
  const end=boundary(b,m.id,z,r,edge.dist,near);
  const rear=-edge.dist-Math.hypot(m.w,m.d)*.52-1.4;
  if(edge.dist>11 && rear-end>6) kitchen(b,r,rear,rear-end-1,rand,near);
  const gate=rand()>.5?-1:1;
  const n=Math.ceil(r/1.36);
  for(let i=0;i<n;i++) {

    const a=r*(2*i/n-1),e=r*(2*(i+1)/n-1);
    if(gate<0 ? i===1 : i===n-2) {
      if(near) driveway(b,(a+e)/2,z,edge.dist+z-m.d/2);
      continue;
    }
    const y=b.floor(a,z),end=b.floor(e,z);
    const bar=(l:number,t:number,color:number,depth=0)=>{
      b.face(color,[a,y+l,z+depth],[e,end+l,z+depth],[e,end+t,z+depth],[a,y+t,z+depth]);
    };
    if(near) b.box(a,y-.25,z,.14,h+.42,.14,0x342c20);
    if(type===2) {
      bar(.23,.28,col); bar(h-.12,h-.07,col);
      if(near) for(let k=0;k<13;k++) {
        const x=a+(e-a)*k/13,t=y+(end-y)*k/13;
        b.face(col,[x,t+.2,z],[x+.012,t+.2,z],[x+.012,t+h,z],[x,t+h,z]);
      }
    } else if(!near) bar(-.13,h,col);
    else {
      bar(.35,.45,0x322317,-.06);
      bar(h-.28,h-.18,0x322317,-.06);
      const count=Math.ceil((e-a)/.16);
      for(let j=0;j<count;j++) {
        const x=a+j*(e-a)/count,u=x+(e-a)/count-(type?.022:.002);
        const t=y+(end-y)*j/count,top=t+h+(type?rand()*.085:0);
        b.face(j%3?col:col+0x060604,[x,t-.07,z],[u,t-.07,z],[u,top,z],[x,top,z],[.41,.31,.86,1]);
      }
    }
  }
}

