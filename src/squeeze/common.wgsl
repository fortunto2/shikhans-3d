@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<storage,read_write> dst: array<vec4u>;
override astc: bool;
fn trits(a:u32,b:u32,c:u32,d:u32,e:u32) -> u32 {
  var lo=a+4*b+16*c;
  if(c==2){lo=select(3+4*a+16*b,12+a,b==2);}
  if(e!=2){return lo+32*d+128*e;}
  if(d!=2){return lo+96+128*d;}
  return (lo&3)|28|((lo&28)<<3);
}
fn six(w:u32)->u32 {
  return select(w*2,11-w*2,w>=3);
}
fn group6(a:u32,b:u32,c:u32,d:u32,e:u32)->u32 {
  let t=trits(a>>1,b>>1,c>>1,d>>1,e>>1);
  return (a&1)|((t&3)<<1)|((b&1)<<3)|((t&12)<<2)|((c&1)<<6)|
    ((t&16)<<3)|((d&1)<<8)|((t&96)<<4)|((e&1)<<11)|((t&128)<<5);
}

