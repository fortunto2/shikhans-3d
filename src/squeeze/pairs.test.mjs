import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forestFloor } from '../ground/floor-maps.ts';
import { LEAF_KINDS, leafLayer } from '../ground/floor-leaves.ts';
import { trits, unpack } from './reference.mjs';

// Fit the two legal BC4 palettes, one with a reserved zero for empty
// leaf texels. Try both neighbouring end bins before solving for endpoints.
function fit(lane) {
  let best=Infinity, result;
  for(const sparse of [false,true]){
    const a=Math.min(...lane.map(x=>sparse&&!x?255:x)), b=Math.max(...lane);
    if(a>b)continue;
    const n=sparse?5:7;
    for(let start=0;start<5;start++){
      let lo=a+(b-a)/n*(start===1?.45:start===2?-.6:0);
      let hi=b+(b-a)/n*(start===3?-.45:start===4?.6:0);
      for(let pass=0;pass<3;pass++){
        const q=x=>Math.max(0,Math.min(255,Math.round(x)));
        lo=q(lo);hi=q(hi);
        if(hi<lo)break;
        let err=0,sx=0,sy=0,xx=0,xy=0,m=0;
        for(const v of lane){
          if(sparse&&!v)continue;
          const t=Math.max(0,Math.min(n,Math.round((v-lo)*n/Math.max(hi-lo,1))));
          const d=v-Math.round(lo+(hi-lo)*t/n);
          err+=d*d;sx+=t;sy+=v;xx+=t*t;xy+=t*v;m++;
        }
        if(err<best){best=err;result=sparse?[lo,hi]:[hi,lo]}
        if(!best)return result;
        const det=m*xx-sx*sx;
        if(!det)break;
        const slope=(m*xy-sx*sy)/det;
        lo=(sy-sx*slope)/m;hi=lo+slope*n;
      }
    }
  }
  return result;
}

const expand = x => (x<<2)|(x>>4);
function encode(p, astc) {
  let bits=0n, pos=0n;
  const put=(x,n)=>{bits|=BigInt(x)<<pos;pos+=BigInt(n)};
  const w=[];
  if(astc){put(0x443,13);put(4,4)}
  for(let c=0;c<2;c++) {
    const lane=p.map(v=>v[c]);
    let a=Math.min(...lane),b=Math.max(...lane);
    if(!astc){
      const [u,v]=fit(lane);
      put(u,8);put(v,8);
      const n=u>v?7:5;
      a=Math.min(u,v);b=Math.max(u,v);
      for(const x of lane){
        const q=Math.min(n,Math.max(0,Math.round(n*(x-a)/Math.max(1,b-a))));
        put(u>v?(q===0?1:q===7?0:8-q):x===0?6:q===0?0:q===5?1:q+1,3);
      }
    }else{
      a=Math.round(a*63/255);b=Math.round(b*63/255);
      put(a,6);put(b,6);
      a=expand(a);b=expand(b);
      lane.forEach((v,i)=>{
        const q=Math.min(5,Math.max(0,Math.round(5*(v-a)/Math.max(1,b-a))));
        w[i*2+c]=q<3?2*q:11-2*q;
      });
    }
  }
  if(!astc)return bits;
  put(0,1);put(3,2);
  let at=127n;
  const bit=v=>{bits|=BigInt(v&1)<<at--};
  for(let i=0;i<32;i+=5){
    const g=w.slice(i,i+5);
    let t=trits(...g.map(v=>v>>1));
    g.forEach((v,j)=>{
      bit(v);
      for(let k=0;k<[2,2,1,2,1][j];k++){bit(t);t>>=1}
    });
  }
  return bits;
}
function decode(bits,astc){
  const take=n=>{const v=Number(bits&((1n<<BigInt(n))-1n));bits>>=BigInt(n);return v};
  const p=Array.from({length:16},()=>[0,0]);
  if(!astc){
    for(let c=0;c<2;c++){
      const b=take(8),a=take(8);
      for(const v of p){
        const j=take(3);
        v[c]=j===0?b:j===1?a:b<=a&&j>=6?(j-6)*255:Math.round(b+(j-1)*(a-b)/(b>a?7:5));
      }
    }
    return p;
  }
  if(take(13)!==0x443||take(4)!==4)throw Error('bad layout');
  const ends=Array.from({length:4},()=>expand(take(6)));
  if(take(3)!==6)throw Error('bad plane');
  let at=83n;
  const bit=()=>Number((bits>>at--)&1n);
  for(let i=0;i<32;i+=5){
    const low=[];
    let t=0,shift=0;
    for(let j=0;j<Math.min(5,32-i);j++){
      low.push(bit());
      for(let k=0;k<[2,2,1,2,1][j];k++)t|=bit()<<shift++;
    }
    const high=unpack(t);
    low.forEach((v,j)=>{
      const w=[0,64,12,52,25,39][v+2*high[j]], c=(i+j)%2;
      p[(i+j)>>1][c]=Math.round((ends[2*c]*(64-w)+ends[2*c+1]*w)/64);
    });
  }
  return p;
}
test('Two independent normal components, all four corners and constant blocks',()=>{
  for(const astc of [true,false]){
    const p=Array.from({length:16},(_,i)=>[255*(i&1),255*((i>>1)&1)]);
    for(const a of [p,Array(16).fill([65,195])])assert.deepEqual(decode(encode(a,astc),astc),a);
  }
});

function measure(px,astc,soil){
  let n=0,err=0,errZ=0;
  const p=Array.from({length:16},()=>[0,0]);
  // Decode every base-level block, including empty pixels.
  for(let y=0;y<1024;y+=4)for(let x=0;x<1024;x+=4){
    const start=4*(1024*y+x)+(soil?0:1);
    for(let i=0;i<16;i++){
      const j=start+4096*(i>>2)+4*(i&3);
      p[i][0]=px[j];p[i][1]=px[j+1];
    }
    const out=decode(encode(p,astc),astc);
    for(let i=0;i<16;i++){
      const [a,b]=out[i];
      err+=(a-p[i][0])**2+(b-p[i][1])**2;
      if(soil){
        const z=127.5+Math.sqrt(Math.max(0,127.5**2-(a-127.5)**2-(b-127.5)**2));
        errZ+=(z-px[start+4096*(i>>2)+4*(i&3)+2])**2;
      }
      n++;
    }
  }
  const db=(e,k)=>10*Math.log10(n*k*255**2/e);
  return { xy:db(err,2), xyz:db(err+errZ,3) };
}
test('Generated soil normals after independent two-plane decode and Z reconstruction',()=>{
  const px=forestFloor().normal;
  for(const astc of [true,false]){
    const m=measure(px,astc,true);
    console.log(astc?'ASTC':'BC5','soil XY',m.xy.toFixed(2),'XYZ',m.xyz.toFixed(2));
    assert.ok(m.xy>=36 && m.xyz>=36);
  }
});
for(const [k,name] of LEAF_KINDS.entries())test('Fallen '+name+' normal compression trial',()=>{
  const px=leafLayer(name,1024,41+k*100);
  const scores=[true,false].map(astc=>measure(px,astc,false).xy);
  console.log(name,'normal XY, ASTC / BC5',scores.map(x=>x.toFixed(2)).join(' / '));
  assert.ok(scores[1]>=36);
});
