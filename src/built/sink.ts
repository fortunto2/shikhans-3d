import { DataTexture, RedFormat, FloatType } from 'three/webgpu';
import { Fn, If, int, ivec2, mix, textureLoad, uniform, vec2 } from 'three/tsl';
import { bakePits, columns, rows, west, north, subsidence } from '../karst.ts';
import { sinkWith } from '../valley.ts';
import { BUILT, plaza, piste } from './mask.ts';
import { yearFrame, yearNow } from '../years/index.ts';
import type { Float, Vec2 } from '../types.ts';

// One unfiltered R32F texture for both the page table and the 33² tiles.
// No sampler, storage buffer or second height approximation on phones.
sinkWith(subsidence);
const pages=bakePits(), width=1056, top=Math.ceil(columns*rows/width);
const height=top+33*Math.ceil(pages.size/32);
// A half-metre mask for grass and flower roots shares the same texture.
// Keep the surface and walking heights intact under the paving.
const field=new Float32Array(width*(height+330));
for(let j=0;j<330;j++) for(let i=0;i<740;i++)
  if(plaza(-1010+i*.5+.25,-340+j*.5+.25,.16)) field[(height+j)*width+i]=3;
// The unused right margin fits Kushtau at two metres per texel.
// Leave short turf on the downhill lanes instead of bare gravel.
for(let j=0;j<300;j++) for(let i=0;i<310;i++)
  if(piste(-800+i*2+1,-16000+j*2+1)) field[(height+j)*width+740+i]=.48;
let next=0;
for(const [id,a] of pages) {
  field[id]=next+1;
  const x=33*(next%32),z=top+Math.floor(next/32)*33;
  for(let j=0;j<33;j++) field.set(a.subarray(j*33,j*33+33),x+(z+j)*width);
  next++;
}
const atlas=new DataTexture(field,width,height+330,RedFormat,FloatType);
atlas.needsUpdate=true;

const present=uniform(1); // (the turf grows under the paving of a later year)
yearFrame.add(()=>{ present.value=yearNow<BUILT?0:1; });

export const sink=Fn(([point,y]:[Vec2,Float],builder:object)=>{
  if('shaderStage' in builder && builder.shaderStage==='compute') {
    const uv=point.add(vec2(1010,340)).toVar();
    If(uv.x.greaterThanEqual(0).and(uv.x.lessThan(370)).and(uv.y.greaterThanEqual(0)).and(uv.y.lessThan(165)),()=>{
      y.subAssign(textureLoad(atlas,ivec2(uv.mul(2)).add(ivec2(0,height))).r.mul(present));
    }).ElseIf(point.x.greaterThanEqual(-800).and(point.x.lessThan(-180))
      .and(point.y.greaterThanEqual(-16000)).and(point.y.lessThan(-15400)),()=>{
      const ski=point.add(vec2(800,16000)).mul(.5);
      y.subAssign(textureLoad(atlas,ivec2(ski).add(ivec2(740,height))).r.mul(present));
    });
  }
  const p=point.sub(vec2(west,north)).toVar();
  If(p.x.greaterThanEqual(0).and(p.x.lessThan(4096)).and(p.y.greaterThanEqual(0)).and(p.y.lessThan(-410-north)),()=>{
    const cell=p.div(32).floor().toVar();
    const id=cell.y.mul(columns).add(cell.x).toVar();
    const at=textureLoad(atlas,ivec2(int(id.mod(width)),int(id.div(width)))).r.sub(1).toVar();
    If(at.greaterThanEqual(0),()=>{
      const a=vec2(at.mod(32),at.div(32).floor()).mul(33).add(vec2(0,top)).add(p.floor().sub(cell.mul(32))).toVar();
      const get=(i:number,j:number)=>textureLoad(atlas,ivec2(int(a.x).add(i),int(a.y).add(j))).r;
      const f=p.fract();
      y.subAssign(mix(mix(get(0,0),get(1,0),f.x),mix(get(0,1),get(1,1),f.x),f.y));
    });
  });
  return y;
});
