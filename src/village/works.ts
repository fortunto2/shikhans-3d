import type { Vector2 } from 'three/webgpu';
import type { Batch } from './batch.ts';
import type { House } from './data.ts';
import { SALT } from '../seed.ts';
import { mulberry32 } from '../noise.ts';

// Keep the equipment inside the roof on the stepped industrial outlines.
// A bay needs free space at both ends and on either side.
export function worksRoof(b:Batch,m:House,ring:Vector2[],y:number) {
  const inside=(x:number,z:number)=>{
    let covered=false;
    for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const p=ring[i],q=ring[j];
      if((p.y>z)!==(q.y>z) && x<p.x+(z-p.y)*(q.x-p.x)/(q.y-p.y)) covered=!covered;
    }
    return covered;
  };
  const rand=mulberry32(m.id^SALT);
  let stack=false;
  for(let z=-m.d/2+8;z<m.d/2-5;z+=16) {
    for(let x=-m.w/2+15;x<m.w/2-13;x+=28) {
      if(!inside(x-12,z-3) || !inside(x+12,z+3) || !inside(x,z)) continue;
      // Raised daylight strips alternate with low roof vents and sheet laps.
      const k=rand();
      if(k<.24) {
        b.box(x,y,z,4,1.7,3,0x403f39,0x908b78);
        if(!stack) {
          stack=true;
          for(let i=0;i<6;i++) b.box(x,y+1.7+i*4,z,1.7,4,1.7,i%2?0x862f1c:0xb2ac98);
        }
      } else if(k<.88) {
        b.box(x,y,z,23,.85,3.7,0x262e30,k<.44?0x6d7876:0x4a5559);
        for(let i=-2;i<=2;i++) b.box(x+i*4.4,y+.85,z,.29,.13,3.7,0x383933);
      }
      b.face(0x363632,[x-14,y+.06,z+5.5],[x+14,y+.06,z+5.5],[x+14,y+.06,z+5],[x-14,y+.06,z+5]);
    }
  }
}

