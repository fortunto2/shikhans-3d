import * as T from 'three/webgpu';
import type { ContactGrid } from './grid.ts';
import { Fn,If,smoothstep,mix,step,float,attribute,cameraPosition,positionGeometry,positionWorld,varying,vec2,vec3,wgsl,wgslFn } from 'three/tsl';
import { crust,grain,pigment,tilt } from './pigment.ts';
import { heightNode,normalNode } from '../ground-map.ts';
import { heightAt } from '../valley.ts';
import { hill } from '../hill.ts';
import { tide } from '../years/index.ts';
import type { Float,Vec2,Vec3,Vec4 } from '../types.ts';
import type { Optics } from './light.ts';

export const level=()=>-10+315*tide;
const smooth=T.MathUtils.smoothstep;
// The western shelf drops east into the trough. The falling blocks,
// ledges and cup centres share world coordinates with the vertex program.
export function floorAt(x:number,z:number){
  const y=heightAt(x,z);
  x+=hill.at[0];z+=hill.at[1];
  let drift=0;
  if(tide<.2 && y<187){
    const u=z*1.03-x*.147+.67*Math.sin(.53*x+.32*z)+.86*Math.sin(.19*x-.71*z);
    const roof=Math.max(0,.36+.64*Math.cos(u));
    drift=roof*roof*(.084+.042*Math.sin(.27*x+.47*z))*(1-smooth(y,110,187))*(1-smooth(tide,0,.2));
  }
  if(!tide)return y+drift;
  const wall=smooth(x,350,3100),west=1-smooth(x,-2700,-940);
  const u=x+.53*Math.sin(z*1.17),v=z+.58*Math.cos(x*.78);
  const ridge=.5+.25*(Math.sin(u*1.27)+Math.cos(v*1.37));
  const cap=ridge**3*(1-.38*smooth(ridge,.89,1));
  const broken=Math.max(0,Math.cos(u*.76)*Math.sin(v*.85));
  const slope=smooth(y,76,145);
  const detail=slope*(cap*1.05+.082*Math.sin(4.2*u)*Math.sin(v*3.5)+.28*Math.sin(y*1.63))
    +smooth(x,-780,275)*broken**3*1.58;
  const flat=(Math.max(58+.64*y,y)+(1-slope)*west*32)*(1-wall)+wall*(.09*y-183);
  return y+drift+tide*(Math.min(297,flat+detail)-y);
}

