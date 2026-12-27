import { autumnAt,withAutumn } from '../autumn-cpu.ts';
import { piste } from '../built/mask.ts';
import { HILLS } from '../hill.ts';
import { fbm,heightAt,mulberry32 } from '../noise.ts';
import { clearance } from '../road/network.ts';
import { occupied } from '../village/mask.ts';
import type { PlantConfig } from '../planting.ts';

const BESIDE=60, LOOK=[25,50,80,115], WOOD=7;
const RAYS=Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)]);

/** The height of the wood round an open spot on the ski slopes, 0 where it is no clearing in a wood. */
export function woodRound(x:number,z:number,cover:(x:number,z:number)=>number) {
  if(cover(x,z)>=WOOD) return 0;
  let sides=0,tall=0;
  for(const [dx,dz] of RAYS) for(const d of LOOK) {
    const h=cover(x+dx*d,z+dz*d);
    if(h<WOOD) continue;
    sides++; tall+=h;
    break;
  }
  return sides>=5 ? tall/sides : 0;
}

/**
 * Kushtau before its ski slopes: the canopy map knows only today's hill, whose lanes are bare, so in every year of the past the cut stripes
 * stood there. They close with the wood of their own edges. That wood is a guess (no picture shows the slope before the lanes).
 */
export function closeOver(out:number[],cfg:PlantConfig,tree:boolean,x0:number,z0:number,side:number,id:number,cover:(x:number,z:number)=>number) {
  const [cx,cz]=HILLS.kushtau.at, rnd=mulberry32(cfg.salt ^ Math.imul(id+1,0x9e3779b1) ^ (tree?241:307));
  const n=Math.floor(side/(tree?6.2:9));
  for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
    const x=x0+(i+.06+.88*rnd())*side/n, z=z0+(j+.06+.88*rnd())*side/n;
    const draw=rnd(),species=rnd(),size=rnd(),angle=rnd()*6.28,tint=rnd();
    if(!piste(x+cx,z+cz,BESIDE) || clearance(x,z)<1.4 || occupied(x,z)) continue; // (this runs after the planting's own masks)
    const tall=woodRound(x,z,cover);
    if(!tall || draw>(tree?.86:.5)) continue;
    const stand=fbm(x/31-2.7,z/31+3.3,2);
    const name=!tree?'Bush Hazel':species>.9?'Birch Old':stand<.4?'Maple Norway':stand<.5?'Lime Small':stand<.6?'Oak Stand':'Aspen Tall';
    const type=cfg.names[name];
    if(type===undefined) continue;
    const scale=tree?Math.min(1.25,Math.max(.28,tall*(.62+.55*size)/cfg.heights[type])):.45+size*size;
    out.push(x,heightAt(x,z)-(tree?.25:.12),z,scale,Math.cos(angle),Math.sin(angle),type,withAutumn(tint*6.28,autumnAt(x,z,tint,name)));
  }
}
