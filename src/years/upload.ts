import { bytes,paint } from './skin.ts';
// Edit the existing R32F height and RGBA8 normal layer together. No new
// sampling bindings in the ground material (already at the device limit).
import type { Texture, WebGPURenderer } from 'three/webgpu';
import { gpuBackend, gpuTexture } from '../three-gaps.ts';
import { HILLS } from '../hill.ts';
import { fineKey, fineWeight } from '../valley.ts';
import { active, count, depth, field, left, north, revision, textureSize, width } from './index.ts';

const vertex = `
@vertex fn vert(@builtin(vertex_index) i:u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u)*4.-1., f32(i >> 1u)*4.-1., 0., 1.);
}`;
const normalMip = `
@group(0) @binding(0) var previous:texture_2d<f32>;
@fragment fn frag(@builtin(position) p:vec4f) -> @location(0) vec4f {
  let a=vec2i(p.xy)*2;
  return .25*(textureLoad(previous,a,0)+textureLoad(previous,a+vec2i(1,0),0)
    +textureLoad(previous,a+vec2i(0,1),0)+textureLoad(previous,a+vec2i(1),0));
}`;
const deform = `
@group(0) @binding(0) var<storage,read> original:array<u32>;
@group(0) @binding(1) var<storage,read> lift:array<f32>;
struct Grid { corner:vec2u, stride:u32, plane:u32, start:vec2f, step:vec2f }
@group(0) @binding(2) var<uniform> g:Grid;
fn at(uv:vec2f)->f32 {
  let c=clamp(uv,vec2f(0.),vec2f(${width-1}.,${depth-1}.));
  let i=vec2u(min(c,vec2f(${width-2}.,${depth-2}.)));
  let f=c-vec2f(i);
  let k=i.x+i.y*${width}u;
  let j=k+${width}u;
  return mix(mix(lift[k],lift[k+1u],f.x),mix(lift[j],lift[j+1u],f.x),f.y);
}
struct Surface { @location(0) y:f32, @location(1) normal:vec4f }
@fragment fn frag(@builtin(position) p:vec4f) -> Surface {
  let cell=vec2u(p.xy)-g.corner;
  let k=cell.x+cell.y*g.stride;
  let uv=g.start+vec2f(cell)*g.step;
  let old=unpack4x8unorm(original[g.plane+k]);
  let dx=vec2f(g.step.x,0.);
  let dz=vec2f(0.,g.step.y);
  let rise=at(uv);
  let slope=vec2f(at(uv-dx)-at(uv+dx),at(uv-dz)-at(uv+dz))/(8.*g.step);
  let xz=(old.xz*2.-1.)/max(old.y,.01)+slope;
  let n=normalize(vec3f(xz.x,1.,xz.y));
  let lit=vec4f(n.x*.5+.5,n.y,n.z*.5+.5,old.w*(1.-smoothstep(0.,2.,abs(rise))));
  return Surface(bitcast<f32>(original[k])+rise,select(old,lit,abs(rise)+length(slope)>0.));
}`;

function alphaWriter(device:GPUDevice) {
  const module=device.createShaderModule({code:vertex+`
@group(0) @binding(0) var<storage,read> mask:array<u32>;
@fragment fn frag(@builtin(position) pos:vec4f) -> @location(0) vec4f {
  let texel=vec2u(pos.xy)-vec2u(641,1281);
  let k=texel.x+641u*texel.y;
  return vec4f(0.,0.,0.,unpack4x8unorm(mask[k>>2u])[k&3u]);
}`});
  const pass=device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vert'},
    fragment:{module,entryPoint:'frag',targets:[{format:'rgba8unorm',writeMask:GPUColorWrite.ALPHA}]}});
  const data=device.createBuffer({size:(bytes+3)&~3,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
  const group=device.createBindGroup({layout:pass.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:data}}]});
  return {data,write(cmd:GPUCommandEncoder,texture:GPUTexture){
    device.queue.writeBuffer(data,0,paint);
    const p=cmd.beginRenderPass({colorAttachments:[{view:texture.createView({mipLevelCount:1}),loadOp:'load',storeOp:'store'}]});
    p.setPipeline(pass);p.setBindGroup(0,group);p.setScissorRect(641,1281,641,1681);p.draw(3);p.end();
  }};
}

function pipeline(device:GPUDevice,fragment:string,formats:GPUTextureFormat[]) {
  const module=device.createShaderModule({code:vertex+fragment});
  return device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vert'},
    fragment:{module,entryPoint:'frag',targets:formats.map(format=>({format}))}});
}

export function rectangle(n:number,layer:number) {
  const [x,z]=HILLS.shakhtau.at;
  const sx=(layer?12800:3200)/(n-1),sz=(layer?33600:3200)/(n-1);
  const u=(n-1)/2+(left+(layer?x:0))/sx,v=(n-1)/2+(north+(layer?z+10400:0))/sz;
  const i=Math.floor(u),j=Math.floor(v);
  return {i,j,w:Math.ceil(u+(width-1)*4/sx)-i+1,h:Math.ceil(v+(depth-1)*4/sz)-j+1,
    start:[(i-u)*sx/4,(j-v)*sz/4],step:[sx/4,sz/4]};
}

