import { Batch } from './batch.ts';

const trim=[0xbfcac2,0x225674,0x2b624c,0x9eb6b2,0x407e86];
export function facade(b:Batch,w:number,d:number,h:number,wall:number,timber:boolean,rand:()=>number,near:boolean,door=true) {
  const {x,y,z,c,s}=b,angle=Math.atan2(s,c);
  const paint=trim[Math.floor(rand()*trim.length)];
  const storeys=Math.min(10,Math.max(1,Math.floor(h/3.05)));
  for(let i=0;i<(d?4:1);i++) {
    const width=i%2 ? d : w, f=(i%2?w:d)/2;
    b.frame(x,y,z,angle+i*Math.PI/2);
    const panel=(u:number,v:number,l:number,t:number,color:number,off=.02)=>{
      const r=l/2,k=f+off;
      b.face(color,[u-r,v,k],[u+r,v,k],[u+r,v+t,k],[u-r,v+t,k]);
    };
    // The plinth meets a narrow concrete apron. Sample in short sections
    // so the outer edge stays buried as the garden falls away.
    const l=-width/2,r=width/2;
    b.tile=3;
    b.face(0x302f2c,[l,-.64,f+.02],[r,-.64,f+.02],[r,.38,f+.02],[l,.38,f+.02],[.06,.06,1,1]);
    const pieces=Math.ceil(width/2.25);
    for(let j=0;j<pieces;j++) {
      const a=l+width*j/pieces,e=l+width*(j+1)/pieces;
      const u=f+.055,v=f+.52;
      const y=b.floor(a,u)+.1,t=b.floor(e,u)+.1;
      const p=b.floor(a,v)+.054,q=b.floor(e,v)+.054;
      b.face(0x38342c,[a,y,f],[e,t,f],[e,q,v],[a,p,v],[.13,.13,.96,.96]);
      b.face(0x241f18,[a,p,v],[e,q,v],[e,q-.18,v],[a,p-.18,v]);
    }
    b.tile=-1;
    panel(0,h-.22,width,.22,0x231c16);
    // Shadow boards and the exposed ends of the joists under the eave.
    if(near && storeys===1) {
      b.box(0,h-.14,f+.087,width,.12,.21,0x403127);
      for(let t=-width/2+.36;t<width/2-.16;t+=1.13)
        b.box(t,h-.26,f+.085,.11,.15,.2,0x39281e);
    }
    if(near && timber && width>2.4) {
      // Keep the curve shallow enough to clear the window reveals.
      b.tile=2;
      for(let j=.38;j<h-.38;j+=.215) {
        const k=f+.003,m=f+.032;
        b.face(wall,[l,j,k],[r,j,k],[r,j+.1,m],[l,j+.1,m],[.36,.36,.93,.93]);
        b.face(wall,[l,j+.1,m],[r,j+.1,m],[r,j+.21,k],[l,j+.21,k],[1,1,.68,.68]);
      }
      b.tile=-1;
      for(const sign of [-1,1]) b.box(sign*(width/2-.12),.33,f,.19,h-.33,.16,paint);
    }
    const n=Math.max(1,Math.floor(width/(storeys>1?3:2.65)));
    for(let row=0;row<storeys;row++) {
      for(let j=0;j<n;j++) {
        const u=((j+.5)/n-.5)*width,v=.98+row*3.06;
        if(door && !i && !row && j===0 && n>1) {
          panel(u,.28,1.12,2.15,0x211813,.06);
          if(near) {
            b.box(u,0,f+.47,1.85,.28,1.08,0x4b392c);
            b.box(u,2.47,f+.47,2,.14,1.24,0x282b27);
            for(const sign of [-1,1]) b.box(u+sign*.79,.27,f+.91,.085,2.2,.085,paint);
            panel(u,.31,.94,2,paint,.09);
            panel(u,1.28,.61,.77,0x12191c,.1);
          }
          continue;
        }
        if(h<2.7 || width<2) continue;
        const lit=rand()<.37;
        const key=lit?0x1000000:0;
        // Dark reveal around the casing, sky above a darker reflected yard.
        panel(u,v-.16,1.52,1.75,0x271c15,.039);
        panel(u,v-.11,1.43,1.61,paint,.05);
        panel(u,v-.026,1.22,1.38,0x1c1914,.06);
        b.face(key+0x314955,[u-.58,v,f+.069],[u+.58,v,f+.069],
          [u+.58,v+1.32,f+.069],[u-.58,v+1.32,f+.069],[.15,.13,1,.83]);
        if(storeys===1 && (j+i)%3!==2) {
          for(const side of [-1,1]) {
            const e=u+.565*side;
            b.face(key+0x847f6e,[e,v,f+.072],[e-side*.11,v,f+.072],
              [e-side*.22,v+1.28,f+.072],[e,v+1.28,f+.072],[.32,.46,.66,.4]);
          }
        }
        if(near) {
          panel(u,v,.053,1.35,0xbdb9a0,.086);
          panel(u,v+.91,1.19,.05,0xbdb9a0,.086);
          for(const side of [-1,1]) {
            panel(u+side*.647,v-.078,.034,1.49,0x9d9983,.09);
            if(storeys===1) panel(u+side*.66,v-.23,.14,.16,paint,.097);
          }
          b.box(u,v-.13,f+.11,1.62,.09,.24,paint);
          b.box(u,v+1.46,f+.1,1.67,.095,.23,paint);
          if(storeys===1) {
            for(let k=-3;k<=3;k++) {
              const a=u+k*.19;
              b.face(paint,[a-.11,v+1.5,f+.1],[a+.11,v+1.5,f+.1],[a,v+1.78-.05*Math.abs(k),f+.1]);
            }
          }
        }
      }
    }
  }
  b.frame(x,y,z,angle);
}
