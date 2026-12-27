import { Batch, ground, type P } from './batch.ts';
import { places } from './places.ts';
import { plaza, forecourt } from './mask.ts';
import { SALT } from '../seed.ts';
import { mulberry32 } from '../noise.ts';

type Way=[number,number][];
// The 2012 summit photograph gives the pattern, not a present-day survey.
const tracks:Way[]=[
  [[-1001,-351],[-909,-311],[-839,-287],[-789,-268],[-715,-242],[-639,-213]],
  [[-924,-203],[-851,-240],[-795,-269],[-755,-296],[-696,-318],[-627,-334]],
  [[-732,-357],[-724,-312],[-715,-269],[-711,-242],[-705,-217],[-692,-182]],
  [[-692,-359],[-682,-311],[-683,-274],[-677,-238],[-651,-187]],
  [[-904,-311],[-851,-303],[-787,-304],[-729,-292],[-685,-280]],
  [[-844,-282],[-817,-246],[-788,-228],[-747,-213],[-704,-215]],
];

export function tracksAtGate() {
  const b=new Batch(),rand=mulberry32(SALT^1729);
  const p=(x:number,z:number,h:number):P=>[x,ground(x,z)+h,z];
  // The dust merges into surviving turf in fragments around the edge.
  const edge=(x:number,z:number):P=>{
    const u=x+.28*Math.sin(x*73+z*81),v=z+.31*Math.sin(z*7-x*137);
    return p(u,v,.05-.054*Math.max(0,forecourt(u,v)+.16));
  };
  for(let z=-303;z<-271;z++) for(let x=-861;x<-817;x++) {
    const d=forecourt(x+.5,z+.5);
    if(d>2.5) continue;
    const fade=Math.max(0,Math.min(1,(d+2.4)*.27));
    b.face(edge(x,z),edge(x,z+1),edge(x+1,z+1),edge(x+1,z),0xcbb288,3,.91+.08*rand()-.53*fade);
  }
  // A gravel shoulder follows the parked cars, with bays on the uphill edge.
  for(let j=0;j<61;j++) {
    const lot=(i:number,k:number)=>{
      const z=-310+2*k;
      return p(-963+.49*(z+296)+i*2,z-i,.046);
    };
    for(let i=-6;i<6;i++) b.face(lot(i,j),lot(i,j+1),lot(i+1,j+1),lot(i+1,j),0xa69a84,3,.86+.072*rand());
  }
  for(const [name,x,z,heading] of places) {
    if(!name.startsWith('car')) continue;
    const angle=heading*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
    const point=(a:number,d:number)=>p(x+c*a+s*d,z+s*a-c*d,.07);
    b.face(point(-.66,-1.7),point(-.66,1.7),point(.66,1.7),point(.66,-1.7),0x2b2824);
  }
  for(const route of tracks) for(let i=1;i<route.length;i++) {
    const [x,z]=route[i-1],u=route[i][0]-x,v=route[i][1]-z;
    const d=Math.hypot(u,v),n=Math.ceil(d/1.4);
    const at=(k:number,offset:number)=>{ const w=offset+.63*Math.sin(k*Math.PI/n)*Math.sin(k*.18); return p(x+u*k/n-v*w/d,z+v*k/n+u*w/d,.033); };
    for(let j=0;j<n;j++) {
      const [a,,c]=at(j,0);
      if(plaza(a,c,1) || rand()<.079) continue;
      for(const s of [-1,1]) {
        const w=s*(.73+.052*Math.sin(j*.57)),r=.14+rand()*.22;
        // Dry field earth. Even the dimmest rut stays above linear (.2,.163,.118).
        b.face(at(j,w-r),at(j,w+r),at(j+1,w+r),at(j+1,w-r),0x8c806e,-1,.8+rand()*.39);
        // Dry stems survive on the shoulders, not in the wheel ruts.
        for(let k=0;k<5;k++) {
          const [X,Y,Z]=at(j+rand(),s*(1.1+rand()*2.6));
          const h=.16+rand()*.32;
          b.face([X-.025,Y-.08,Z],[X+.025,Y-.08,Z],[X+.12,Y+h*.72,Z+.06],[X+.13,Y+h,Z+.09],
            rand()<.4?0xbc995e:0xb6a170);
        }
      }
    }
  }
  return b.mesh('Worn tracks and parking',false);
}
