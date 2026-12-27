import { Batch, ground, type P } from './batch.ts';
import { mulberry32 } from '../noise.ts';
import { SALT } from '../seed.ts';

// Reuse the mapped hut's footprint and collider. The ridges are geometry
// so the corrugation continues round the corners and catches low sunlight.
export const cabin=[-282.5,-15841] as const;
export function station(b:Batch) {
  const [x,z]=cabin,h=ground(x,z),c=Math.cos(.94),s=Math.sin(.94);
  const rand=mulberry32(SALT^217189437);
  const point=(u:number,y:number,v:number):P=>[x+c*u-s*v,h+y,z+s*u+c*v];
  const iron=0x484239,trim=0x394f4e,paint=0x9baaa5,oxide=0x91472b;
  const w=1.65,d=1.1,eave=2.48;
  for(let side=0;side<4;side++) {
    const r=side%2?d:w;
    const at=(u:number,y:number,out=0):P=>side===0?point(u,y,-d-out):
      side===1?point(w+out,y,u):side===2?point(-u,y,d+out):point(-w-out,y,-u);
    const panel=(a:number,y:number,end:number,top:number,out:number,tint:number,gain=1)=>
      b.face(at(a,y,out),at(a,top,out),at(end,top,out),at(end,y,out),tint,-1,gain);
    panel(-r,-1,r,.24,.022,0x938e7e);
    panel(-r,.18,r,.24,.026,0x595949);
    b.beam(at(-r,.25,.036),at(r,.25,.036),.024,trim);
    const folds=Math.round(2*r/.11);
    for(let i=0;i<folds;i++) {
      const left=-r+2*r*i/folds,pitch=2*r/folds;
      const value=.88+.1*rand();
      for(let k=0;k<4;k++) {
        const u=left+pitch*k/4,v=u+pitch/4;
        const a=k===1 || k===2 ? .034 : .004,t=k===0 || k===1 ? .034 : .004;
        b.face(at(u,.24,a),at(u,eave,a),at(v,eave,t),at(v,.24,t),paint,-1,value*[.88,1,.79,.73][k]);
      }
      if(i%3===1) for(const y of [.38,1.28,2.32]) {
        const u=left+.375*pitch;
        if(rand()<.55) {
          const len=.025+rand()**3*.14;
          b.face(at(u-.015,y,.036),at(u,y+.014,.036),at(u+.014,y,.036),at(u,y-len,.036),oxide);
        }
        panel(u-.009,y-.009,u+.009,y+.009,.039,iron);
      }
    }
    b.beam(at(-r,.18,.018),at(-r,eave,.018),.045,trim);
    b.beam(at(-r-.06,eave,.03),at(r+.06,eave,.03),.058,iron);
    if(side%2) {
      b.face(at(-d,eave),at(0,eave+.53),at(d,eave),at(0,eave-.015),trim);
      for(let i=-2;i<=2;i++) panel(-.38,eave+.225+i*.043,.38,eave+.256+i*.043,.01,iron);
    }
    if(side===0) {
      panel(.17,.12,1.27,2.24,.052,iron);
      panel(.235,.19,1.205,2.185,.068,0x395758);
      for(const y of [.43,1.93]) panel(.25,y,.36,y+.047,.077,0x292e2c);
      b.beam(at(1.01,1.12,.103),at(1.14,1.12,.103),.017,0xceac73);
      // Two treads descend to the apron on the downhill side.
      for(let i=0;i<2;i++) {
        const reach=.36+i*.29,level=.16-i*.15;
        b.face(at(.12,level,.04),at(.12,level,reach),at(1.31,level,reach),at(1.31,level,.04),0xb2ab9d);
        panel(.12,-.6,1.31,level,reach,0x908d85);
        for(const u of [.12,1.31])
          b.face(at(u,level,i ? .36 : .04),at(u,level,reach),at(u,-.6,reach),at(u,-.6,i ? .36 : .04),0x827f74);
      }
      panel(-1.38,1,-.11,2.07,.054,iron);
      panel(-1.34,1.04,-.15,2.03,.066,0xd5caaa);
      for(const u of [-1.28,-.72]) {
        panel(u,1.11,u+.505,1.94,.072,0x314246);
        panel(u,1.57,u+.505,1.94,.074,0x709399);
        panel(u,1.56,u+.505,1.6,.076,0xc9bb99);
      }
      b.beam(at(-1.39,1.01,.085),at(-.1,1.01,.085),.046,trim);
    }
    for(let i=0;i<52;i++) {
      const u=(rand()*2-1)*r;
      if(side===0 && u>.05 && u<1.4) continue;
      const [X,,Z]=at(u,0,.12+rand()*.38);
      for(let j=0;j<5;j++) b.blade(X,ground(X,Z)-.045,Z,rand()*6.28,
        .14+.31*rand(),.13,.009,0x8c9049,.65+rand()*.4);
    }
  }
  for(const sign of [-1,1]) {
    const ridge=eave+.56,end=eave-.06;
    const edge=sign*(d+.21);
    b.face(point(-1.85,ridge,0),point(1.85,ridge,0),point(1.85,end,edge),point(-1.85,end,edge),0x694135);
    for(let i=0;i<=10;i++) {
      const u=-1.85+.37*i;
      b.beam(point(u,ridge,0),point(u,end,edge),i===0 || i===10 ? .04 : .009,iron);
    }
    b.beam(point(-1.86,end,edge),point(1.86,end,edge),.04,trim);
  }
  b.beam(point(-1.89,3.04,0),point(1.89,3.04,0),.05,iron);
}
