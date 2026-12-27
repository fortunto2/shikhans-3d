import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode, decode } from './reference.mjs';
import { growSprig, leafPixels, LEAF_KINDS } from '../forge/leaves.ts';
import { coverageScales } from '../nanite-lib/alpha.ts';
import { fillTransparent } from '../texture-pixels.ts';

for(const astc of [true,false]){
  const name=astc?'ASTC':'BC7';
  test(name+' flat and ramp',()=>{
    const flat=Array(16).fill([32,64,201,255]);
    assert.deepEqual(decode(encode(flat,astc,true),astc),flat);
    const ramp=Array.from({length:16},(_,i)=>[60+i%4*6,80+i%4*6,100+i%4*6,255]);
    const out=decode(encode(ramp,astc,true),astc);
    assert.ok(out.every((v,i)=>v.every((x,k)=>Math.abs(x-ramp[i][k])<=2)));
  });
}
// Tangent-space direction before the distance fade in sprayNormal.
const linear=Array.from({length:256},(_,i)=>i<=10?i/3294.6:((i/255+.055)/1.055)**2.4);
function direction(v){
  const x=(linear[v[0]]-.5)*2.44,y=(linear[v[1]]-.5)*2.44;
  const length=Math.hypot(x,y,1);
  return [x/length,y/length,1/length];
}
function measure(px,n,astc,scale) {
  let normal=0,visible=0,e=0,alpha=0,original=0,count=0,scaled=0,flips=0;
  const step=4;
  for(let y=0;y<n;y+=step)for(let x=0;x<n;x+=step){
    const p=Array.from({length:16},(_,i)=>{
      const at=4*(Math.min(n-1,y+(i>>2))*n+Math.min(n-1,x+(i&3)));
      return Array.from(px.subarray(at,at+4));
    });
    const d=decode(encode(p,astc,true,Math.ceil(127.5/Math.fround(scale))),astc);
    for(let i=0;i<16;i++){
      if(x+(i&3)>=n||y+(i>>2)>=n)continue;
      for(let k=0;k<3;k++)e+=(d[i][k]-p[i][k])**2;
      if(n===1024&&p[i][3]>=128){
        const a=direction(p[i]),b=direction(d[i]);
        for(let k=0;k<3;k++)normal+=(a[k]-b[k])**2;
        visible++;
      }
      original+=+(p[i][3]>=128);alpha+=+(d[i][3]>=128);count++;
      const before=p[i][3]*scale>=127.5, after=d[i][3]*scale>=127.5;
      scaled+=Number(after)-Number(before);
      if(before!==after)flips++;
    }
  }
  return {flips,normal:10*Math.log10(4*visible*3/normal),db:10*Math.log10(255**2*count*3/e),scaled:100*scaled/count,delta:100*(alpha-original)/count};
}
function half(px,n){
  const next=new Uint8ClampedArray(n*n);
  for(let y=0;y<n;y+=2)for(let x=0;x<n;x+=2)for(let k=0;k<4;k++){
    const a=4*(y*n+x)+k;
    next[y*n+x*2+k]=(px[a]+px[a+4]+px[a+4*n]+px[a+4*n+4])/4;
  }
  return next;
}
for(const kind of LEAF_KINDS)test(kind,()=>{
  let px=leafPixels(growSprig(kind,1),1024);
  fillTransparent(px);
  const scales=coverageScales(px,1024,11).map(Math.fround);
  const results=[[],[]];
  for(let n=1024;n>=1;n/=2){
    results.forEach((out,j)=>out.push(measure(px,n,!j,scales[out.length])));
    if(n>1)px=half(px,n);
  }
  for(const [i,r] of results.entries()){
    console.log(kind,i?'BC7':'ASTC',r[0].db.toFixed(2),r.map(m=>+m.delta.toFixed(3)).join(','));
    console.log(kind,i?"bc-scaled":"astc-scaled",r.map(m=>+m.scaled.toFixed(3)).join(","));
    console.log(kind,i?'bc-flips':'astc-flips',r.map(m=>m.flips).join(','));
    if(kind!=='pine'){
      console.log(kind,i?'BC-normal':'ASTC-normal',r[0].normal.toFixed(2));
      assert.ok(r[0].normal>=36);
    }
    assert.ok(r[0].db>=38);
    assert.deepEqual(r.map(m=>m.flips), Array(11).fill(0));
  }
});

// One 4x4 known answer per layer from our WebGPU forge (seed 1, 256,256).
// These test vectors exercise the bit layouts. The full-image PSNR probe
// samples every block on the GPU instead (?squeezecheck=1).
const bark = [
  'XmJG215iRt5fYkfgXmJG4V1gRdtiYkngZmRM5WVkTOZdXkXXY2BK3GhkTuhpZk/rYWFJ3GhlTuZsaFHsbmpT8A==',
  '497UuOXg1rjl4Na449/VuOHc0rbm4de25eDWtubi17bg3NG25N/VttzXzavj4Neu2dPKqt/c067Z1s6u3drRrg==',
  'YlBCmGhURpdnU0WVYU9BlWRRQ5tnU0WWZlJElGBOQJRlUUOYaFRGmGZSRJZfTD+OblpLoXBYR5prWUucYVZMmQ==',
  'wryx/8K8sv/CvbL/wr2y/8K8sf/CvbL/wr2y/8K9sv/CvLL/wr2y/8K9sv/CvbL/wr2y/8K9sv/CvbL/wr2y/w==',
  'cHBZ6m5tVupqalTia2tU5XZ1Xe93dV7xc3Fb6HFvWeh2dF7reXZh73p2YfB5dWDwfHpj84J+Z/mCfmj7gX1m+Q==',
  'oqWKkqOmi5KhpImSnqGHk6Woi5alqIyUo6eLk6GkiZOmqoyfpqmMnaSni5qipomYpamLpaSoiqSipomioaWIoQ==',
  'YGZK4GBmSuBjZ0ziYWZK4V1iR9VfYUnTYGJL1F9gSMteYEjPXl9JzWBgS85dWUKrYWNLz2VlTtVnZlDXaGZPzg==',
];
for(const [z,kind] of ['oak','birch','pine','marble','lime','aspen','willow'].entries()){
  test('bark '+kind,()=>{
    const px=Buffer.from(bark[z],'base64');
    assert.equal(px.length,64);
    const p=Array.from({length:16},(_,i)=>Array.from(px.subarray(i*4,i*4+4)));
    for(const astc of [true,false]){
      const block=encode(p,astc);
      const d=decode(block,astc);
      const e=d.reduce((s,v,i)=>s+v.slice(0,3).reduce((a,x,k)=>a+(x-p[i][k])**2,0),0);
      console.log('wood',kind,astc?'ASTC':'BC7',(10*Math.log10(48*255**2/e)).toFixed(2));
      assert.ok(e<=48*255**2/10**3.8);
    }
  });
}
