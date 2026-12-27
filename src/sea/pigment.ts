import {wgsl,wgslFn} from 'three/tsl';
import type {Vec2,Vec3,Vec4,Float} from '../types.ts';

// Four adjacent lattice values at once. Reduce the address first to
// preserve the variation at the northern end of the 21 km survey.
const noise=wgsl(`
fn salt(q:vec2f)->vec4f {
  let i=q.x+vec4f(0.,1.,0.,1.);
  let j=q.y+vec4f(0.,0.,1.,1.);
  let a=i-251.*floor(i/251.);
  let b=j-241.*floor(j/241.);
  let h=fract((a*17.+b*37.+a*b)*.011391);
  let k=fract((b*13.-a*31.+a*a)*.017457);
  return fract((h+1.17)*(k+1.89)*23.87);
}

// Value and analytic derivatives. Each octave disappears before
// adjacent pixels begin skipping whole grains.
fn stoneField(q:vec2f,width:f32)->vec3f {
  if(width>=.8){return vec3f(0.);}
  let c=salt(floor(q));
  let t=fract(q);
  let u=t*t*(3.-2.*t);
  let v=6.*t*(1.-t);
  let a=mix(c.x,c.y,u.x);
  let b=mix(c.z,c.w,u.x);
  let slope=v*vec2f(mix(c.y-c.x,c.w-c.z,u.y),b-a);
  return vec3f(mix(a,b,u.y)-.5,slope)*(1.-smoothstep(.22,.8,width));
}`);

export const grain=wgslFn<[Vec2,Float]>(`
fn grain(q:vec2f,width:f32)->vec4f {
  let r=vec2f(.8*q.x+.6*q.y,.8*q.y-.6*q.x);
  let a=stoneField(q*2.43,width*2.43);
  let b=stoneField(r*9.71,width*9.71);
  let c=stoneField(q*37.13,width*37.13);
  let d=stoneField(r*137.03,width*137.03);
  let s=b.yz*.44+d.yz*.36;
  let gradient=vec2f(.8*s.x-.6*s.y,.6*s.x+.8*s.y)+a.yz*.23+c.yz*.49;
  let crust=dot(vec4f(a.x,b.x,c.x,d.x),vec4f(.44,.84,.57,.31));
  return vec4f(dot(vec4f(a.x,b.x,c.x,d.x),vec4f(.51,.32,.19,.14)),gradient,crust);
}`,[noise]);

export const tilt=wgslFn<[Vec3,Vec4,Float]>(`
fn reefTilt(n:vec3f,g:vec4f,age:f32)->vec3f {
  let bump=vec3f(g.y,0.,g.z);
  return normalize(n-(bump-n*dot(n,bump))*mix(.19,.29,age));
}`);

// Narrow ribs run downwind. Displace the smaller crests by the
// preceding fold so they break up instead of forming parallel rows.
export const crust=wgslFn<[Vec2,Float,Vec4,Float]>(`
fn windpack(x:vec2f,width:f32,g:vec4f,cover:f32)->vec4f {
 if(cover<=0.){return g;}
 let r=vec2f(x.x+.127*x.y,x.y-.127*x.x);
 let fold=stoneField(r*vec2f(.32,.68),width*.68);
 let lip=stoneField(r*vec2f(1.11,3.24)+fold.x*.97,width*3.24);
 let ripple=stoneField(r*vec2f(5.87,12.49)+lip.x*.86+g.x*.78,width*12.49);
 let h=lip.x+.11*ripple.x+.23*fold.x;
 let flute=1.-smoothstep(.009,.22,abs(h));
 let bank=lip.yz*vec2f(.46,1.)+.19*fold.yz;
 let slope=.19*fold.yz+bank*clamp(-12.*h,-1.,1.)*flute+vec2f(.31,.74)*ripple.yz;
 let packed=vec4f(g.x*.86+flute*.24+fold.x*.35,g.yz*.79+slope,g.w*.93+flute*.41+ripple.x*.47);
 return mix(g,packed,cover);
}`,[noise]);

