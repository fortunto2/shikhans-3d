// One work item fits one 4x4 block. Input view selects the layer and mip.
// The two layouts follow the ASTC LDR and BPTC bitstream specifications.
@group(0) @binding(2) var<uniform> cutoff:f32;
override srgb: bool;
override cutout: bool;

fn expand(v:vec4u)->vec4f {return vec4f((v<<vec4u(1))|(v>>vec4u(6)));}
fn total(v:vec4u)->u32{return v.x+v.y+v.z;}

fn mode6(start:vec4u,end:vec4u,indices:array<u32,16>)->vec4u {
  // BC7 mode 6, four-bit indices with a shared low bit per endpoint.
  let swap=indices[0]>=8;
  let u=select(start,end,swap);let v=select(end,start,swap);
  let pa=select(0u,1u,dot(vec4f(u&vec4u(1)),vec4f(1))>=2.);
  let pb=select(0u,1u,dot(vec4f(v&vec4u(1)),vec4f(1))>=2.);
  let l=u>>vec4u(1);let h=v>>vec4u(1);
  var x=0u;var y=0u;
  for(var j=0u;j<8;j++){
    x|=indices[j]<<(4*j);y|=indices[j+8]<<(4*j);
  }
  if(swap){x=~x;y=~y;}
  return vec4u(64|(l.x<<7)|(h.x<<14)|(l.y<<21)|(h.y<<28),
    (h.y>>4)|(l.z<<3)|(h.z<<10)|(l.w<<17)|(h.w<<24)|(pa<<31),
    pb|((x&7)<<1)|(x&0xfffffff0u),y);
}

fn mode5(low:vec4u,high:vec4u,colour:u32,opacity:u32)->vec4u {
  var a=low;var b=high;var rgb=colour;var alpha=opacity;
  // BC7 mode 5 has two independent anchor bits, both implicit zero.
  if((rgb&2)!=0){let tmp=a;a=vec4u(b.rgb,a.w);b=vec4u(tmp.rgb,b.w);rgb=~rgb;}
  if((alpha&2)!=0){let tmp=a.w;a.w=b.w;b.w=tmp;alpha=~alpha;}
  rgb=(rgb&1)|((rgb>>1)&0x7ffffffe);
  alpha=(alpha&1)|((alpha>>1)&0x7ffffffe);
  return vec4u(32|(a.x<<8)|(b.x<<15)|(a.y<<22)|(b.y<<29),
    (b.y>>3)|(a.z<<4)|(b.z<<11)|(a.w<<18)|(b.w<<26),
    (b.w>>6)|(rgb<<2),(rgb>>30)|(alpha<<1));
}

