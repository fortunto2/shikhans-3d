import { curves, pits } from './built/pitdata.ts';

// Sparse 32 m squares. Each nonempty square has a row and column of
// overlap so the four samples on a boundary agree from either side.
export const columns=128, rows=672, west=-2048, north=-20224;
const cells=new Map<number,number[]>();
for(let i=0;i<pits.length;i++) {
  const [x,z,r,d]=pits[i];
  if(!d) continue;
  const w=r*1.21+1;
  for(let j=Math.floor((z-w-north)/32);j<=(z+w-north)/32;j++)
    for(let k=Math.floor((x-w-west)/32);k<=(x+w-west)/32;k++) {
      const id=j*columns+k;
      let a=cells.get(id);
      if(!a) cells.set(id,a=[]);
      a.push(i);
    }
}

// Leave the existing bushes on the rim. Don't leave floating trunks
// where the coarse strip lost a depression between its samples.
export function insidePit(x:number,z:number) {
  if(x<west || x>=west+4096 || z<north || z>1200) return false;
  const a=cells.get(Math.floor((z-north)/32)*columns+Math.floor((x-west)/32));
  if(a) for(const i of a) {
    const [u,v,r]=pits[i];
    if((u-x)**2+(v-z)**2 < (1.16*r)**2) return true;
  }
  return false;
}

const tiles=new Map<number,Float32Array>();
export function bakePits() {
  if(tiles.size) return tiles;
  for(const [id,indices] of cells) {
    const h=new Float32Array(33*33);
    const ox=west+(id%columns)*32,oz=north+Math.floor(id/columns)*32;
    for(const i of indices) {
      const [x,z,r,d,k]=pits[i], curve=curves[k];
      for(let j=0;j<=32;j++) for(let l=0;l<=32;l++) {
        const u=ox+l-x,v=oz+j-z,dd=u*u+v*v;
        if(dd>=1.44*r*r) continue;
        // Keep the measured centre and perturb the rim only. The same
        // geological field persists when the planting seed changes.
        const a=Math.atan2(v,u);
        const t=Math.sqrt(dd)*10/(r*(1+.13*Math.sin(2*a+i*7.1)+.07*Math.sin(3*a-i*3.7)));
        if(t>=10) continue;
        const m=Math.floor(t),f=t-m;
        const value=d*(curve[m]+f*(curve[m+1]-curve[m]));
        h[j*33+l]=Math.max(h[j*33+l],value);
      }
    }
    tiles.set(id,h);
  }
  return tiles;
}

export function subsidence(x:number,z:number) {
  const u=x-west,v=z-north;
  if(u<0 || u>=4096 || v<0 || v>=rows*32) return 0;
  if(!tiles.size) bakePits();
  const a=tiles.get((v>>5)*columns+(u>>5));
  if(!a) return 0;
  const p=(v&31)*33+(u&31),s=u%1,t=v%1;
  return (a[p]*(1-s)+a[p+1]*s)*(1-t)+(a[p+33]*(1-s)+a[p+34]*s)*t;
}
