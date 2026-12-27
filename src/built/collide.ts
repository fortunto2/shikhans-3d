import { clearWalls } from '../village/collide.ts';
import { hill } from '../hill.ts';
import { BUILT } from './mask.ts';
import { yearNow } from '../years/index.ts';
import { places } from './places.ts';
import { walls } from './walls.ts';

const barriers=walls.slice();
for(const [key,x,z,bearing] of places) {
  const car=key.startsWith('car'), fence=key==='fence0';
  const length=car?1.28:fence?1.5:0, t=bearing*Math.PI/180;
  const radius=car?1:fence ? .065:
    /^(lamp|spruce|pole|sign)/.test(key) ? .16:0;
  // Benches close alternate sides. The other four sides are open.
  if(key==='pavilion0') {
    for(let j=0;j<4;j++) {
      const angle=t+Math.PI*(.25+j*.5);
      const a=angle-Math.PI/8,b=angle+Math.PI/8;
      barriers.push([x+3.55*Math.cos(a),z+3.55*Math.sin(a),x+3.55*Math.cos(b),z+3.55*Math.sin(b),.34]);
    }
  }
  const a=Math.sin(t)*length, b=-Math.cos(t)*length;
  if(radius) barriers.push([x-a,z-b,x+a,z+b,radius]);
  if(key==='letters0') barriers.push([x-7*Math.cos(t),z-7*Math.sin(t),x+7*Math.cos(t),z+7*Math.sin(t),.52]);
}

// The village collision index was already baked before westGate ran.
// No other house intersects this square around the removed proxy.
export function clearSettlement(p:{x:number,z:number},room:number) {
  if(yearNow>=BUILT && Math.abs(p.x+hill.at[0]+378)<24 && Math.abs(p.z+hill.at[1]-345)<22) return false;
  if(Math.abs(p.x+hill.at[0]+832.5)<7 && Math.abs(p.z+hill.at[1]+285.5)<7) return false;
  return clearWalls(p,room);
}

export function clearBuilt(p:{x:number,z:number},room:number) {
  let x=p.x+hill.at[0], z=p.z+hill.at[1];
  if(!(Math.abs(x+380)<24 && Math.abs(z-345)<22) &&
     !(Math.abs(x+820)<180 && Math.abs(z+260)<80)) return false;
  let hit=false;
  for(const [a,b,c,d,w] of barriers) {
    const u=c-a,v=d-b,r=w+room;
    if(Math.abs(x-a)>Math.abs(u)+r || Math.abs(z-b)>Math.abs(v)+r) continue;
    const t=Math.min(1,Math.max(0,((x-a)*u+(z-b)*v)/(u*u+v*v||1)));
    const dx=x-a-u*t,dz=z-b-v*t,h=Math.hypot(dx,dz);
    if(h>=r) continue;
    x+=h?dx*(r/h-1):r;
    z+=h?dz*(r/h-1):0;
    hit=true;
  }
  if(hit) { p.x=x-hill.at[0]; p.z=z-hill.at[1]; }
  return hit;
}
