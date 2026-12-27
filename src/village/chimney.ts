import type { Batch } from './batch.ts';
import { hill } from '../hill.ts';
import { SALT } from '../seed.ts';
import type { House } from './data.ts';

// Near the ridge the chimney meets the roof even on a steep hip.
export function chimney(b:Batch,m:House,h:number,rise:number,works:boolean,lod:number) {
  const r=(m.id^SALT)>>>0;
  if(works) {
    if(m.kind!==3 || r%5) return;
    const x=m.w*.32,z=-m.d*.24,top=h+12+r%17;
    for(let i=0;i<8;i++) {
      const a=i*Math.PI/4,c=a+Math.PI/4;
      const l=x+Math.cos(a)*.83,t=z+Math.sin(a)*.83;
      const u=x+Math.cos(c)*.83,v=z+Math.sin(c)*.83;
      for(let j=0;j<5;j++) {
        const y=h+j*(top-h)/5,end=y+(top-h)/5;
        b.face(j%2?0x968b76:0x632b20,[l,y,t],[u,y,v],[u,end,v],[l,end,t]);
      }
    }
  } else if(rise && m.d>4 && r%4) {
    const x=(r%3-1)*m.w*.13,z=m.d*.064,top=h+rise+.68;
    b.box(x,h-.2,z,.46,top-h+.2,.54,0x482719);
    b.box(x,top,z,.56,.135,.64,0x27231e);
    if(lod===0 && r%3===1) {
      const [u,v]=b.point(x,z);
      b.flues.push([u-hill.at[0],b.y+top+.15,v-hill.at[1]]);
    }
  }
}

