import type { PlantConfig } from '../planting.ts';
import { mulberry32 } from '../noise.ts';
import { hill } from '../hill.ts';
import { heightAt, kindAt, roadDistance } from '../valley.ts';
import { autumnAt, withAutumn } from '../autumn-cpu.ts';
import { occupied } from './mask.ts';
import { houses, type House } from './data.ts';

const sites=new Map<number,House[]>();
for(const m of houses) if(m.kind===1 && m.d>4 && m.w<25) {
  const k=Math.floor(m.x/512)+256*Math.floor(m.z/512);
  const group=sites.get(k) ?? [];
  group.push(m);
  sites.set(k,group);
}

if(typeof document==='undefined') houses.length=0;

// Reuse the forest's canopy models, wind and impostors. A compact open
// crown for fruit trees, tall local aspens for the poplars along the lane.
export function orchard(out:number[],cfg:PlantConfig,x0:number,z0:number,side:number,corner:boolean,radius:number) {
  const x1=x0+hill.at[0],z1=z0+hill.at[1];
  for(let i=Math.floor((x1-40)/512);i<=Math.floor((x1+side+40)/512);i++)
    for(let j=Math.floor((z1-40)/512);j<=Math.floor((z1+side+40)/512);j++)
      for(const m of sites.get(i+j*256) ?? []) {
        // A second pair on each side fills the strip behind the house.
        // Keep the sparse lots sparse and concentrate fruit trees together.
        const garden=mulberry32(m.id^cfg.salt^61917)()<.68;
        for(let k=0;k<(garden?8:4);k++) {
          const rand=mulberry32(m.id^cfg.salt^Math.imul(k+1,83171));
          if(rand()<(garden?.13:.45)) continue;
          const u=(k%2?1:-1)*(m.w/2+(k<4?3:10)+rand()*3),v=(k%4<2?1:-1)*(m.d/2+2+rand()*6);
          const x=m.x+u*Math.cos(m.a)-v*Math.sin(m.a)-hill.at[0];
          const z=m.z+v*Math.cos(m.a)+u*Math.sin(m.a)-hill.at[1];
          if(x<x0 || x>=x0+side || z<z0 || z>=z0+side || (Math.hypot(x,z)>radius)!==corner) continue;
          if(occupied(x,z) || kindAt(x,z)===4 || roadDistance(x,z)<1.9) continue;
          const fruit=rand()<(k<4?.49:.85),name=fruit?'Oak Open':rand()<.54?'Aspen Tall':'Birch Young',type=cfg.names[name];
          if(type===undefined) continue;
          const scale=(fruit?4+rand()*2.6:8+rand()*8)/cfg.heights[type],a=rand()*6.28;
          out.push(x,heightAt(x,z)-.16,z,scale,Math.cos(a),Math.sin(a),type,
            withAutumn(rand()*6.28,autumnAt(x,z,rand(),name)));
        }
      }
}