const winter=wgsl(`
// Pressed blades in two directions. Only the local blade reads a
// cell value. At a grazing angle average the blades back into litter.
fn thatch(q:vec2f,width:f32)->f32 {
 if(width>.024){return 0.;}
 let cell=vec2f(q.x*3.57+.48*sin(q.y*47.1),q.y*17.3);
 let s=salt(floor(cell));
 let d=fract(cell)-.5;
 let u=d.x+(s.x-.5)*.174;
 let t=d.y+(s.y-.5)*.29+u*((s.z-.5)*1.23+.28*u);
 let k=1.-smoothstep(.064+.13*s.w,.12+.23*s.w,abs(u));
 let r=.02+.031*s.w;
 let f=max(.022,width*14.);
 let blade=1.-smoothstep(r-f,r+f,abs(t));
 return k*blade*(.44+.56*s.y)*(1.-smoothstep(.002,.023,width));
}
fn frost(p:vec3f,n:vec3f,x:vec2f,g:vec4f,width:f32)->vec3f {
 let bare=smoothstep(155.,241.,p.y);
 let raked=vec2f(x.x+.127*x.y,x.y-.127*x.x);
 let loam=stoneField(raked*vec2f(.009,.016),width*.016).x;
 let wind=stoneField(x*vec2f(.085,.157)+loam*1.29,width*.157).x;
 let edge=stoneField(raked*vec2f(.42,1.67)+wind*.82,width*1.67).x;
 let meadow=cos(.47*x.x+.29*x.y+1.41*sin(.291*x.y))+
   sin(.61*x.y+.81*sin(.37*x.x))+.68*cos(.171*x.x-.113*x.y);
 let brush=smoothstep(-.94,1.53,meadow);
 let fleece=(brush-.42)*(1.-smoothstep(.57,3.6,width));
 let lee=n.x+.13*wind;
 let exposure=.25*loam+.36*wind+.17*edge-.29*fleece-.29*g.x+.38*lee;
 // The lowlands are dry. Keep a ribbon of crust in the lee
 // of each stand and a few broad sheets in the exposed hollows.
 let carry=.129*sin(.16*x.x-.95*x.y+1.7*wind)+.16*edge-.086*brush;
 let drift=smoothstep(1.032,1.197,n.y+exposure+carry);
 let buried=vec3f(.174,.106,.054);
 let stalk=vec3f(.627,.431,.198);
 let stubble=thatch(raked,width)+thatch(x*vec2f(1.36,1.21)+vec2f(3.,.237*x.x),width*1.24);
 let dust=stoneField(raked*vec2f(6.71,11.89)+wind+.37*g.x+.16*edge,width*11.89).x;
 let litter=.51*dust+.28*g.w+.72*stubble;
 let straw=mix(buried,stalk,clamp(.52+litter+.22*fleece,0.,1.));
 let ice=vec3f(.935,.928,.897)+.15*g.w+.13*edge+.15*wind;
 let steppe=mix(straw*(.93+.32*g.x+.26*edge),ice,drift);
 let scree=max(bare,1.-smoothstep(.68,.94,n.y));
 if(scree<=0.){return steppe;}
 // Limestone in splintered plates. The dark olive patches turn to
 // ochre at their edges. Drifts catch in the hollows between plates.
 let r=vec2f(.92*x.x+.39*x.y,.92*x.y-.39*x.x);
 let drape=stoneField(r*vec2f(.127,.193),width*.193).x;
 let ridge=stoneField(x*.42,width*.42).x;
 let split=stoneField(r*vec2f(2.61,4.57)+.38*ridge,width*4.57).x;
 let scar=(1.-smoothstep(.003,.063,abs(split+.06*g.w)))*(1.-smoothstep(.009,.056,width));
 let chip=smoothstep(-.035,.066,split-.13*g.x);
 let limestone=vec3f(.547,.514,.465)*(.79+.29*ridge+.18*drape+.45*g.w-.34*scar*chip+.17*chip);
 let olive=mix(vec3f(.372,.282,.143),vec3f(.163,.159,.086),smoothstep(.28,.56,g.w));
 let crust=mix(limestone,olive,.67*smoothstep(.25,.45,g.w+.44*g.x-.21*ridge));
 let fill=smoothstep(-.09,.09,n.y-1.091+.29*lee+.57*drape-.46*ridge-.49*g.x+.044*g.w-.25*split);
 let soil=vec3f(.227,.156,.09)*(.93+.26*g.x+.24*split);
 let margin=smoothstep(.018,.22,fill)*(1.-smoothstep(.27,.64,fill));
 let footing=mix(crust,soil,.87*margin);
 return mix(steppe,mix(footing,ice,fill*fill),scree);
}
`,[noise]);

