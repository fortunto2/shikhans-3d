import { readSkins, tint, blendSkin, bytes } from './skin.ts';
import { HILLS } from '../hill.ts';
// Historical surfaces are offsets from the installed survey, never from a
// previous frame. A second request during a fade starts at the displayed shape.
import { grab } from '../grab.ts';
import type { FlyControls } from '../controls.ts';

export const years = [1949,1962,1975,1984,2012,2016,2022,2024];
// Only the eight dated surveys are in years.bin. Both earlier worlds
// use the intact hill and have an independent, reversible water clock.
export const today = 2024, reef=-293000000, ice=-20000;
export const timeline=[reef,ice,...years];
export let tide=0;
let tideFrom=0,tideTime=6;
export const ancient=()=>yearNow<0 || tide>0;
export const selectedYear=new Set<(date:number)=>void>();
export let yearNow = today, active = false, revision = 0, change = 0;
export const width = 689, depth = 513, count = width*depth, left = -1200, north = -1120;
export let houseDates:Uint8Array;
let stops: Int16Array[] | undefined, pending: Promise<void> | undefined;
let elapsed = 3, request = 0, begin: (()=>void) | undefined;
export let field: Float32Array<ArrayBuffer>, phase = 1;
let from: Float32Array, to: Int16Array;

async function load() {
  const b=await new Response(new Blob([await grab('./valley/years.bin')]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const header=new DataView(b);
  const offset=8+2*count*(years.length-1);
  if (header.getUint32(0)!==0x53484b33 || header.getUint16(4,true)!==width ||
      header.getUint16(6,true)!==depth || b.byteLength!==offset+bytes*years.length+4607) throw Error('Bad Shakhtau survey');
  const frames=years.map(()=>new Int16Array(count)), raw=new Uint8Array(b);
  for(let k=frames.length-2;k>=0;k--){
    const p=8+2*count*k, a=frames[k], next=frames[k+1];
    for(let i=0,v=0;i<count;i++){
      v=(v+raw[p+i]+(raw[p+i+count]<<8))&65535;
      a[i]=next[i]+v;
    }
  }
  readSkins(b,offset,years.length);
  houseDates=raw.slice(offset+bytes*years.length);
  field=new Float32Array(count);
  from=new Float32Array(count);
  stops=frames;
}

export async function setYear(year:number) {
  const id=++request, index=year===reef || year===ice?0:years.indexOf(year);
  if(index<0) throw RangeError('Unknown year '+year);
  if(yearNow===year) return;
  if(!stops) await (pending??=load().catch(e=>{pending=undefined;throw e;}));
  if(id!==request) return;
  tint(index);
  from.set(field);
  to=stops![index];
  active=true;
  tideFrom=tide;
  tideTime=tide===(year===reef?1:0)?6:0;
  yearNow=year;
  elapsed=phase=0;
  change++;
  begin?.();
  for(const f of selectedYear)f(year);
}
export const yearFrame=new Set<()=>void>();
export const moving=()=>elapsed<3 || tideTime<6;
export function advanceYear(dt:number) {
  if(!moving()) return;
  tideTime=Math.min(6,tideTime+Math.max(0,dt));
  if(tideTime>6-1e-8)tideTime=6;
  const u=tideTime/6;
  tide=tideFrom+((yearNow===reef?1:0)-tideFrom)*u*u*(3-2*u);
  if(elapsed===3 && tideTime<6)return;
  elapsed=Math.min(3,elapsed+Math.max(0,dt));
  if(elapsed>3-1e-8)elapsed=3;
  const t=elapsed/3;
  phase=t*t*(3-2*t);
  blendSkin(phase);
  const b=phase/16,a=1-phase;
  for(let i=0;i<count;i++) field[i]=from[i]*a+to[i]*b;
  active=yearNow!==today || moving();
  revision++;
  for(const f of yearFrame) f();
}

export function inPatch(x:number,z:number) {
  return x>=left && z>=north && x<left+4*(width-1) && z<north+4*(depth-1);
}

export function displacement(x:number,z:number) {
  if(!active || !inPatch(x,z))return 0;
  const u=(x-left)*.25,v=(z-north)*.25,i=u|0,j=v|0,k=j*width+i,f=u-i,g=v-j;
  return (field[k]*(1-f)+field[k+1]*f)*(1-g)+(field[k+width]*(1-f)+field[k+width+1]*f)*g;
}

let n=2401;
export function textureSize(size:number){ n=size; }

// Evaluate exactly the four stored texels, then interpolate as heightIn does.
// The second lattice spans the whole 12.8 by 33.6 km survey strip.
export function onGrid(x:number,z:number,wide:boolean,base:(x:number,z:number)=>number) {
  const sx=(wide?12800:3200)/(n-1),sz=(wide?33600:3200)/(n-1);
  const ox=wide?HILLS.shakhtau.at[0]:0,oz=wide?HILLS.shakhtau.at[1]+10400:0;
  const u=(x+ox)/sx,v=(z+oz)/sz,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
  const texel=(i:number,j:number)=>{
    const dx=i*sx-ox,dz=j*sz-oz;
    return Math.fround(Math.fround(base(dx,dz))+displacement(dx,dz));
  };
  return (texel(i,j)*(1-a)+texel(i+1,j)*a)*(1-b)+(texel(i,j+1)*(1-a)+texel(i+1,j+1)*a)*b;
}

// Move the support under a planted foot before gravity sees a gap. The eye
// filter should damp a step by the player, never delay the ground itself.
export function moveWithYear(c:FlyControls,dt:number) {
  if(!moving())return;
  c.settle();
  const p=c.camera.position,g=c.groundAt,ride=c.rides?.state;
  const before=g?.(p.x,p.z)??-Infinity;
  const planted=c.walking && c.vy<=0 && Math.abs(p.y-before-c.eye)<.08;
  advanceYear(dt);
  if(!g || !(planted || ride?.manner==='horse' || ride?.manner==='bike'))return;
  const shift=g(p.x,p.z)-before;
  if(shift)c.liftEye(shift);
}
export function bindYears(c:FlyControls) {
  let last=0;
  const tick=(now:number)=>{
    moveWithYear(c,Math.max(0,now-last)*.001);
    last=now;
    if(moving())requestAnimationFrame(tick);
    else last=0;
  };
  begin=()=>{if(!last){last=performance.now();requestAnimationFrame(tick);}};
}
