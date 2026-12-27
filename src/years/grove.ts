import { autumnAt,withAutumn } from '../autumn-cpu.ts';
import { HILLS } from '../hill.ts';
import { heightAt,fbm,mulberry32 } from '../noise.ts';
import type { PlantConfig } from '../planting.ts';
import { occupied } from '../village/mask.ts';
import { bank } from '../river/course.ts';
import { coverAt } from '../valley.ts';
import { local,woodland } from './skin.ts';

// Called in a plant worker *after* all the original draws. Cutting a tree
// must never move its neighbour. The additions have a separate stable seed.
export function grow(out:number[],cfg:PlantConfig,tree:boolean,x0:number,z0:number,side:number,id:number){
  const m=cfg.mask!, [cx,cz]=HILLS.shakhtau.at;
  const bare=(x:number,z:number)=>local(m,x,z,0)>.32 || local(m,x,z,1)>.25 || local(m,x,z,2)>.48;
  let end=0;
  for(let i=0;i<out.length;i+=8){
    const x=out[i],z=out[i+2];
    if(bare(x,z) || local(m,x,z,4)>.45)continue;
    if(end!==i)out.copyWithin(end,i,i+8);
    end+=8;
  }
  out.length=end;
  const rnd=mulberry32(cfg.salt ^ Math.imul(id+1,0x85ebca6b) ^ (tree?113:179));
  const density=tree?cfg.treeDensity:cfg.bushDensity;
  const n=Math.min(tree?76:55,Math.floor(side*Math.sqrt(density)));
  if(!n)return;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=x0+(i+.08+.84*rnd())*side/n,z=z0+(j+.08+.84*rnd())*side/n;
    const draw=rnd(),species=rnd(),size=rnd(),angle=rnd()*6.28,tint=rnd();
    const grove=local(m,x,z,3),hill=local(m,x,z,4);
    const woods=woodland(m,x+cx,z+cz)*(1-hill);
    const density=tree?grove*.84+woods*.29:hill*(.12+.43*grove)+woods*.17;
    if(draw>density*1.5 || bare(x,z))continue;
    const cluster=fbm(x/59,z/59,3);
    if(draw>density*Math.max(0,Math.min(1.5,cluster*3.2-.62)))continue;
    // (the Seleuk is in the cover, not among the courses of bank())
    if(occupied(x,z) || (bank(x,z)?.d??100)<6 || coverAt(x,z,3)>.02)continue;
    const name=tree?(species+cluster*.32>.66?'Oak Stand':'Maple Norway'):'Bush Spiraea';
    const type=cfg.names[name];
    if(type===undefined)continue;
    const scale=tree?Math.min(1.18,(6+10*size)*(.72+.28*grove)/cfg.heights[type]):.34+.44*size;
    out.push(x,heightAt(x,z)-(tree?.25:.12),z,scale,Math.cos(angle),Math.sin(angle),type,
      withAutumn(tint*6.28,autumnAt(x,z,tint,name)));
  }
}