@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u){
  let size=textureDimensions(src);
  if(any(id.xy*4>=size)){return;}
  let index=id.y*((size.x+63)/64*16)+id.x;
  var p:array<vec4f,16>;
  var mean=vec3f(0);
  var lo=255.;var hi=0.;
  for(var i=0u;i<16;i++){
    let xy=min(id.xy*4+vec2u(i%4,i/4),size-1);
    var v=textureLoad(src,xy,0);
    if(srgb){
      let c=v.rgb;
      v=vec4f(select(1.055*pow(c,vec3f(1./2.4))-0.055,c*12.92,c<=vec3f(0.0031308)),v.a);
    }
    v=floor(saturate(v)*255.+0.5);
    p[i]=v;mean+=v.rgb;
    lo=min(lo,v.a);hi=max(hi,v.a);
  }
  mean/=16.;
  var axis=vec3f(0);
  for(var i=0u;i<16;i++){
    let d=p[i].rgb-mean;
    if(dot(d,d)>dot(axis,axis)){axis=d;}
  }
  // Two power iterations on the RGB covariance. Keep alpha independent
  // because it encodes relief on bark and silhouette on the cutouts.
  for(var k=0;k<2;k++){
    var v=vec3f(0);
    for(var i=0u;i<16;i++){
      let d=p[i].rgb-mean;v+=dot(d,axis)*d;
    }
    axis=v*inverseSqrt(max(dot(v,v),1e-10));
  }
  var first=0.;var last=0.;
  for(var i=0u;i<16;i++){
    let d=dot(p[i].rgb-mean,axis);first=min(first,d);last=max(last,d);
  }
  var a=vec4u(vec3u(clamp(mean+axis*first+0.5,vec3f(0),vec3f(255))),u32(lo));
  var b=vec4u(vec3u(clamp(mean+axis*last+0.5,vec3f(0),vec3f(255))),u32(hi));
  if(astc&&all(a==b)){
    let v=a*257;
    dst[index]=vec4u(0xfffffdfcu,0xffffffffu,v.x|(v.y<<16),v.z|(v.w<<16));return;
  }
  let dual=astc&&lo<255.;
  if(dual||!astc){
    a=(a*127+127)/255;b=(b*127+127)/255;
    if(dual && cutout){
      // Replicating seven bits can move an endpoint across the cut by
      // one unit. Choose its neighbour on the correct side in that case.
      let low=u32(cutoff-select(1.,2.,cutoff>128.))/2;
      a.w=select(max(a.w,low+1),min(a.w,low),lo<cutoff);
      b.w=select(max(b.w,low+1),min(b.w,low),hi<cutoff);
    }
    if(!astc){a.w=u32(lo);b.w=u32(hi);}
  }
  // Reversed RGB sums mean blue contraction in ASTC.
  if(astc&&total(a)>total(b)){
    let tmp=a;a=vec4u(b.rgb,a.w);b=vec4u(tmp.rgb,b.w);
  }
  var base=vec4f(a);var tip=vec4f(b);
  if(dual||!astc){
    base=expand(a);tip=expand(b);
    if(!astc){base.w=lo;tip.w=hi;}
  }
  let dir=tip.rgb-base.rgb;
  let scale=dir/max(1.,dot(dir,dir));
  let q=select(3u,select(7u,2u,dual),astc);
  var rgb=0u;var alpha=0u;var w:array<u32,32>;
  for(var i=0u;i<16;i++){
    let r=u32(saturate(dot(p[i].rgb-base.rgb,scale))*f32(q)+0.5);
    var s=u32(saturate((p[i].a-base.a)/max(1.,tip.a-base.a))*f32(q)+0.5);
    if(cutout&&base.a<cutoff&&tip.a>=cutoff){
      let mid=select(select(21.,43.,s==2),32.,dual);
      if(s==0&&p[i].a>=cutoff){s=q;}
      else if(s==q&&p[i].a<cutoff){s=0;}
      else if(s>0&&s<q&&((base.a+(tip.a-base.a)*mid/64.>=cutoff-.5)!=(p[i].a>=cutoff))){
        s=select(s-1,s+1,p[i].a>=cutoff);
      }
    }
    w[2*i]=r;w[2*i+1]=s;
    rgb|=r<<(2*i);alpha|=s<<(2*i);
  }
  if((dual || !astc) && !cutout){
    var sx=0.;var xx=0.;var sv=vec4f(0);var xv=vec4f(0);
    var indices:array<u32,16>;
    var positions:array<f32,16>;
    var dualError=0.;
    for(var i=0u;i<16;i++){
      let r=u32(saturate(dot(p[i].rgb-base.rgb,scale))*select(15.,5.,astc)+0.5);
      let code=six(r);
      let t=select(f32(r)/15.,select(f32(r*13)/64.,1.-f32((5-r)*13)/64.,r>=3),astc);
      positions[i]=t;indices[i]=select(r,code,astc);
      sx+=t;xx+=t*t;sv+=p[i];xv+=t*p[i];
      let approx=mix(base,tip,vec4f(vec3f(f32(w[2*i])/f32(q)),f32(w[2*i+1])/f32(q)));
      let d=(p[i]-approx)*vec4f(1,1,1,.4);
      dualError+=dot(d,d);
    }
    let slope=(16.*xv-sx*sv)/max(16.*xx-sx*sx,0.001);
    let offset=(sv-slope*sx)/16.;
    let start=vec4u(clamp(offset+.5,vec4f(0),vec4f(255)));
    let end=vec4u(clamp(offset+slope+.5,vec4f(0),vec4f(255)));
    var err=0.;
    for(var i=0u;i<16;i++){
      let d=(p[i]-mix(vec4f(start),vec4f(end),positions[i]))*vec4f(1,1,1,.4);
      err+=dot(d,d);
    }
    if(err<dualError&&(!astc||total(start)<=total(end))){
      if(!astc){
        dst[index]=mode6(start,end,indices);
        return;
      }
      let h=group6(indices[0],indices[1],indices[2],indices[3],indices[4]);
      let j=group6(indices[5],indices[6],indices[7],indices[8],indices[9]);
      let k=group6(indices[10],indices[11],indices[12],indices[13],indices[14]);
      let l=group6(indices[15],0,0,0,0);
      dst[index]=vec4u(0x43|(12<<13)|(start.x<<17)|(end.x<<25),
        (end.x>>7)|(start.y<<1)|(end.y<<9)|(start.z<<17)|(end.z<<25),
        (end.z>>7)|(start.w<<1)|(end.w<<9)|reverseBits((k>>6)|(l<<7)),
        reverseBits(h|(j<<13)|(k<<26)));
      return;
    }
  }
  if(!astc){
    dst[index]=mode5(a,b,rgb,alpha);
  }else if(dual){
    // 32 interleaved trits occupy 52 bits, backwards from the block end.
    var x=0u;var y=0u;
    for(var i=0u;i<6;i++){
      let j=i*5;
      let t=trits(w[j],w[j+1],w[j+2],w[j+3],w[j+4]);
      if(i<4){x|=t<<(i*8);}else{y|=t<<((i-4)*8);}
    }
    y|=trits(w[30],w[31],0,0,0)<<16;
    dst[index]=vec4u(0x451|(12<<13)|(a.x<<17)|(b.x<<24)|(a.y<<31),
      (a.y>>1)|(b.y<<6)|(a.z<<13)|(b.z<<20)|(a.w<<27),
      (a.w>>5)|(b.w<<2)|(3<<10)|reverseBits(y),reverseBits(x));
  }else{
    // Opaque RGB can spend three bits per weight with exact endpoints.
    var x=0u;var y=0u;
    for(var i=0u;i<8;i++){x|=w[2*i]<<(3*i);y|=w[16+2*i]<<(3*i);}
    dst[index]=vec4u(0x53|(8<<13)|(a.x<<17)|(b.x<<25),
      (b.x>>7)|(a.y<<1)|(b.y<<9)|(a.z<<17)|(b.z<<25),
      (b.z>>7)|reverseBits(y>>8),reverseBits(x|(y<<24)));
  }
}