export const limestone=wgslFn<[Vec3,Vec3,Vec2,Vec4,Float]>(`
fn chipPigment(p:vec3f,n:vec3f,x:vec2f,g:vec4f,width:f32)->vec3f {
 return frost(p,n,x,g,width);
}`,[winter]);

export const pigment=wgslFn<[Vec3,Vec3,Vec4,Vec2,Vec4,Float]>(`
fn seabed(p:vec3f,n:vec3f,s:vec4f,x:vec2f,g:vec4f,width:f32)->vec3f {
 if(s.z<=0.){return frost(p,n,x,g,width);}
 let detail=1.-smoothstep(.003,.017,width);
 let band=sin(x.x*.28+sin(x.y*.32))+.6*cos(x.y*.45+x.x*.29);
 let ripple=cos(x.x*24.+2.*sin(x.y*3.+band)+band*5.+g.x*2.);
 // The cell belongs only to an individual shell. Offset its centre,
 // angle and length independently to avoid a regular row of grains.
 let tile=vec2f(.6*x.x-.8*x.y,.8*x.x+.6*x.y)*19.+.47*sin(x.yx*8.1);
 let pick=salt(floor(tile));
 let seed=pick.x;
 let local=fract(tile)-.5-(pick.zw-.5)*.49;
 let a=pick.y*6.28;
 let lens=length(vec2f(dot(local,vec2f(cos(a),sin(a))),dot(local,vec2f(-sin(a),cos(a)))*2.83));
 let grains=select(select(0.,.08,p.y>275.),.64,x.y< -13200.);
 let shell=select(0.,detail*(1.-smoothstep(.09,.17,lens)),seed<grains);
 let sand=vec3f(.706,.663,.531)+.043*ripple*(1.-smoothstep(.012,.09,width))+.24*shell+.19*g.x;
 // Olive film breaks around raised patches of cream-coloured crust.
 let coat=smoothstep(-.03,.37,g.x+.35*g.w+.053*band+.06*n.z);
 let lace=(1.-smoothstep(.008,.097,abs(g.w+.04*band-.21)))*(1.-smoothstep(.006,.038,width));
 let chalk=vec3f(.405,.313,.219);
 let film=mix(chalk,vec3f(.196,.203,.121),coat);
 let shellRock=film*(.95+.53*g.x+.084*band+.23*g.w);
 let stone=mix(shellRock,vec3f(.824,.765,.582),.175*lace*smoothstep(-.05,.19,g.x));
 let rock=mix(stone,sand,smoothstep(.75,1.02,n.y+.06*band-.29*g.x));
 let density=sin(x.x*.72+1.4*sin(x.y*.49))+cos(x.y*.81+.27*x.x)+.49*sin(x.x*2.61-x.y);
 let shade=1.-.21*smoothstep(-.25,1.36,density)*smoothstep(112.,158.,p.y);
 let shelf=mix(vec3f(.081,.073,.063),rock*shade,smoothstep(-135.,70.,p.y));
 // During the flood, frost gives way to bare carbonate and a damp
 // margin darkens first. No remnant snow on the rising reef.
 let edge=s.x-p.y+.09*g.x;
 if(edge>1.32){return shelf;}
 let land=mix(frost(p,n,x,g,width),rock,smoothstep(.06,.73,s.z));
 let wet=1.-.34*smoothstep(-1.34,-.02,edge);
 return mix(land*wet,shelf,smoothstep(-.16,1.32,edge));
}`,[winter]);
