import { Batch } from './batch.ts';
import { power, streetWire, type Span } from './lines.ts';
import { SALT } from '../seed.ts';
import { mulberry32 } from '../noise.ts';

export function transport(b:Batch,s:Span,lod:number) {
  if(s.kind>=14) { power(b,s,lod); return; }
  const rail=s.kind>=12;
  if(!rail && lod>=2) return;
  const [x,z]=s.a,[u,v]=s.b,length=Math.hypot(u-x,v-z);
  b.frame(x,0,z,Math.atan2(v-z,u-x));
  const rand=mulberry32(Math.imul(x*2,31289)^z*2^SALT);
  const paved=s.kind===10, t=rail?1.64:paved?2.75:2.26;
  const n=Math.ceil(length/(lod===0?(rail?1.7:.76):6));
  const bank=rail?.68:.078;
  const surface=(i:number,d:number)=>b.floor(i,d)+bank;
  // Slightly crowned roads widen at worn edges. Sample each station
  // once so adjacent triangles share even the ruts on a sloping street.
  const edges=Array.from({length:n+1},(_,i)=>{
    const middle=i!==0 && i!==n && !rail;
    const wear=middle ? (paved?.16:.36) : 0;
    const shift=middle ? .1*Math.sin((s.offset+i*length/n)*.56) : 0;
    return {l:-t+wear*(rand()-.5),r:t+wear*(rand()-.5),u:.83+shift,w:.13+.19*rand()};
  });
  for(let j=0;j<n;j++) {
    const a=length*j/n,e=length*(j+1)/n;
    const p=edges[j],q=edges[j+1];
    function strip(l:number,r:number,color:number,h=0,k=h,nextL=l,nextR=r,shade?:number[]) {
      b.face(color,[a,surface(a,r)+k,r],[e,surface(e,nextR)+k,nextR],
        [e,surface(e,nextL)+h,nextL],[a,surface(a,l)+h,l],shade);
    }
    b.tile=3;
    const color=rail?0x3b3431:paved?0x302c29:0x54402f;
    if(rail || lod!==0) strip(p.l,p.r,color,0,0,q.l,q.r);
    else {
      // Crown and rolled wheel paths share vertices with the shoulders.
      // Interpolate the wear rather than laying parallel dark rectangles.
      const section=(e:typeof p)=>[e.l,-e.u-e.w*1.6,-e.u,-e.u+e.w*1.35,0,e.u-e.w,e.u,e.u+e.w*1.5,e.r];
      const l=section(p),r=section(q),heights=[-.03,0,-.018,0,.012,0,-.018,0,-.03];
      const gain=[.71,.97,.66,.91,1,.92,.69,.97,.71];
      for(let k=0;k<8;k++) {
        const c=gain[k],d=gain[k+1];
        strip(l[k],l[k+1],color,heights[k],heights[k+1],r[k],r[k+1],[d,d,c,c]);
      }
    }
    const side=rail?1.28:.6;
    const rim=rail || lod!==0 ? 0:-.03;
    strip(p.l-side,p.l,0x392e21,-bank-.04,rim,q.l-side,q.l);
    strip(p.r,p.r+side,0x392e21,rim,-bank-.04,q.r,q.r+side);
    if(rail) b.tile=-1;
    if(rail && lod<2) {
      for(const d of [-.76,.76]) {
        strip(d-.055,d+.055,0x978a77,.24);
        strip(d-.055,d-.055,0x3a231a,.1,.24);
        strip(d+.055,d+.055,0x462c21,.24,.1);
      }
    } else if(!rail && lod===0) {
      for(const d of [-1,1]) {
        const c=d*p.u;
        const y=surface(a,c);
        if(j && j+1<n && y<surface(a-1,c) && y<surface(a+1,c)) {
          b.tile=-1;
          for(let k=0;k<9;k++) {
            const end=(angle:number):[number,number,number]=>[a+.59*Math.cos(angle),y-.009,c+.19*Math.sin(angle)];
            b.face(0x445359,[a,y-.009,c],end(k*.69813),end((k+1)*.69813));
          }
          b.tile=3;
        }
      }
    }
  }
  b.tile=-1;
  if(rail && lod===0) {
    for(let i=Math.ceil(s.offset/.64)*.64-s.offset;i<length;i+=.64) {
      const y=surface(i,0);
      b.tile=2;
      b.box(i,y-.07,0,.23,.18,2.67,rand()<.5?0x302017:0x3b3028);
      b.tile=-1;
      for(const d of [-.76,.76]) b.face(0x24201e,[i-.1,y+.12,d+.17],[i+.1,y+.12,d+.17],
        [i+.1,y+.12,d-.17],[i-.1,y+.12,d-.17]);
    }
  }
  if(lod<2 && (!rail || s.kind===13)) streetWire(b,s,rail?3.3:t+1.45);
}


// Beyond the road mesh only a narrow band of road colour survives.
// Follow the relief in short chords so hills do not cut long streets in two.
export function streetMark(b:Batch,s:Span) {
  const [x,z]=s.a,[u,v]=s.b,length=Math.hypot(u-x,v-z);
  const n=Math.ceil(length/15),r=3.7;
  b.frame(x,0,z,Math.atan2(v-z,u-x));
  for(let i=0;i<n;i++) {
    const a=i*length/n,c=(i+1)*length/n;
    const y=b.floor(a,0)+.36,t=b.floor(c,0)+.36;
    b.face(s.kind===10?0x312f2c:0x735c41,[a,y,r],[c,t,r],[c,t,-r],[a,y,-r]);
  }
}