// One continuous grid. A dense centre and progressively wider cells at
// distance, without T-junctions. The same height textures follow hill jumps.
export function shelf(o:Optics,support:ContactGrid) {
  const geometry=support.geometry;
  const m=new T.MeshBasicNodeMaterial({side:T.DoubleSide});
  const at=vec2(hill.at[0],hill.at[1]);
  const relief=wgsl(`
fn drift(q:vec2f,y:f32,age:f32)->f32 {
  if(age>=.2 || y>=187.){return 0.;}
  let u=q.y*1.03-q.x*.147+.67*sin(.53*q.x+.32*q.y)+.86*sin(.19*q.x-.71*q.y);
  let roof=max(0.,.36+.64*cos(u));
  return roof*roof*(.084+.042*sin(.27*q.x+.47*q.y))*(1.-smoothstep(110.,187.,y))*(1.-smoothstep(0.,.2,age));
}
fn apron(q:vec2f,y:f32,age:f32)->f32 {
  if(age<=0.){return y+drift(q,y,age);}
  let wall=smoothstep(350.,3100.,q.x);
  let west=1.-smoothstep(-2700.,-940.,q.x);
  let u=q.x+.53*sin(q.y*1.17);
  let v=q.y+.58*cos(q.x*.78);
  let ridge=.5+.25*(sin(u*1.27)+cos(v*1.37));
  let cap=ridge*ridge*ridge*(1.-.38*smoothstep(.89,1.,ridge));
  let broken=max(0.,cos(u*.76)*sin(v*.85));
  let slope=smoothstep(76.,145.,y);
  let detail=slope*(cap*1.05+.082*sin(4.2*u)*sin(v*3.5)+.28*sin(y*1.63))
    +smoothstep(-780.,275.,q.x)*broken*broken*broken*1.58;
  let base=mix(max(58.+.64*y,y)+(1.-slope)*west*32.,.09*y-183.,wall);
  return mix(y,min(297.,base+detail),age)+drift(q,y,age);
}`);
  const height=wgslFn<[Vec2,Float,Float]>(`
fn shelfY(q:vec2f,y:f32,age:f32)->f32 {return apron(q,y,age);}`,[relief]);
  const slope=wgslFn<[Vec2,Float,Vec3,Float,Float]>(`
fn apronSlope(q:vec2f,y:f32,n:vec3f,age:f32,d:f32)->vec3f {
  if(age<=0. && (y>=187. || d>=54.)){return n;}
  // The existing survey normal gives the local tangent plane. Evaluate
  // the actual growing relief on that plane at four offset points.
  let r=clamp(.107+.012*d,.11,.72);
  let rise=-n.xz*r/max(.16,n.y);
  let dx=vec2f(r,0.);
  let dz=vec2f(0.,r);
  let x=apron(q-dx,y-rise.x,age)-apron(q+dx,y+rise.x,age);
  let z=apron(q-dz,y-rise.y,age)-apron(q+dz,y+rise.y,age);
  let local=normalize(vec3f(x,2.*r,z));
  if(age<.2){return normalize(mix(local,n,smoothstep(18.,54.,d)*(1.-smoothstep(0.,.2,age))));}
  return local;
}`,[relief]);
  const q=positionGeometry.xz,exact=positionGeometry.y;
  const y=heightNode(q).toVar();
  const h=height(q.add(at),y,o.state.z) as Float;
  // Keep survey height outside a lazy select. Occupied vertices need
  // it as well, for the finite differences in the normal varying.
  const surface=mix(h,exact,step(float(-998),exact)).toVar();
  const point=vec3(q.x,surface,q.y);
  m.positionNode=point;
  const facing=slope(q.add(at),y,normalNode(q,0),o.state.z,point.sub(cameraPosition).length()) as Vec3;
  const base=varying(facing).normalize();
  const width=positionWorld.dFdx().length().max(positionWorld.dFdy().length()).toVar();
  const x=positionWorld.xz.add(at);
  const snow=smoothstep(110,187,positionWorld.y).oneMinus().mul(o.state.z.oneMinus());
  const g=(crust(x,width,grain(x,width) as Vec4,snow) as Vec4).toVar();
  // The outermost triangles can be wider than a whole gully. Read
  // the survey normals again at the pixel. Compare the two shoulders
  // across the slope to distinguish a hollow from a convex spur.
  const flank=Fn(()=>{
    const normal=base.toVar(),hollow=float(0).toVar();
    const rise=smoothstep(68,142,positionWorld.y).mul(o.state.z.mul(5).oneMinus().max(0));
    If(rise.greaterThan(0),()=>{
      const p=positionWorld.xz;
      const here=normalNode(p,0).toVar();
      normal.assign(mix(normal,here,rise).normalize());
      const cross=vec2(here.z,here.x.negate()).div(here.xz.length().max(.14));
      const offset=cross.mul(13);
      const turn=normalNode(p.sub(offset),1).xz.sub(normalNode(p.add(offset),1).xz);
      hollow.assign(turn.dot(cross).mul(rise));
    });
    const face=tilt(normal,g,o.state.z) as Vec3;
    const colour=pigment(positionWorld,face,o.state,x,g,width) as Vec3;
    const lee=smoothstep(.016,.18,hollow);
    const spur=smoothstep(.016,.23,hollow.negate());
    const snow=mix(colour,vec3(.71,.797,.93),lee.mul(.86));
    const albedo=snow.mul(spur.mul(-.53).add(1));
    const shade=attribute<'float'>('shelter','float');
    const cast=mix(vec3(1,.81,.41),vec3(1),o.state.z);
    return o.lit(face,albedo.mul(o.cast()).mul(vec3(1).sub(cast.mul(shade))));
  });
  m.colorNode=flank();
  const mesh=new T.Mesh(geometry,m);mesh.name='Shelf';mesh.frustumCulled=false;
  return mesh;
}
