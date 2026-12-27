import type { Batch } from './batch.ts';
import { hill } from '../hill.ts';
import { occupied } from './mask.ts';
import { mulberry32 } from '../noise.ts';
import { SALT } from '../seed.ts';

// The village photograph reads as long enclosed kitchen gardens. Follow
// each verge back toward the fields, stopping before a mapped obstruction.
export function boundary(b:Batch,id:number,front:number,r:number,depth:number,near:boolean) {
  const rand=mulberry32(id^SALT^74552);
  const back=-depth-21-rand()*13;
  let closed=true;
  for(const side of [-1,1]) {
    const x=r*side, height=.84+.44*rand();
    const col=rand()<.4?0x45382a:0x343027;
    const n=Math.ceil((front-back)/3.6);
    for(let j=0;j<n;j++) {
      const a=front+(back-front)*j/n,c=front+(back-front)*(j+1)/n;
      const [u,v]=b.point(x,c);
      if(occupied(u-hill.at[0],v-hill.at[1])) { closed=false; break; }
      const y=b.floor(x,a),end=b.floor(x,c);
      const h=height+rand()*.07;
      b.face(col,[x,y-.09,a],[x,end-.09,c],[x,end+h,c],[x,y+h,a],[.25,.25,1,.96]);
      if(near) b.box(x,y-.18,a,.096,h+.31,.096,0x2a231d);
    }
  }
  if(closed && rand()<.83) {
    const n=Math.ceil(2*r/3.4),h=.88+rand()*.38;
    for(let i=0;i<n;i++) {
      const a=r*(i*2/n-1),c=a+2*r/n;
      const [u,v]=b.point((a+c)/2,back);
      if(occupied(u-hill.at[0],v-hill.at[1])) continue;
      const y=b.floor(a,back),t=b.floor(c,back);
      b.face(0x4c402e,[a,y-.12,back],[c,t-.12,back],[c,t+h,back],[a,y+h,back],[.23,.23,.88,.93]);
      if(near) b.box(a,y-.18,back,.1,h+.32,.1,0x302c20);
    }
  }
  return back;
}

export function driveway(b:Batch,center:number,z:number,reach:number) {
  const end=Math.min(-z,reach-1);
  if(end<=0) return;
  const n=Math.ceil((end+3)/1.5);
  b.tile=3;
  for(let j=0;j<n;j++) {
    const a=z+3-(end+3)*j/n,c=z+3-(end+3)*(j+1)/n;
    for(const dir of [-1,1]) {
      const x=center+dir*.73,r=.25+.14*(1-j/n);
      b.face(0x503d29,[x-r,b.floor(x-r,a)+.047,a],[x+r,b.floor(x+r,a)+.047,a],
        [x+r,b.floor(x+r,c)+.047,c],[x-r,b.floor(x-r,c)+.047,c]);
    }
  }
  b.tile=-1;
}

