// Three surveyed ruin footprints at the foot of Toratau. Only the roof
// profile and the end window are described. The yard plan is illustrative.
import { type Batch,ground,type P } from '../village/batch.ts';
import { beam } from '../village/lines.ts';
import type { House,Point } from '../village/data.ts';
import { yearNow } from './index.ts';
import { BUILT } from '../built/mask.ts';

export type AddSite=(x:number,z:number,draw:(b:Batch,lod:number)=>void)=>void;
const wood=0x493120, stone=0x655f4d;

export function remains(b:Batch,m:House,lod:number) {
  // (the standing walls of today are measured: src/built/walls.ts)
  if(lod>=3 || (yearNow>=BUILT && Math.hypot(m.x+372,m.z-344.5)<6))return;
  b.frame(m.x,ground(m.x,m.z),m.z,m.a);
  const roof=yearNow===1949, r=Math.min(5,m.d/2), end=m.w/2;
  const n=lod===0?Math.ceil(m.w/.35):lod===1?12:4;
  for(let i=0;i<n;i++){
    const a=m.w*i/n-end,d=a+m.w/n;
    const top=(x:number,v:number)=>b.floor(x,v)+(roof?Math.abs(v)<.01?1.5:.29:.24);
    for(const s of [-1,1]){
      const v=s*r,h=top(a,v),k=top(d,v);
      if(!roof && (Math.sin(i*37+s)>.71))continue;
      const edge=roof?0:Math.sin(i*17+s)*.12;
      b.face(stone,[a,h+edge,v],[d,k+edge,v],[d,k-.62,v],[a,h-.62,v]);
      if(roof){
        const tint=lod===0 && i%3===0?0x563f2b:wood;
        b.face(tint,[a,h,v],[d,k,v],[d,top(d,0),0],[a,top(a,0),0]);
      }else{
        const u=v-s*.54;
        b.face(0x827762,[a,h+edge,v],[d,k+edge,v],[d,k+edge,u],[a,h+edge,u]);
      }
    }
  }
  if(!roof)return;
  for(const x of [-end,end]){
    const g=b.floor(x,0);
    for(const v of [-r,r]){
      const k=b.floor(x,v);
      b.face(wood,[x,g+1.5,0],[x,k+.29,v],[x,k-.3,v],[x,g-.3,0]);
    }
    if(x>0 && lod<2){
      b.box(x+.03,g-.08,0,.12,.68,1.07,0x100e0a);
      for(const z of [-.58,0,.58])b.box(x+.12,g-.1,z,.09,.8,.075,0x664c34);
      for(const y of [0,.62])b.box(x+.12,g+y,0,.1,.078,1.24,0x624733);
      for(const z of [-.88,.88])b.box(x+.76,g-.23,z,1.47,.53,.25,stone);
      b.box(x+.88,g-.04,0,1.59,.1,1.5,0x1e180f);
    }
  }
}

function tower(b:Batch,x:number,z:number) {
  b.frame(x,ground(x,z),z,0);
  for(const s of [-1,1])for(const t of [-1,1]){
    b.box(s,b.floor(s,t)-.4,t,.18,6.7-b.floor(s,t),.18,wood);
    beam(b,[s,1,t],[-s,4,t],.063,wood);
    beam(b,[s,1,t],[s,4,-t],.063,wood);
  }
  b.box(0,4,0,2.52,1.13,2.52,wood);
  b.box(0,6.23,0,2.96,.18,2.96,0x352a21);
}

const TURN=Math.PI/14;
export function camp(add:AddSite) {
  const border:Point[]=[[-544,315],[-495,245],[-343,293],[-321,370],[-382,404],[-470,365]];
  border.forEach(([x,z],i)=>{
    const [u,v]=border[(i+1)%border.length];
    add(x,z,(b,lod)=>{
      if(yearNow!==1949 || lod>2)return;
      tower(b,x,z);
      b.frame(x,0,z,Math.atan2(v-z,u-x));
      const len=Math.hypot(u-x,v-z),n=Math.ceil(len/(lod===0?.22:5));
      for(let j=0;j<n;j++){
        const l=j*len/n,r=(j+1)*len/n;
        if((i===1 || i===4) && Math.abs(l-len/2)<3)continue;
        const y=b.floor(l,0),h=b.floor(r,0);
        b.face(j%3===1?0x39281b:wood,[l,y-.4,0],[r,h-.4,0],[r,h+2.6,0],[l,y+2.6,0]);
        if(lod===0 && j%12===0)b.box(l,y-.22,0,.15,3.64,.19,0x332219);
        if(lod===1 || (lod===0 && j%12===0)){
          const d=lod===0?Math.min(len,l+12*len/n):r;
          for(const w of [2.73,2.98,3.26])beam(b,[l,y+w,0],[d,b.floor(d,0)+w,0],.012,0x332b26);
        }
      }
    });
  });
  add(-423,328,(b,lod)=>{
    if(yearNow!==1949 || lod>2)return;
    b.frame(-423,ground(-423,328),328,.46);
    // Pale slaking yard, small hand-stacked blocks and two unlit kilns.
    // The ground is white where the lime was worked and worn earth at the rim (a patch of cells had a ruler's edge).
    const R=6,around=28;
    const rim=(i:number)=>1+.13*Math.sin(i*TURN*3+1.7)+.09*Math.sin(i*TURN*5+.4)+.05*Math.sin(i*TURN*11);
    const spot=(k:number,i:number):P=>{
      const r=k/R*rim(i%around),u=15.5*r*Math.cos(i*TURN),v=11.5*r*Math.sin(i*TURN);
      return [u,b.floor(u,v)+.075-.09*(k/R)**3,v];
    };
    const white=(k:number,i:number)=>(1.04-.55*(k/R)**1.6)*(1+.07*Math.sin(k*2.3+(i%around)*1.9));
    for(let k=0;k<R;k++)for(let i=0;i<around;i++)
      b.face(0x867757,spot(k+1,i),spot(k+1,i+1),spot(k,i+1),k?spot(k,i):undefined,
        [white(k+1,i),white(k+1,i+1),white(k,i+1),white(k,i)]);
    for(let i=0;i<14;i++)for(let j=0;j<3;j++){
      const x=i*.82-7,z=j*1.06-6;
      b.box(x,b.floor(x,z)-.13,z,.79,.87+.27*Math.cos(i*3+j),.96,(i+j)%2?0x978972:0x726962);
    }
    for(const x of [-6,6]){
      const y=b.floor(x,7);
      for(let j=0;j<12;j++){
        const a=j*Math.PI/6;
        const brick=(u:number,r:number,h:number):P=>[x+r*Math.cos(u),y+h,7+r*Math.sin(u)];
        const d=a+Math.PI/6;
        b.face(0x685343,brick(a,2.7,-.8),brick(d,2.7,-.8),brick(d,1.6,3.7),brick(a,1.6,3.7));
        b.face(0x978878,brick(a,1.6,3.7),brick(d,1.6,3.7),brick(d,1,3.7),brick(a,1,3.7));
      }
      b.box(x,y,9.36,1.24,1.32,.51,0x160f0b);
    }
  });
}
