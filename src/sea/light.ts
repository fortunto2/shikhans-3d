// Shared by the bed and every living surface. State is (sea level, seconds,
// tide fraction, daylight). No sky capture or additional sampled images.
import { Vector4 } from 'three/webgpu';
import { Fn, If, Loop, mix, smoothstep, cameraPosition, float, positionWorld, uniform, uniformArray, vec2, vec3, wgsl, wgslFn } from 'three/tsl';
import type { Float,Vec3,Vec4 } from '../types.ts';
import { family } from './beasts.ts';
import { bankColumn } from '../sky/banks.ts';
import { sunPath } from '../sky/hours.ts';

function shadows(state:Vec4){
  // Intersect the light ray with a soft ellipsoid around each torso.
  // Work in metres above the moving foot plane. The same moving
  // shadow crosses both the ground and the tops of the grass.
  const bodies=family.map(()=>new Vector4());
  const casters=uniformArray<'vec4'>(bodies,'vec4');
  const occult=wgslFn<[Vec3,Vec3,Vec4]>(`
fn shadeBody(p:vec3f,axis:vec3f,b:vec4f)->f32 {
  let q=p-b.xyz-vec3f(0.,1.58*b.w,0.);
  let t=max(0.,-dot(q,axis));
  let d=q+t*axis;
  let r=dot(d,d)/(b.w*b.w+.001);
  let foot=dot(q.xz,q.xz)/(b.w*b.w+.001);
  let root=(1.-smoothstep(.25,3.2,foot))*(1.-smoothstep(.16,.87,p.y-b.y));
  let body=(1.-smoothstep(.57,3.56,r))*(1.-smoothstep(13.,26.,t));
  return max(root,body);
}`);
  const cast=Fn(()=>{
    const shadow=float(0).toVar();
    const dist=positionWorld.xz.sub(casters.element(0).xz);
    If(state.z.equal(0).and(dist.dot(dist).lessThan(4096)).and(sunPath.y.greaterThan(0)),()=>{
      const axis=sunPath.mul(vec3(1,.45,1)).normalize().toVar();
      Loop(bodies.length,({i})=>{
        const w=occult(positionWorld,axis,casters.element(i)) as Float;
        shadow.assign(shadow.max(w));
      });
    });
    return vec3(1).sub(vec3(.747,.591,.309).mul(shadow).mul(sunPath.y.mul(12).clamp(0,1)));
  });
  return {bodies,cast};
}

function ceiling(state:Vec4,water:()=>Vec3){
  const winterSky=wgslFn<[Vec3,Vec4,Vec3,Float]>(`
fn coldSky(ray:vec3f,s:vec4f,sun:vec3f,banks:f32)->vec3f {
  let axis=normalize(vec3f(sun.x,sun.y*.45,sun.z));
  let dotSun=clamp(dot(ray,axis),0.,1.);
  let zenith=sqrt(clamp(ray.y*1.56,0.,1.));
  let cold=mix(vec3f(.63,.728,.82),vec3f(.065,.205,.391),zenith);
  let amber=vec3f(1.,.63,.213)*(.16+.47*pow(dotSun,8.))*(1.-zenith);
  let wisps=smoothstep(.019,.61,banks)*smoothstep(.017,.129,ray.y);
  let cloud=mix(vec3f(.51,.579,.674),vec3f(1.36,1.17,.936),smoothstep(-.04,.69,banks));
  let veil=mix(cold+amber,cloud,.65*wisps);
  let glow=pow(dotSun,67.)*.77+pow(dotSun,3700.)*2.7+8.*smoothstep(.999965,.999993,dotSun);
  return (.027+.973*s.w)*(veil+glow*vec3f(1.,.712,.33)*(1.-.61*wisps)*smoothstep(-.03,.012,axis.y));
}`);
  // Two wind directions at different heights. A curved horizon
  // keeps the projected banks from converging to a single vanishing point.
  return Fn(()=>{
    const colour=vec3(0).toVar();
    If(state.z.lessThan(.19),()=>{
      const ray=positionWorld.sub(cameraPosition).normalize().toVar();
      const layer=(height:number,warp:number,dx:number,dz:number)=>{
        const distance=cameraPosition.y.negate().add(height).div(ray.y.max(0).add(warp));
        return cameraPosition.xz.add(ray.xz.mul(distance)).sub(vec2(dx,dz).mul(state.y)).toVar();
      };
      const p=layer(5400,1,13,2),q=layer(3100,.84,7,-4);
      const high=vec2(p.x.add(p.y.mul(.34)),p.y.sub(p.x.mul(.34))).mul(vec2(.00155,.00095));
      const low=vec2(q.x.sub(q.y.mul(.63)),q.y.add(q.x.mul(.63))).mul(vec2(.0021,.0015));
      const a=bankColumn(high,state.y).column;
      const b=bankColumn(low,state.y).column;
      const threads=bankColumn(high.mul(vec2(10.3,3.5)),state.y).column;
      const cover=a.mul(.76).max(b.mul(.57).sub(.07)).add(b.mul(.18)).add(threads.mul(.32)).sub(.073);
      colour.assign(winterSky(ray,state,sunPath,cover) as Vec3);
    });
    If(state.z.greaterThan(0),()=>{
      const warm=water();
      const above=smoothstep(0,3,cameraPosition.y.sub(state.x));
      const blend=above.mul(smoothstep(0,.19,state.z).oneMinus());
      colour.assign(mix(warm,colour,blend));
    });
    return colour;
  });
}

