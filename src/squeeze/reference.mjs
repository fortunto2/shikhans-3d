// Independent bit reader/writer for the two LDR layouts used by blocks.wgsl.
const sum = v => v.reduce((a,b)=>a+b,0);
const dot = (a,b) => sum(a.map((x,i)=>x*b[i]));
const diff = (a,b) => a.map((x,i)=>x-b[i]);
const clip = x => Math.min(1,Math.max(0,x));
const expand = x => (x<<1)|(x>>6);
const quant = x => Math.round(x*127/255);
export function trits(a,b,c=0,d=0,e=0) {
  const low = c!==2 ? a+4*b+16*c : b!==2 ? 3+4*a+16*b : 12+a;
  return e!==2 ? low+32*d+128*e : d!==2 ? low+96+128*d : (low&3)+28+((low&28)<<3);
}
export function unpack(t) {
  const pair = (t&28)===28;
  const c = pair ? ((t>>3)&28)|(t&3) : t&31;
  const high = pair ? [2,2] : (t&96)===96 ? [t>>7,2] : [(t>>5)&3,t>>7];
  return [...((c&3)===3 ? [(c>>2)&3,c>>4,2] : (c&12)===12 ? [c&3,2,2] : [c&3,(c>>2)&3,c>>4]),...high];
}
function fit(p) {
  const mean=[0,1,2].map(k=>sum(p.map(v=>v[k]))/16);
  const d=p.map(v=>diff(v.slice(0,3),mean));
  let axis=d.reduce((a,b)=>dot(a,a)>dot(b,b)?a:b);
  for(let i=0;i<2;i++){
    const w=d.map(v=>dot(v,axis));
    axis=mean.map((_,k)=>sum(d.map((v,j)=>v[k]*w[j])));
    const n=Math.sqrt(Math.max(1e-10,dot(axis,axis)));
    axis=axis.map(x=>x/n);
  }
  const proj=d.map(v=>dot(v,axis)), alpha=p.map(v=>v[3]);
  const end=f=>[...mean.map((x,k)=>Math.round(255*clip((x+axis[k]*f(...proj))/255))),f(...alpha)];
  return [end(Math.min),end(Math.max)];
}
function correlated(p,a,b,rgb,al,astc){
  const dir=diff(b,a).slice(0,3);
  const r=p.map(v=>Math.round((astc?5:15)*clip(dot(dir,diff(v,a))/Math.max(1,dot(dir,dir)))));
  const t=r.map(i=>!astc?i/15:i<3?i*13/64:1-(5-i)*13/64);
  const sx=sum(t),xx=dot(t,t);
  const slope=a.map((_,k)=>{
    const values=p.map(v=>v[k]);
    return (16*dot(t,values)-sx*sum(values))/Math.max(16*xx-sx*sx,.001);
  });
  const offset=a.map((_,k)=>(sum(p.map(v=>v[k]))-slope[k]*sx)/16);
  const endpoint=t=>offset.map((x,k)=>Math.round(255*clip((x+slope[k]*t)/255)));
  const l=endpoint(0),h=endpoint(1);
  if(astc&&sum(l.slice(0,3))>sum(h.slice(0,3)))return;
  let dual=0,single=0;
  for(let i=0;i<16;i++)for(let k=0;k<4;k++){
    const w=k===3?.4:1;
    dual+=(w*(p[i][k]-a[k]-(b[k]-a[k])*(k===3?al:rgb)[i]/(astc?2:3)))**2;
    single+=(w*(p[i][k]-l[k]-(h[k]-l[k])*t[i]))**2;
  }
  if(single>=dual)return;
  return [l,h,astc?r.map(x=>x<3?2*x:11-2*x):r];
}

