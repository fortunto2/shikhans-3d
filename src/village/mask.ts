import { yearNow } from '../years/index.ts';
import { onRail } from '../years/route.ts';
import { houses, ways, standing } from './data.ts';
import { hill } from '../hill.ts';

// Allocate only occupied 128 m cells. Each bit covers 2 m square. Mark the
// whole square if it could touch a wall, verge or railway embankment.
const tiles=new Map<number,Uint32Array>();
function mark(x:number,z:number,w:number,d:number,a:number,bits=tiles) {
  const c=Math.cos(a),s=Math.sin(a),u=w/2+1.9,v=d/2+1.9;
  const dx=Math.abs(c)*u+Math.abs(s)*v,dz=Math.abs(s)*u+Math.abs(c)*v;
  for(let j=Math.floor((z-dz)/2);j<=(z+dz)/2;j++) {
    for(let i=Math.floor((x-dx)/2);i<=(x+dx)/2;i++) {
      const p=i*2+1-x,q=j*2+1-z;
      if(Math.abs(p*c+q*s)>u || Math.abs(q*c-p*s)>v) continue;
      const k=(i>>6)+(j>>6)*1024;
      let t=bits.get(k);
      if(!t) bits.set(k,t=new Uint32Array(128));
      t[(j&63)*2+((i&63)>>5)] |= 1<<(i&31);
    }
  }
}
for(const m of houses) mark(m.x,m.z,m.w+2,m.d+2,m.a);
for(const {kind,points} of ways) if(kind<=13) {
  for(let i=1;i<points.length;i++) {
    const [x,z]=points[i-1],dx=points[i][0]-x,dz=points[i][1]-z;
    const length=Math.hypot(dx,dz),n=Math.ceil(length/32);
    for(let j=0;j<n;j++) mark(x+dx*(j+.5)/n,z+dz*(j+.5)/n,length/n,kind>=12?7:6,Math.atan2(dz,dx));
  }
}
// Workers only need the compact exclusion bits once rasterisation is done.
// Their orchard index keeps its own references to the residential sites.
if(typeof document==='undefined') ways.length=0;

function inside(x:number,z:number,bits:typeof tiles) {
  const i=Math.floor((x+hill.at[0])/2),j=Math.floor((z+hill.at[1])/2);
  const t=bits.get((i>>6)+(j>>6)*1024);
  return !!t && !!(t[(j&63)*2+((i&63)>>5)] & (1<<(i&31)));
}


export function occupied(x:number,z:number) {return inside(x,z,tiles);}

// Workers keep the original exclusion bits for stable planting. On the
// page only, rasterise the much smaller early inventory when it changes.
const early=new Map<number,Uint32Array>();
let date=0;
function oldPlots(x:number,z:number) {
  return inside(x,z,early) || (yearNow===1949 && onRail(x+hill.at[0],z+hill.at[1]));
}
export function grassPlots() {
  if(yearNow>=2012)return occupied;
  if(date!==yearNow){
    early.clear();
    for(const m of houses)if(standing(m))mark(m.x,m.z,m.w+2,m.d+2,m.a,early);
    date=yearNow;
  }
  return oldPlots;
}