export function optics(){
  const state=uniform(new Vector4());
  const {bodies,cast}=shadows(state);
  const blue=wgsl(`
fn lagoon(ray:vec3f,eye:vec3f,s:vec4f,sun:vec3f)->vec3f {
  let depth=max(0.,s.x-eye.y);
  let lum=(.22+.78*s.w)*exp(-depth*.013)*(1.+.43*smoothstep(11.,72.,depth));
  let rise=sqrt(.777+sun.y*sun.y);
  let dir=normalize(vec3f(sun.x,rise,sun.z));
  let angle=max(0.,dot(dir,ray));
  let up=clamp(ray.y*.68+.45,0.,1.);
  // Project the ray onto the illuminated wave sheet. Integrate each
  // ridge over a short scattering path. A ray down the light column
  // stays on a crest, a ray across it averages the highlights away.
  let slope=sun.xz/rise;
  let span=min(17.,depth/max(.15,ray.y));
  let delta=(ray.xz-slope*ray.y)*span;
  let mid=eye.xz+slope*depth+.49*delta;
  let u=vec3f(2.83,4.67,-2.24);
  let v=vec3f(1.11,-1.54,4.13);
  let start=u*mid.x+v*mid.y;
  let walk=u*delta.x+v*delta.y;
  let spread=vec3f(1.)/(vec3f(1.)+.006*walk*walk);
  let peak=sin(start+vec3f(.41,.29,-.27)*s.y+sin(start.yzx*.18));
  let beam=dot((.5*peak+vec3f(.5))*spread,vec3f(.51,.27,.37));
  let shafts=beam*(.02+.34*angle*angle)*up*smoothstep(.7,11.,depth)*(1.-.56*smoothstep(27.,75.,depth));
  let tint=mix(vec3f(.004,.039,.071),vec3f(.035,.33,.365),up*up);
  return lum*(tint+vec3f(.38,.8,.81)*(shafts+.24*pow(angle,18.)))+vec3f(.002,.011,.024);
}`);
  const surface=wgsl(`
fn ceiling(p:vec3f,eye:vec3f,s:vec4f,sun:vec3f)->vec3f {
  let ray=normalize(p-eye);
  let height=eye.y-s.x;
  let at=eye.xz+ray.xz*(abs(height)/max(.025,abs(ray.y)));
  let q=at+sin(at.yx*.7+s.y*.32)*.35;
  let swell=.024*sin(q*.52+q.yx*.27+vec2f(.7,-.4)*s.y);
  let ripple=.052*sin(q*3.5+q.yx*1.56+vec2f(.71,-.85)*s.y+sin(q.yx*4.2));
  // Ripples smaller than a pixel must not glitter at the horizon.
  let travel=abs(height)/max(.025,abs(ray.y));
  let tilt=swell*(1.-smoothstep(60.,320.,travel))+ripple*(1.-smoothstep(16.,79.,travel));
  let n=normalize(vec3f(tilt.x,1.,tilt.y));
  let a=.12+.88*s.w;
  if(height>=0.){
    let glint=pow(max(dot(reflect(ray,n),sun),0.),135.);
    let shine=pow(1.-abs(dot(ray,n)),4.);
    let water=mix(vec3f(.014,.161,.176),vec3f(.42,.66,.72),shine)+glint*vec3f(4.,3.,1.8);
    let air=mix(vec3f(.83,.88,.85),vec3f(.127,.32,.51),smoothstep(0.,.72,ray.y));
    let glare=pow(max(dot(ray,sun),0.),46.);
    let horizon=mix(vec3f(.63,.7,.76),water,smoothstep(0.,.04,s.z));
    return a*mix(horizon,air+vec3f(2.4,1.65,.83)*glare,smoothstep(-.013,.014,ray.y));
  }
  let haze=lagoon(ray,eye,s,sun);
  // Total internal reflection outside the cone. Keep fine waves from
  // turning the entire rim into flashing pinpoints at grazing angles.
  let broad=swell*(1.-smoothstep(30.,130.,travel));
  let rimNormal=normalize(vec3f(broad.x,1.,broad.y));
  let incidence=mix(dot(ray,rimNormal),dot(ray,n),.085);
  let window=smoothstep(.646,.678,incidence);
  // Continue the refracted direction along the horizon under the
  // feathered edge. refract() returns zero abruptly beyond it, which
  // flashed when the low sun crossed a moving crest.
  let axis=normalize(mix(rimNormal,n,.085+.915*smoothstep(.71,.88,ray.y)));
  let tangent=1.333*(ray-axis*dot(ray,axis));
  let k=1.-dot(tangent,tangent);
  let vertical=sqrt(.5*(k+sqrt(k*k+.0016)));
  let view=normalize(tangent+axis*vertical);
  let disk=pow(max(dot(view,sun),0.),72.)*smoothstep(.025,.3,vertical);
  let sky=mix(vec3f(.64,1.,.91),vec3f(.31,.69,.93),max(view.y,0.));
  let mirror=vec3f(.015,.118,.129)*(.65+.35*sin(10.*tilt.x+16.*incidence));
  let ceilingLight=mix(mirror,sky+vec3f(4.,3.35,1.91)*disk,window);
  return haze+ceilingLight*a*exp(height*.038)*smoothstep(.12,.73,ray.y);
}`,[blue]);
  const sky=wgslFn<[Vec3,Vec3,Vec4,Vec3]>(`
fn openSea(p:vec3f,eye:vec3f,s:vec4f,sun:vec3f)->vec3f {return ceiling(p,eye,s,sun);}`,[surface]);
  const dome=ceiling(state,()=>sky(positionWorld,cameraPosition,state,sunPath) as Vec3);
  const tint=wgslFn<[Vec3,Vec3,Vec3,Vec3,Vec4,Vec3,Float]>(`
fn submerged(p:vec3f,n:vec3f,base:vec3f,eye:vec3f,s:vec4f,sun:vec3f,thin:f32)->vec3f {
  let d=distance(p,eye);
  let ray=(p-eye)/max(.001,d);
  let light=normalize(vec3f(sun.x,.87,sun.z));
  let depth=s.x-p.y;
  let a=.12+.88*s.w;
  if(eye.y>=s.x && depth>0.){
    let surface=ceiling(p,eye,s,sun);
    if(depth>6.){return surface;}
    // For a few seconds while the water climbs, stone is still visible
    // beneath the shallows. At grazing angles the sky wins sooner.
    let path=depth/max(.08,-ray.y);
    let reflection=.05+.95*pow(1.-clamp(-ray.y,0.,1.),5.);
    let bed=base*(vec3f(.28,.37,.42)+vec3f(.82,.78,.69)*max(dot(n,light),0.))*a;
    let clear=(1.-reflection)*exp(-path*vec3f(2.8,1.55,1.23));
    return mix(surface,bed,clear);
  }
  if(depth<=0.){
    let winter=normalize(vec3f(sun.x,sun.y*.45,sun.z));
    let key=vec3f(1.18,.847,.492)*smoothstep(-.05,.16,sun.y);
    let facing=max(dot(n,winter),0.);
    let white=smoothstep(.53,.86,min(base.r,base.b))*smoothstep(.01,.27,facing)*smoothstep(.01,.19,sun.y);
    let lightSnow=vec3f(.95,.919,.851)+.18*facing;
    let lit=base*mix(vec3f(.219,.321,.498)+key*facing,lightSnow,white);
    let sunward=pow(max(0.,dot(ray,winter)),6.);
    let air=vec3f(.431,.554,.741)+vec3f(.46,.31,.15)*sunward;
    return a*mix(lit,air,1.-exp(-.00037*d));
  }
  let path=clamp(d+min(0.,depth)*1.5,0.,1000.);
  let k=exp(-vec3f(.149,.047,.034)*path);
  // Adapt to descent over the flank. Deep mud still loses daylight.
  let iris=1.+1.42*smoothstep(10.,72.,s.x-eye.y);
  let dawn=iris*exp(-depth*vec3f(.033,.019,.014));
  let q=p.xz+light.xz*depth*.59;
  // Two moving families of folded wave fronts. Concentrate energy at
  // folds, break up the dark interiors with the broader swell.
  let u=q*2.35+1.62*sin(q.yx*1.52+vec2f(.6,-.44)*s.y);
  let waves=sin(u.x+.44*s.y)+cos(u.y-.34*s.y)+.48*sin(2.14*u.x+1.45*u.y);
  let blaze=pow(max(0.,1.-abs(waves)*.76),4.)*(1.-smoothstep(4.,60.,depth));
  let up=.5+.5*n.y;
  let ambient=mix(vec3f(.073,.174,.285),vec3f(.39,.47,.48),up);
  let sunward=dot(n,light);
  let backlight=thin*max(-sunward,0.)*(.32+.86*pow(max(dot(ray,light),0.),3.));
  let direct=vec3f(1.,.96,.87)*max(sunward,0.)*.86+vec3f(1.,.68,.37)*backlight;
  let colour=base*dawn*a*(ambient+direct*(1.+blaze*1.92));
  return mix(lagoon(ray,eye,s,sun),colour,k);
}`,[surface]);
  return {state,bodies,cast:()=>cast() as Vec3,sky:()=>dome() as Vec3,
    lit:(normal:Vec3,base:Vec3,thin:Float=float(0))=>tint(positionWorld,normal,base,cameraPosition,state,sunPath,thin) as Vec3};
}
export type Optics=ReturnType<typeof optics>;
