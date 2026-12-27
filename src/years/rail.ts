import { hill } from '../hill.ts';
import { bank } from '../river/course.ts';
import { type Batch,ground,type P } from '../village/batch.ts';
import { beam } from '../village/lines.ts';
import { yearNow } from './index.ts';
import { east,west,trackZ } from './route.ts';
import type { AddSite } from './camp.ts';

let floor:((x:number,z:number)=>number)|undefined;
/** The page only installs this support when the village layer is present. */
export function trackFloor(x:number,z:number) {
  return yearNow===1949 && floor?floor(x+hill.at[0],z+hill.at[1]):-Infinity;
}

const timber=0x513421, iron=0x332c26;
function engine(b:Batch,y:number,near:boolean) {
  // +x faces the west bank. A small steam engine with three stone wagons.
  const wheel=(x:number,v:number,r:number)=>{
    const p=(u:number):P=>[x+r*Math.cos(u),y+r+r*Math.sin(u),v];
    for(let i=0;i<12;i++){
      b.face(0x321711,[x,y+r,v],p(i*Math.PI/6),p((i+1)*Math.PI/6));
      if(near)beam(b,p(i*Math.PI/6),p((i+1)*Math.PI/6),.036,iron);
    }
  };
  for(let i=0;i<4;i++){
    const x=-i*5.25;
    b.box(x,y+.56,0,4.96,.26,1.63,iron);
    b.box(x,y+.49,0,5.38,.12,.46,0x231711);
    for(const d of [-1,1]){
      for(const v of [-.45,.45])wheel(x+1.47*d,v,.32);
      if(i) {
        b.box(x,y+.84,d*.83,4.45,.97,.09,timber);
        b.box(x+d*2.14,y+.84,0,.11,.97,1.56,timber);
        if(near)for(let j=-2;j<=2;j++)b.box(x+j,y+.8,d*.9,.065,1.1,.055,iron);
      }
    }
    if(i)for(let j=-3;j<=3;j++){
      b.box(x+j*.55,y+1,Math.sin(j+i)*.08,.62,.86+.08*Math.sin(j*31+i),1.41,0xb7a381);
      if(near)for(let k=-1;k<=1;k++){
        const t=Math.sin(i*77+j*12+k*56),u=x+j*.56+.07*t,v=k*.42;
        const top:P=[u+.15*t,y+2.01+.11*t,v+.16*t];
        const p=(s:number):P=>[u+.37*Math.cos(s),y+1.76,v+.32*Math.sin(s)];
        for(let a=0;a<5;a++)b.face(t>.36?0xb8ac94:0x9d8e74,top,p(a*1.257),p((a+1)*1.257));
      }
    }
  }
  for(let i=0;i<12;i++){
    const p=(x:number,j:number):P=>[x,y+1.52+.66*Math.cos(j*Math.PI/6),.66*Math.sin(j*Math.PI/6)];
    b.face(0x171614,p(-1,i),p(2,i),p(2,i+1),p(-1,i+1));
    b.face(0x100f0d,[2,y+1.52,0],p(2,i),p(2,i+1));
  }
  if(near){
    for(const x of [-.81,.18,1.16,1.92])for(let i=0;i<12;i++){
      const p=(j:number):P=>[x,y+1.52+.68*Math.cos(j*Math.PI/6),.68*Math.sin(j*Math.PI/6)];
      beam(b,p(i),p(i+1),.036,0x38342c);
    }
    b.box(.12,y+2,0,.45,.5,.46,0x27241d);
    b.box(2.06,y+1.79,0,.21,.24,.31,0x573e20);
    for(const d of [-1,1]){
      b.box(1.4,y+.43,d*.7,.89,.46,.31,0x332821);
      b.box(-1.71,y+1.82,d*.98,1.28,.07,.085,0x665138);
      beam(b,[-.9,y+1.33,d*.73],[1.8,y+1.33,d*.73],.03,0x5b4933);
    }
  }
  b.box(1.44,y+2,0,.34,1.06,.34,0x191817);
  b.box(1.44,y+2.96,0,.54,.19,.54,0x221d1a);
  b.box(-1.66,y+.81,0,1.58,1.96,1.85,0x17251d);
  b.box(-1.66,y+2.77,0,2,.16,2.16,0x161616);
  for(const d of [-1,1]){
    b.box(-1.6,y+1.92,d*.94,.95,.62,.04,0x0a0e10);
    b.box(0,y+.33,d*.56,3.29,.085,.09,0x605648);
  }
}

