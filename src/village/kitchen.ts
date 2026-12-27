import type { Batch } from './batch.ts';

// The rear strip of an allotment follows the slope in short runs.
export function kitchen(b:Batch,r:number,back:number,room:number,rand:()=>number,near:boolean) {
  const rows=Math.floor(4+rand()*6);
  const width=(r-.9)/rows;
  const color=[0x263214,0x2e3816,0x36431b,0x4c4b22,0x312217];
  const len=room*(.74+rand()*.25);
  // A strip of worked earth shows between rows. Break it at the same
  // stations as the plants to keep them above the soil on slopes.
  b.tile=3;
  for(let i=0;i<4;i++) {
    const a=back-i*len/4,e=a-len/4,l=-r+.37;
    b.face(0x38271a,[l,b.floor(l,a)+.07,a],[0,b.floor(0,a)+.07,a],
      [0,b.floor(0,e)+.07,e],[l,b.floor(l,e)+.07,e]);
  }
  b.tile=-1;
  for(let j=0;j<rows;j++) {
    const x=-r+.6+j*width,d=width*.74,col=color[Math.floor(rand()*color.length)];
    for(let i=0;i<4;i++) {
      const a=back-i*len/4,e=a-len/4,y=b.floor(x,a)+.17,t=b.floor(x,e)+.17;
      b.face(col,[x,y,a],[x+d,y,a],[x+d,t,e],[x,t,e]);
      if(near) b.face(col,[x,y,a],[x+d*.48,y+.21,a],[x+d*.48,t+.21,e],[x,t,e]);
    }
  }
  const x=r*.5,y=b.floor(x,back-3);
  const kind=rand();
  if(kind<.28) {
    // Galvanised hoops under translucent-looking milky polycarbonate.
    for(let j=0;j<8;j++) {
      const a=j*Math.PI/8,e=a+Math.PI/8;
      const l=x+1.53*Math.cos(a),u=x+1.53*Math.cos(e);
      const h=y+2.14*Math.sin(a),t=y+2.14*Math.sin(e);
      b.face(j%2?0x7e9286:0x94a5a0,[l,h,back],[u,t,back],[u,t,back-6],[l,h,back-6]);
      b.face(0x5c7065,[x,y,back],[l,h,back],[u,t,back]);
      if(near) for(let k=0;k<=6;k++)
        b.face(0x373c37,[l,h+.018,back-k],[u,t+.018,back-k],[u,t+.018,back-k-.055],[l,h+.018,back-k-.055]);
    }
  } else if(kind<.71) {
    b.box(x,y-1,back-3,3.6,3.35,4.45,0x37251a);
    b.box(x,y+2.35,back-3,4,.17,4.9,0x46423a);
    if(kind<.52) b.box(x+1,y+2.5,back-4,.26,1.12,.26,0x201c19);
    if(near) {
      b.box(x,y,back-.74,1.26,2,.1,0x241913);
      for(let j=0;j<7;j++) for(let i=0;i<9;i++)
        b.box(x+2.24,y+j*.167,back-4+i*.185,.83,.146,.165,(i+j)%3?0x583821:0x754f2c);
    }
  } else if(kind<.9) {
    for(let i=0;i<12;i++) {
      const a=i*Math.PI/6,e=a+Math.PI/6;
      b.face(i%2?0x725225:0x8d6c36,[x+1.6*Math.cos(a),y-.16,back-3+1.6*Math.sin(a)],
        [x+1.6*Math.cos(e),y-.16,back-3+1.6*Math.sin(e)],[x,y+3.12,back-3]);
    }
  } else {
    b.box(x,y-.35,back-3,1.5,1.25,1.5,0x514336);
    for(const k of [-.64,.64]) b.box(x+k,y+.85,back-3,.13,1.26,.13,0x2a2118);
    b.box(x,y+2.1,back-3,1.87,.14,1.85,0x473028);
  }
}

