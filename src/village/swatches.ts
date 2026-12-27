import { DataTexture, RedFormat, RepeatWrapping, LinearMipmapLinearFilter, LinearFilter } from 'three/webgpu';
import { mulberry32 } from '../noise.ts';
import { SALT } from '../seed.ts';

// Four material swatches in one channel. Vertex colours tint them per house.
// One copy for a whole village including road, roof and wall weathering.
export function swatches() {
  const n=256, bytes=new Uint8Array(n*n*4),rand=mulberry32(471^SALT);
  const field=(size:number)=>{
    const grid=Array.from({length:size*size},()=>rand()-.5);
    const at=(x:number,y:number)=>grid[(x%size)+size*(y%size)];
    return (x:number,y:number)=>{
      const u=x*size/n,v=y*size/n,a=Math.floor(u),b=Math.floor(v);
      const p=u-a,q=v-b;
      return (at(a,b)*(1-p)+at(a+1,b)*p)*(1-q)+(at(a,b+1)*(1-p)+at(a+1,b+1)*p)*q;
    };
  };
  const broad=field(4),grain=field(32),chips=field(64);
  const bricks=Array.from({length:128},()=>rand()*58);
  for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
    const p=i+j*n,noise=40*broad(i,j)+26*grain(i,j)+18*(rand()-.5);
    const ridge=i%8;
    bytes[p]=Math.min(255,194+noise+(ridge===1?32:ridge===3?-68:0));
    const row=j>>4,u=(i+16*(row%2))%256;
    bytes[p+n*n]=Math.min(255,(j%16<2 || u%32<2 ? 136 : 151+bricks[row*8+(u>>5)])+noise);
    bytes[p+2*n*n]=Math.min(255,183+noise+28*chips(i>>2,j)+21*Math.sin(j*.53+grain(i,j)*3));
    const rut=Math.abs(broad(i,j)+.18*grain(i,j)+.08*chips(i,j));
    bytes[p+3*n*n]=Math.min(255,165+noise+66*chips(i,j)+68*(rand()-.5))*(rut<.016?.58:1);
  }
  const tex=new DataTexture(bytes,n,n*4,RedFormat);
  tex.wrapS=RepeatWrapping;
  tex.generateMipmaps=true;
  tex.minFilter=LinearMipmapLinearFilter;
  tex.magFilter=LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

