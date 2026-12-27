// Alpha-only fields in the colour half of the strip atlas. In metres from
// Shakhtau except for the woodland, which uses global strip coordinates.
import { replanted } from '../survey.ts';
const strip=replanted();
export const bytes=641*1681;
export let paint:Uint8Array<ArrayBuffer>, strength=0;
let start:Uint32Array, target:Uint32Array, out:Uint32Array;
let frames:Uint8Array[], was=0, aim=0, prev=-1, waterStart=1;
export let waterShare=1;

export function readSkins(b:ArrayBuffer,offset:number,n:number) {
  frames=Array.from({length:n},(_,i)=>{
    const data=new Uint8Array((bytes+3)&~3);
    data.set(new Uint8Array(b,offset+i*bytes,bytes));
    return data;
  });
  paint=new Uint8Array((bytes+3)&~3);
  paint.set(frames[n-1]);
  out=new Uint32Array(paint.buffer);
  start=out.slice();
}
export function stopSkin(i:number) {return frames[i];}
export function tint(i:number) {
  if(!strength)paint.set(frames.at(-1)!);
  start.set(out);
  target=new Uint32Array(frames[i].buffer);
  waterStart=waterShare;
  prev=-1;
  was=strength;
  aim=i===frames.length-1?0:1;
}
export function blendSkin(t:number) {
  strength=was+(aim-was)*t;
  const b=Math.round(t*256),a=256-b;
  // Let the water drain before the floor moves and fill the level bed last.
  waterShare=Math.max(waterStart*Math.max(0,1-t*512),1-(1-t)*512);
  if(prev===b)return;
  prev=b;
  // Two independent 8.8 fixed-point products in each 32-bit word.
  const m=0x00ff00ff;
  for(let i=0;i<out.length;i++){
    const x=start[i],y=target[i];
    const lo=(((x&m)*a+(y&m)*b+0x800080)>>>8)&m;
    const hi=(((x>>>8)&m)*a+((y>>>8)&m)*b+0x800080)&~m;
    out[i]=lo|hi;
  }
}
function sample(m:Uint8Array,u:number,v:number) {
  const i=u|0,j=v|0,k=j*641+i,dx=u-i,dz=v-j;
  return ((m[k]*(1-dx)+m[k+1]*dx)*(1-dz)+(m[k+641]*(1-dx)+m[k+642]*dx)*dz)/255;
}
export function local(m:Uint8Array,x:number,z:number,channel:number) {
  const u=(x+1120)/8,v=(z+1120)/8;
  return u<0 || v<0 || u>=319 || v>=255?0:channel<3?sample(m,u+320,v+channel*256):sample(m,u+(channel-3)*320,v+1360);
}
export function woodland(m:Uint8Array,x:number,z:number) {
  const u=(x+6400)/40,v=(z+27200)/40;
  const share=Math.min(1,(z-strip.north)/strip.fade,(strip.south-z)/strip.fade);
  return share<=0 || u<0 || u>=319 || v<0 || v>=839?0:sample(m,u,v)*share;
}
export function corridor(x:number,z:number) {
  const i=Math.max(0,Math.min(127,Math.floor((x+6400)/100)));
  const j=Math.max(0,Math.min(319,Math.floor((z+25600)/100)));
  const k=128*j+i;
  return paint[(1616+Math.floor(k/640))*641+k%640]>=128;
}

// Same samples as the loose-ground layer in datedGround.
export function screeAt(x:number,z:number) {
  const u=(x+1120)/4,v=(z+556)/12;
  return u<=0 || u>=319 || v<=0 || v>=75 ? 0 : sample(paint,320+u,768+v)*strength;
}
