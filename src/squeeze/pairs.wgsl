// Two unrelated components need two independent sequences of weights.
// BC5 is two BC4 blocks. ASTC mode 0x443 uses a pair of 4x4 grids,
// six weights per grid point and luminance-alpha endpoints (CEM 4).
// Fit both BC4 palettes. The second reserves 0 for the holes between
// needles. Try the neighbouring end bins then refit by least squares.
fn endpoints(p:array<vec2u,16>, c:u32, a:u32, b:u32)->vec2u {
  var best=1e9;var result=vec2u(b,a);
  for(var mode=0u;mode<2;mode++){
    let sparse=mode==1;
    let n=select(7.,5.,sparse);
    var m=a;
    if(sparse){
      if(a!=0||b==0){break;}
      m=b;
      for(var i=0u;i<16;i++){
        if(p[i][c]>0){m=min(m,p[i][c]);}
      }
    }
    let stepSize=f32(b-m)/n;
    for(var trial=0u;trial<5;trial++){
      var l=f32(m);var h=f32(b);
      if(trial==1){l+=stepSize*.45;}
      if(trial==2){l-=stepSize*.6;}
      if(trial==3){h-=stepSize*.45;}
      if(trial==4){h+=stepSize*.6;}
      for(var fit=0u;fit<3;fit++){
        l=clamp(floor(l+.5),0.,255.);
        h=clamp(floor(h+.5),0.,255.);
        if(h<l){break;}
        var sx=0.;var sy=0.;var xx=0.;var xy=0.;var count=0.;var err=0.;
        for(var i=0u;i<16;i++){
          let v=f32(p[i][c]);
          if(sparse&&v==0.){continue;}
          let t=clamp(floor((v-l)*n/max(1.,h-l)+.5),0.,n);
          let d=v-floor(l+(h-l)*t/n+.5);
          err+=d*d;sx+=t;sy+=v;xx+=t*t;xy+=t*v;count+=1.;
        }
        if(err<best){
          best=err;
          result=select(vec2u(u32(h),u32(l)),vec2u(u32(l),u32(h)),sparse);
          if(err==0.){return result;}
        }
        let det=count*xx-sx*sx;
        if(det==0.){break;}
        let slope=(count*xy-sx*sy)/det;
        l=(sy-sx*slope)/count;h=l+n*slope;
      }
    }
  }
  return result;
}
fn bc4(p:array<vec2u,16>, c:u32, a:u32, b:u32)->vec2u {
  let e=endpoints(p,c,a,b);
  let sparse=e.x<=e.y;
  var x=e.x|(e.y<<8);var y=0u;
  let lo=min(e.x,e.y);let hi=max(e.x,e.y);
  let n=select(7u,5u,sparse);let d=max(1u,hi-lo);
  for(var i=0u;i<16;i++){
    let v=p[i][c];
    let w=((clamp(v,lo,hi)-lo)*n+d/2)/d;
    var j=select(select(8-w,1u,w==0),0u,w==7);
    if(sparse){
      j=select(select(w+1,0u,w==0),1u,w==5);
      if(v==0){j=6;}
    }
    let shift=16+3*i;
    if(shift<32){x|=j<<shift;}
    if(shift==31){y|=j>>1;}
    if(shift>=32){y|=j<<(shift-32);}
  }
  return vec2u(x,y);
}
fn pairs(origin:vec2u)->vec4u {
  var p:array<vec2u,16>;
  var a=vec2u(255);var b=vec2u(0);
  for(var i=0u;i<16;i++){
    let xy=min(origin+vec2u(i%4,i/4),textureDimensions(src)-1);
    p[i]=vec2u(textureLoad(src,xy,0).rg*255.+.5);
    a=min(a,p[i]);b=max(b,p[i]);
  }
  if(!astc){return vec4u(bc4(p,0,a.x,b.x),bc4(p,1,a.y,b.y));}
  let l=(a*63+127)/255;let h=(b*63+127)/255;
  a=(l<<vec2u(2))|(l>>vec2u(4));
  b=(h<<vec2u(2))|(h>>vec2u(4));
  var w:array<u32,35>;
  for(var i=0u;i<16;i++){
    let t=saturate((vec2f(p[i])-vec2f(a))/max(vec2f(b-a),vec2f(1)));
    let q=vec2u(5.*t+.5);
    w[2*i]=six(q.x);w[2*i+1]=six(q.y);
  }
  // 84 bits in reverse order. Plane selector 3 assigns plane 2 to alpha.
  var bits=vec3u(0);
  for(var j=0u;j<7;j++){
    let i=j*5;
    let g=group6(w[i],w[i+1],w[i+2],w[i+3],w[i+4]);
    let k=(13*j)/32;let off=(13*j)%32;
    bits[k]|=g<<off;
    if(off>19&&k<2){bits[k+1]|=g>>(32-off);}
  }
  return vec4u(0x443|(4<<13)|(l.x<<17)|(h.x<<23)|(l.y<<29),
    (l.y>>3)|(h.y<<3)|(3<<10)|reverseBits(bits.z),reverseBits(bits.y),reverseBits(bits.x));
}

@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u){
  let size=textureDimensions(src);
  if(any(id.xy*4>=size)){return;}
  dst[id.y*((size.x+63)/64*16)+id.x]=pairs(id.xy*4);
}