export function encode(p,astc,cutout=false,cutoff=128) {
  let bits=0n,n=0n;
  const put=(x,k)=>{bits|=BigInt(x)<<n;n+=BigInt(k)};
  let [a,b]=fit(p);
  const dual=astc&&a[3]!==255;
  const q=astc?(dual?2:7):3;
  if(astc&&a.every((v,k)=>v===b[k])){
    put(0xfffffdfc,32);put(0xffffffff,32);
    for(const x of a)put(x*257,16);
    return bits;
  }
  const alpha=[a[3],b[3]];
  a=a.map((x,k)=>dual||(!astc&&k<3)?expand(quant(x)):x);
  b=b.map((x,k)=>dual||(!astc&&k<3)?expand(quant(x)):x);
  if(dual&&cutout){
    const low=Math.floor((cutoff-(cutoff>128?2:1))/2);
    [a,b].forEach((v,i)=>v[3]=expand(alpha[i]<cutoff?Math.min(quant(v[3]),low):Math.max(quant(v[3]),low+1)));
  }
  if(astc&&sum(a.slice(0,3))>sum(b.slice(0,3)))for(let k=0;k<3;k++) [a[k],b[k]]=[b[k],a[k]];
  const dir=diff(b,a).slice(0,3);
  const rgb=p.map(v=>Math.round(q*clip(dot(dir,diff(v,a))/Math.max(1,dot(dir,dir)))));
  const al=p.map(v=>Math.round(q*clip((v[3]-a[3])/Math.max(1,b[3]-a[3]))));
  if(cutout&&a[3]<cutoff&&b[3]>=cutoff)for(let i=0;i<16;i++){
    const s=al[i],mid=dual?32:s===2?43:21;
    const covered=p[i][3]>=cutoff;
    if(s===0&&covered)al[i]=q;
    else if(s===q&&!covered)al[i]=0;
    else if(s>0&&s<q&&((a[3]+(b[3]-a[3])*mid/64>=cutoff-.5)!==covered))al[i]+=covered?1:-1;
  }
  if(!astc){
    const mode6=!cutout&&correlated(p,a,b,rgb,al,astc);
    if(mode6){
      let [l,h,w]=mode6;
      if(w[0]>=8){[l,h]=[h,l];w=w.map(x=>15-x)}
      put(64,7);
      for(let k=0;k<4;k++){put(l[k]>>1,7);put(h[k]>>1,7)}
      for(const v of [l,h])put(+(sum(v.map(x=>x&1))>=2),1);
      w.forEach((x,i)=>put(x,i?4:3));
      return bits;
    }
    for(const [w,l,h] of [[rgb,0,3],[al,3,4]])if(w[0]>1){
      for(let k=l;k<h;k++) [a[k],b[k]]=[b[k],a[k]];
      for(let i=0;i<16;i++)w[i]=3-w[i];
    }
    put(32,8);
    for(let k=0;k<4;k++)for(const v of [a,b])k===3?put(v[k],8):put(quant(v[k]),7);
    for(const w of [rgb,al]) w.forEach((x,i)=>put(x,i?2:1));
  }else{
    const fit6=dual&&!cutout&&correlated(p,a,b,rgb,al,astc);
    if(fit6){
      const [l,h,weights]=fit6;
      put(0x43,13);put(12,4);
      for(let k=0;k<4;k++){put(l[k],8);put(h[k],8)}
      let at=127n;
      const bit=v=>{bits|=BigInt(v&1)<<at--};
      for(let i=0;i<16;i+=5){
        const g=weights.slice(i,i+5);
        let T=trits(...g.map(x=>x>>1),0);
        g.forEach((v,j)=>{
          bit(v);
          for(let k=0;k<[2,2,1,2,1][j];k++){bit(T);T>>=1}
        });
      }
      return bits;
    }
    put(dual?0x451:0x53,13);put(dual?12:8,4);
    for(let k=0;k<(dual?4:3);k++)for(const v of [a,b])dual?put(quant(v[k]),7):put(v[k],8);
    if(dual){n=74n;put(3,2)}
    let i=127n;
    const rev=(x,len)=>{for(let j=0;j<len;j++) bits|=BigInt((x>>j)&1)<<i--};
    if(dual){
      const w=rgb.flatMap((v,i)=>[v,al[i]]);
      for(let j=0;j<32;j+=5)rev(trits(...w.slice(j,j+5)),j===30?4:8);
    }else for(const x of rgb)rev(x,3);
  }
  return bits;
}
export function decode(bits,astc){
  let n=0n,i=127n;
  const get=k=>{const x=Number((bits>>n)&((1n<<BigInt(k))-1n));n+=BigInt(k);return x};
  const rev=k=>{let v=0;for(let j=0;j<k;j++)v|=Number((bits>>i--)&1n)<<j;return v};
  const mode=get(astc?13:8),dual=mode===0x451,six=mode===0x43;
  if(!astc&&(mode&127)===64){
    n=7n;
    const endpoints=Array.from({length:4},()=>[get(7)*2,get(7)*2]);
    const p=get(1),q=get(1);
    return Array.from({length:16},(_,i)=>{
      const w=[0,4,9,13,17,21,26,30,34,38,43,47,51,55,60,64][get(i?4:3)];
      return endpoints.map(([x,y])=>Math.round(((x+p)*(64-w)+(y+q)*w)/64));
    });
  }
  if(mode===0x1dfc){n=64n;const v=[get(16),get(16),get(16),get(16)].map(x=>x/257);return Array(16).fill(v)}
  if(astc)get(4);
  const ends=Array.from({length:4},(_,k)=>[0,1].map(()=>dual||(!astc&&k<3)?expand(get(7)):astc&&!six&&k===3?255:get(8)));
  const weights=[];
  if(dual)for(let j=0;j<7;j++)weights.push(...unpack(rev(j===6?4:8)));
  if(six)for(let j=0;j<16;j+=5){
    const low=[];
    let T=0,shift=0;
    for(let k=0;k<Math.min(5,16-j);k++){
      low.push(rev(1));
      const count=[2,2,1,2,1][k];
      T|=rev(count)<<shift;shift+=count;
    }
    const high=unpack(T);
    low.forEach((v,k)=>weights.push([0,64,12,52,25,39][2*high[k]+v]));
  }
  const bc=()=>Array.from({length:16},(_,j)=>[0,21,43,64][get(j?2:1)]);
  const rgb=astc?[]:bc(),alpha=astc?[]:bc();
  return Array.from({length:16},(_,j)=>{
    const s=six?weights[j]:dual?32*weights[j*2]:astc?[0,9,18,27,37,46,55,64][rev(3)]:rgb[j];
    const t=dual?32*weights[j*2+1]:astc?s:alpha[j];
    return ends.map(([a,b],k)=>Math.round(a+(b-a)*(k===3?t:s)/64));
  });
}
