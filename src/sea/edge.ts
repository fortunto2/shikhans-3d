import * as T from 'three/webgpu';
import {int,mix,attribute,cameraPosition,cameraProjectionMatrix,positionLocal,screenSize,screenUV,texture,vec2,vec4} from 'three/tsl';

// Local half-width vector plus the instance rotation. Its quaternion
// length carries the minimum scale, so the correction works through zoom.
export function edged(g:T.BufferGeometry,n:number){
  g.setAttribute('turn',new T.InstancedBufferAttribute(new Float32Array(4*n),4).setUsage(T.DynamicDrawUsage));
  return g;
}
export function turn(m:T.InstancedMesh,i:number,q:T.Quaternion,s:number){
  m.geometry.getAttribute('turn').setXYZW(i,q.x*s,q.y*s,q.z*s,q.w*s);
}
export function pixelRadius(){
  const d=positionLocal.sub(cameraPosition).length();
  return d.div(screenSize.y.mul(cameraProjectionMatrix.mul(vec4(0,1,0,0)).y.abs()).max(1));
}
export function widen(){
  const rim=attribute<'vec4'>('rim','vec4'),turn=attribute<'vec4'>('turn','vec4');
  const s=turn.length().max(.0001),q=turn.div(s);
  const radial=rim.xyz.add(q.xyz.cross(q.xyz.cross(rim.xyz).add(rim.xyz.mul(q.w))).mul(2));
  const halfPixel=pixelRadius();
  // Preserve the falloff of clumps that are disappearing into the fog.
  const grow=halfPixel.sub(rim.w.mul(s)).max(0).mul(s.mul(3).min(1));
  return positionLocal.add(radial.mul(grow));
}

// Reuse the scene colour attachment while the forest is idle. In
// addition to any existing MSAA, soften high-contrast single pixel
// steps. No temporal history, velocity lookup or private render target.
export function softEdges(target:T.RenderTarget){
  const tex=texture(target.texture),px=vec2(1).div(vec2(tex.size(int(0)) as T.Node<'uvec2'>));
  const c=tex.sample(screenUV).rgb;
  const [a,b,d,e]=[[1,0],[-1,0],[0,1],[0,-1]].map(([x,y])=>tex.sample(screenUV.add(px.mul(vec2(x,y)))).rgb);
  const avg=a.add(b).add(d).add(e).mul(.25);
  const contrast=c.sub(avg).abs().div(c.add(avg).add(.04));
  const weight=contrast.x.max(contrast.y).max(contrast.z).sub(.032).mul(.86).clamp(0,.42);
  return vec4(mix(c,avg,weight),1);
}
// (A quad drawn straight to the canvas made three keep a whole second picture of the screen for its tone curve,
// 36 MB on a phone and never freed. The pipeline puts the curve into this shader.)
export function resolveEdges(renderer:T.WebGPURenderer,target:T.RenderTarget){
  const p=new T.RenderPipeline(renderer);
  p.outputNode=softEdges(target);
  return p;
}
