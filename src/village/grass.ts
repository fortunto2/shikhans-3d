import { ROAD } from '../valley.ts';
import { DataTexture, LinearFilter, RedFormat, Vector2 } from 'three/webgpu';
import { If, float, texture, uniform } from 'three/tsl';
import type { Vec2 } from '../types.ts';
import { yearNow } from '../years/index.ts';
import { grassPlots } from './mask.ts';
import { hill } from '../hill.ts';
import { sites } from '../room/sites.ts';
import { fromStairs } from '../stair/way.ts';

// A camera centred window in the same 2 m grid as the workers.
const n=256, data=new Uint8Array(n*n);
const map=new DataTexture(data,n,n,RedFormat);
const active=uniform(0);
map.minFilter=map.magFilter=LinearFilter;
const origin=uniform(new Vector2());
let date=0,lastX=Infinity,lastZ=Infinity,steel=false;
// A trodden round of about 3 m at every campfire: the fire stood in grass up to the chest.
const camps=sites.map(s=>[s.x,s.z] as const);
export const underSteel=(d:number)=>Math.round(255*(d<1?1-.15*d:d<2?1.2-.35*d:d<3?1.5-.5*d:0));
export function grassWindow(x:number,z:number) {
  const inventory=Math.min(2012,yearNow);
  const stairs=yearNow>=2023;
  if(date===inventory && steel===stairs && Math.abs(lastX-x)<96 && Math.abs(lastZ-z)<96) return;
  date=inventory; steel=stairs;
  const occupied=grassPlots();
  lastX=x; lastZ=z;
  const ox=Math.floor((x+hill.at[0])/2)*2-hill.at[0]-n;
  const oz=Math.floor((z+hill.at[1])/2)*2-hill.at[1]-n;
  origin.value.set(ox,oz);
  let any=false;
  for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
    const u=ox+2*i+1,v=oz+2*j+1;
    const taken=occupied(u,v) || camps.some(([x,z])=>(x-u)**2+(z-v)**2<7);
    // Tall grass came up through the treads. Falling with the distance, the filtered map cuts a strip a metre wide on either side.
    const worn=underSteel(fromStairs(u+hill.at[0],v+hill.at[1]));
    data[j*n+i]=taken?255:worn;
    if(worn) any=true;
    if(taken) { any=true; if(yearNow>=2012)reserve(u,v); }
  }
  active.value=any?1:0;
  map.needsUpdate=true;
}
export function openGround(p:Vec2) {
  // Outside a settlement the whole dispatch can skip the texture read.
  const blocked=float(0).toVar();
  If(active.greaterThan(.5),()=>{
    blocked.assign(texture(map,p.sub(origin).mul(.5/n)).level(float(0)).r);
  });
  return blocked.lessThan(.76);
}

// stoneIn consults the page's CPU copy of ROAD, separate from the surface
// worker's road paint. Cap only its positive clearance at 1.375 m (stones
// need 1.5). The rider's on-pavement test, distance <= 0, is unchanged.
function reserve(x:number,z:number) {
  const n=ROAD.n, i=Math.floor((x+6400)*n/12800-.5);
  if(i<0 || i>=n-1) return;
  const j=Math.floor((z+6400)*n/12800-.5);
  for(let k=j;k<=j+1;k++) {
    const p=i+(k&(n-1))*n;
    ROAD.d[p]=Math.min(43,ROAD.d[p]);
    ROAD.d[p+1]=Math.min(43,ROAD.d[p+1]);
  }
}


