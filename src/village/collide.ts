import { hill } from '../hill.ts';
import { standing, houses, type House } from './data.ts';

const walls=new Map<number,House[]>();
for(const m of houses) {
  const r=(m.w+m.d)/2+2;
  for(let i=Math.floor((m.x-r)/32);i<=(m.x+r)/32;i++) {
    for(let j=Math.floor((m.z-r)/32);j<=(m.z+r)/32;j++) {
      const key=i+2048*j;
      const list=walls.get(key) ?? [];
      list.push(m);
      walls.set(key,list);
    }
  }
}

// Resolve the shallowest penetration so a glancing step slides along a wall.
export function clearWalls(p:{x:number;z:number},room:number) {
  const x=p.x+hill.at[0],z=p.z+hill.at[1];
  const nearby=walls.get(Math.floor(x/32)+2048*Math.floor(z/32));
  if(!nearby) return false;
  let hit=false;
  for(const m of nearby) {
    if(!standing(m)) continue;
    const c=Math.cos(m.a),s=Math.sin(m.a),dx=p.x+hill.at[0]-m.x,dz=p.z+hill.at[1]-m.z;
    const u=dx*c+dz*s,v=dz*c-dx*s;
    const a=m.w/2+room-Math.abs(u),b=m.d/2+room-Math.abs(v);
    if(a<=0 || b<=0) continue;
    if(m.outline.length) {
      // A bounding rectangle alone blocks open corners of an L-shaped house.
      let inside=false,rx=0,rz=0,best=Infinity;
      for(let i=0,j=m.outline.length-1;i<m.outline.length;j=i++) {
        const [l,t]=m.outline[j],[r,bottom]=m.outline[i],w=r-l,h=bottom-t;
        const x=p.x+hill.at[0]-l,z=p.z+hill.at[1]-t;
        if((z<0)!==(z<h) && x<w*z/h) inside=!inside;
        const f=Math.min(1,Math.max(0,(x*w+z*h)/(w*w+h*h || 1)));
        const dist=Math.hypot(x-w*f,z-h*f);
        if(dist<best) { best=dist; rx=x-w*f; rz=z-h*f; }
      }
      if(!inside && best>=room) continue;
      if(best>.00001) {
        const step=(inside?-room:room)/best-1;
        p.x+=rx*step;
        p.z+=rz*step;
        hit=true;
        continue;
      }
    }
    const du=a<b ? (u<0?-a:a) : 0,dv=a<b ? 0 : (v<0?-b:b);
    p.x+=du*c-dv*s; p.z+=du*s+dv*c;
    hit=true;
  }
  return hit;
}

