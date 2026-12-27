import {SALT} from '../seed.ts';
import {mulberry32} from '../noise.ts';
import {hill} from '../hill.ts';
import {floorAt} from './bed.ts';
import {reliefVersion} from '../valley.ts';
import {revision} from '../years/index.ts';

// A plot belongs to the survey, not to the current triangulation.
// A moving triangle can change its height but never turn a cup into a fan.
interface Plot {
  x:number;z:number;limit:number;start:number;pick:number;meadow:boolean;cup:boolean;
  tolerance:number;scale:number;yaw:number;stretch:number;
  height:number;nx:number;nz:number;
}
// Each seed marks the centre of one clump. Its two or three younger
// neighbours remain within .87 m of the centre, even across tile edges.
const side=7,pitch=1.06,width=side*pitch;
function patch(i:number,j:number,phone:boolean) {
  const list:Plot[]=[];
  for(let b=j*side;b<(j+1)*side;b++)for(let a=i*side;a<(i+1)*side;a++){
    const r=mulberry32(SALT^Math.imul(a,0x2d157a21)^Math.imul(b,0x55081c3b));
    const X=(a+.07+.86*r())*pitch,Z=(b+.07+.86*r())*pitch;
    const u=X+.93*Math.sin(.74*Z+.21*X),v=Z+.85*Math.sin(.45*X-.36*Z);
    const density=Math.sin(u*.43+1.4*Math.sin(v*.27))+Math.cos(v*.62+.27*u)+.51*Math.sin(u*1.27-v);
    // Threshold the same draw twice. Touch keeps whole clumps from the
    // desktop map, including the smaller neighbours of the large colony.
    const draw=r(),chance=Math.min(.99,.45+.53*density)*(phone?.56:1);
    if(draw>=chance)continue;
    const limit=Math.max(64,25-(phone?412:716)*Math.log(Math.max(1e-8,draw/chance)));
    // Distances are squared. Start fading even the shortest-lived
    // groups at least 2.8 m before their outer edge.
    const start=Math.min(.62*limit,limit-5.6*Math.sqrt(limit));
    const tolerance=r(),type=r(),axis=r()*Math.PI*2,scale=1.01+.76*r();
    const meadow=Math.sin(X*.43)*Math.cos(Z*.52)>.46,cup=Z< -18500;
    const count=3+Math.floor(r()*2);
    for(let k=0;k<count;k++){
      const angle=axis+2.4*k+.75*r(),radius=k?(.29+.2*r())*scale:0;
      const x=X+radius*Math.cos(angle)-hill.at[0],z=Z+radius*Math.sin(angle)-hill.at[1];
      list.push({x,z,limit,start,tolerance,pick:k===0 || r()<.24 ? type : r(),meadow,cup,
        scale:scale*(k?.46+.28*r():1),yaw:r()*Math.PI*2,stretch:.79+.39*r(),height:NaN,nx:0,nz:0});
    }
  }
  return list;
}

export function plots(phone:boolean,reach:number){
  const tiles=new Map<number,Plot[]>(),active:Plot[]=[];
  let west=Infinity,east=0,north=0,south=0,stamp=-1,year=-1;
  return (x:number,z:number)=>{
    const i=Math.floor((x+hill.at[0])/width),j=Math.floor((z+hill.at[1])/width);
    const n=Math.ceil((reach+1)/width);
    if(i-n!==west || j-n!==north){
      west=i-n;north=j-n;east=i+n;south=j+n;
      // Survey indices fit in signed 16 bits even at the outermost hill.
      for(const key of tiles.keys()){
        const a=key>>16,b=key<<16>>16;
        if(a<west || a>east || b<north || b>south)tiles.delete(key);
      }
      active.length=0;
      // Rebuild in world order, including cached tiles. A round trip
      // must submit the same matrices in the same order.
      const cx=(i+.5)*width-hill.at[0],cz=(j+.5)*width-hill.at[1];
      for(let b=north;b<=south;b++)for(let a=west;a<=east;a++){
        const key=(a<<16)|(b&65535);
        let list=tiles.get(key);
        if(!list)tiles.set(key,list=patch(a,b,phone));
        for(const p of list){
          const dx=Math.max(0,Math.abs(p.x-cx)-.5*width),dz=Math.max(0,Math.abs(p.z-cz)-.5*width);
          if(dx*dx+dz*dz<=Math.min(reach*reach,p.limit))active.push(p);
        }
      }
    }
    if(stamp!==reliefVersion || year!==revision){
      for(const block of tiles.values())for(const p of block)p.height=NaN;
      stamp=reliefVersion;year=revision;
    }
    return active;
  };
}

export function settle(p:Plot){
  if(Number.isFinite(p.height))return;
  const {x,z}=p,h=p.height=floorAt(x,z);
  p.nx=(h-floorAt(x+.16,z))/.16;
  p.nz=(h-floorAt(x,z+.16))/.16;
}

export function species(p:Plot,slope:number,east:number){
  const u=p.pick;
  if(u<.012)return 6;
  if(slope<.83)return u<.42?0:u<.76?1:2;
  if(p.meadow)return 3;
  return u<.22?0:u<.31?1:u<(p.cup?.59:.43)?2:u<.59?3:u<.72 && east<=.32?4:u<.87?5:7;
}