export function railway(add:AddSite) {
  const step=5,n=(east-west)/step;
  const point=(i:number):[number,number]=>[east-i*step,trackZ(east-i*step)];
  let deck:number[]|undefined,bridge:boolean[]=[];
  function grade(){
    const water=Array.from({length:n+1},(_,i)=>{
      const [x,z]=point(i);
      return bank(x-hill.at[0],z-hill.at[1]);
    });
    bridge=water.map(b=>!!b && b.d<14);
    const h=water.map((b,i)=>Math.max(ground(...point(i))+.45,bridge[i]?b!.level+5:0));
    // The front of the train is on the trestle. Give all four vehicles
    // the same level deck, including the last 15 m of the approach.
    const end=bridge.lastIndexOf(true)+1,level=Math.max(...h.slice(796,end+1));
    for(let i=796;i<=end;i++)h[i]=level;
    // Limit grades in both directions, lifting the approaches on fill.
    for(let i=1;i<=n;i++)h[i]=Math.max(h[i],h[i-1]-.18);
    for(let i=n-1;i>=0;i--)h[i]=Math.max(h[i],h[i+1]-.18);
    floor=(x,z)=>{
      if(x<west || x>=east)return -Infinity;
      const u=(east-x)/step,i=Math.floor(u),t=u-i;
      const r=bridge[i]||bridge[i+1]?1.42:1.14;
      if(Math.abs(z-trackZ(x))>r)return -Infinity;
      return h[i]*(1-t)+h[i+1]*t+.14;
    };
    return h;
  }
  const [x,z]=point(0),angle=Math.atan2(trackZ(west)-z,west-x),len=Math.hypot(step,trackZ(x-step)-z);
  for(let k=0;k<n;k+=10){
    const [u,v]=point(k);
    add(u,v,(b,lod)=>{
      if(yearNow!==1949 || lod>2)return;
      const h=deck??=grade();
      b.frame(u,0,v,angle);
      for(let i=k;i<Math.min(n,k+10);i++){
        const a=(i-k)*len,e=a+len,y=h[i],t=h[i+1],over=bridge[i]||bridge[i+1];
        const r=over?1.42:1.14;
        b.face(over?timber:0x463a2b,[a,y,-r],[e,t,-r],[e,t,r],[a,y,r]);
        for(const d of [-1,1]){
          const j=r*d;
          if(!over){
            b.face(0x473a2d,[a,y,j],[e,t,j],[e,b.floor(e,j*2)-.3,j*2],[a,b.floor(a,j*2)-.3,j*2]);
          }else{
            b.box(a,y-.54,d,.45,.45,.45,timber);
            beam(b,[a,y-.31,d],[e,t-.31,d],.19,timber);
            const bottom=b.floor(a,d)-2;
            b.box(a,bottom,d,.33,y-bottom,.33,timber);
            const foot=Math.max(y-4,bottom+2.2);
            beam(b,[a,y-.29,d],[a,Math.max(y-4.2,b.floor(a,-d)+.2),-d],.085,0x392617);
            beam(b,[a,foot,d],[e,t-.4,d],.083,timber);
          }
          if(lod<2)beam(b,[a,y+.19,.375*d],[e,t+.19,.375*d],.049,0x766d60);
        }
        if(lod===0)for(let j=0;j<7;j++)b.box(a+len*j/7,y+(t-y)*j/7,0,.21,.14,over?2.85:1.46,timber);
        if(i===800)engine(b,y+.24,lod<2);
      }
    });
  }
}
