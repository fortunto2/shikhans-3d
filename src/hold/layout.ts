import {distance,type Point} from './story.ts';
import type {Build,Structure} from './camp.ts';

type Plot=Omit<Build,'fuel'>;
const {abs,cos,sin}=Math;
// Half-width and half-depth in the same local axes as the building meshes.
const span:Record<Structure,[number,number]>={
  tent:[1.83,1.84],fence:[1.37,.15],totem:[.42,.18],hearth:[.81,.81]
};
export function corner(a:Plot,x:number,z=0){
  return {x:a.x+x*cos(a.yaw)+z*sin(a.yaw),z:a.z-x*sin(a.yaw)+z*cos(a.yaw)};
}
export function snapFence(p:Point,yaw:number,buildings:Build[]){
  let best=.93,point=p;
  for(const b of buildings){
    if(b.kind!=='fence'||distance(p,b)>3.8)continue;
    for(const end of [-1,1])for(const side of [-1,1]){
      const joint=corner(b,1.37*end);
      const candidate=corner({...joint,kind:'fence',yaw},1.37*side);
      const d=distance(p,candidate);
      if(d<best&&distance(b,candidate)>.96){point=candidate;best=d}
    }
  }
  return point;
}
function extent(a:Plot,axis:number){
  const [w,d]=span[a.kind],turn=axis-a.yaw;
  return w*abs(cos(turn))+d*abs(sin(turn));
}
export function overlap(a:Plot,b:Plot){
  const d=distance(a,b);
  if(d>5.4)return false;
  if(a.kind==='fence'&&b.kind==='fence'&&d>.96){
    // The rails may meet at a single post. Two sections laid on top of
    // one another or crossing in their middles are still an obstruction.
    for(const u of [-1.37,1.37])for(const v of [-1.37,1.37]){
      if(distance(corner(a,u),corner(b,v))<.015)return false;
    }
  }
  for(const axis of [a.yaw,b.yaw,a.yaw+Math.PI/2,b.yaw+Math.PI/2]){
    const gap=abs((a.x-b.x)*cos(axis)-(a.z-b.z)*sin(axis));
    if(gap>extent(a,axis)+extent(b,axis)+.045)return false;
  }
  return true;
}
export function supports(a:Plot,clear:(p:Point)=>boolean){
  const [w,d]=span[a.kind];
  for(const x of [-w,-w/2,0,w/2,w])for(const z of [-d,0,d])if(!clear(corner(a,x,z)))return false;
  return true;
}