function editor(device:GPUDevice) {
  const edit=pipeline(device,deform,['r32float','rgba8unorm']),reduce=pipeline(device,normalMip,['rgba8unorm']);
  const lift=device.createBuffer({size:4*count,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
  function sheet(cmd:GPUCommandEncoder,height:GPUTexture,normals:GPUTexture,layer:number) {
    const {i,j,w,h,start,step}=rectangle(height.width,layer);
    const stride=Math.ceil(w/64)*64, plane=stride*h;
    const grid=device.createBuffer({size:32,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    const info=new Uint32Array([i,j,stride,plane,0,0,0,0]);
    new Float32Array(info.buffer).set([...start,...step],4);
    device.queue.writeBuffer(grid,0,info);
    const pieces=[{texture:height,mipLevel:0,origin:[i,j,0],width:w,height:h,stride,offset:0}];
    let end=plane;
    const view=(level:number)=>normals.createView({dimension:'2d',baseArrayLayer:layer,arrayLayerCount:1,baseMipLevel:level,mipLevelCount:1});
    const mips:{x:number;y:number;width:number;rows:number;target:GPUTextureView;group:GPUBindGroup}[]=[];
    for(let l=0;l<normals.mipLevelCount;l++){
      const s=2**l,x=Math.floor(i/s),y=Math.floor(j/s),limit=height.width>>l;
      const width=Math.min(limit,Math.ceil((i+w)/s))-x,rows=Math.min(limit,Math.ceil((j+h)/s))-y;
      const pitch=Math.ceil(width/64)*64;
      pieces.push({texture:normals,mipLevel:l,origin:[x,y,layer],width,height:rows,stride:pitch,offset:end});
      end+=pitch*rows;
      if(l) mips.push({x,y,width,rows,target:view(l),group:device.createBindGroup({layout:reduce.getBindGroupLayout(0),
        entries:[{binding:0,resource:view(l-1)}]})});
    }
    const original=device.createBuffer({size:end*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC});
    const copy=(cmd:GPUCommandEncoder,restore:boolean)=>{
      for(const {texture,mipLevel,origin,width,height,stride,offset} of pieces) {
        const src={texture,mipLevel,origin},dst={buffer:original,offset:offset*4,bytesPerRow:stride*4};
        if(restore)cmd.copyBufferToTexture(dst,src,[width,height]);
        else cmd.copyTextureToBuffer(src,dst,[width,height]);
      }
    };
    copy(cmd,false);
    const group=device.createBindGroup({layout:edit.getBindGroupLayout(0),
      entries:[original,lift,grid].map((buffer,binding)=>({binding,resource:{buffer}}))});
    const targets=[height.createView({mipLevelCount:1}),view(0)];
    return {
      draw(cmd:GPUCommandEncoder) {
        const pass=cmd.beginRenderPass({colorAttachments:targets.map(view=>({view,loadOp:'load',storeOp:'store'}))});
        pass.setPipeline(edit);pass.setBindGroup(0,group);pass.setScissorRect(i,j,w,h);pass.draw(3);pass.end();
        for(const {x,y,width,rows,target,group} of mips){
          const pass=cmd.beginRenderPass({colorAttachments:[{view:target,loadOp:'load',storeOp:'store'}]});
          pass.setPipeline(reduce);pass.setBindGroup(0,group);pass.setScissorRect(x,y,width,rows);pass.draw(3);pass.end();
        }
      },
      restore:(cmd:GPUCommandEncoder)=>copy(cmd,true),
      dispose(){original.destroy();grid.destroy();}
    };
  }
  return {lift,sheet,alpha:alphaWriter(device)};
}

// The fine survey streams over multiple frames with weight zero. Never
// overwrite it then, nor reuse the previous visit's backup on a new hill.
export function yearUploads(renderer:WebGPURenderer,n:number,heights:Texture[],normals:Texture,atlas:Texture) {
  textureSize(n);
  let gpu:ReturnType<typeof editor>|undefined;
  const pages:ReturnType<ReturnType<typeof editor>['sheet']>[]=[];
  let seen=-1;
  return ()=>{
    if(!active && !gpu)return;
    const local=fineKey==='shakhtau' && fineWeight>0;
    if(!local && pages[0] && fineWeight===0) {pages[0].dispose();delete pages[0];}
    if(active && revision===seen && (!local || pages[0]))return;
    seen=revision;
    const device=gpuBackend(renderer).device;
    // A deep link can run before the first draw, especially with precompile=0.
    if(!gpu){
      for(const t of [heights[0],heights[1],normals,atlas])
        if(!gpuTexture(renderer,t))renderer.initTexture(t);
      gpu=editor(device);
    }
    const cmd=device.createCommandEncoder();
    if(active)device.queue.writeBuffer(gpu.lift,0,field);
    for(const i of [1,0]){
      if(i===0 && !local) continue;
      const page=pages[i]??=gpu.sheet(cmd,gpuTexture(renderer,heights[i]),gpuTexture(renderer,normals),i);
      if(active)page.draw(cmd);
      else page.restore(cmd);
    }
    if(!active)paint.fill(0); // Restore pristine atlas. tint reseeds the modern masks on re-entry.
    gpu.alpha.write(cmd,gpuTexture(renderer,atlas));
    device.queue.submit([cmd.finish()]);
    if(!active){
      pages.forEach(p=>p.dispose());pages.length=0;
      gpu.lift.destroy();gpu.alpha.data.destroy();gpu=undefined;
    }
  };
}
