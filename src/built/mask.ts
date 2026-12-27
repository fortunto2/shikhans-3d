import { insidePit } from '../karst.ts';
import { yearNow } from '../years/index.ts';
import { lifts, pistes } from './ropeway.ts';

// The kerbs run on 103.4 degrees. The nine broad steps turn a degree
// towards the centre of the round landing.
export const footX=-689.6, footZ=-251.6;
const rad=Math.PI/180;
export const dx=Math.sin(103.4*rad), dz=-Math.cos(103.4*rad);
// Faded oval of bare sand around the pavilion, worn farther towards
// the parking than up the avenue. The two scales break up its edge.
export function forecourt(x:number,z:number) {
  const a=x+839,b=z+287;
  if(Math.abs(a)>22 || Math.abs(b)>17) return 20;
  const u=a*dx+b*dz,v=b*dx-a*dz;
  return Math.hypot((u+3)*.74,v)-10.4+.76*Math.sin(.7*u+.43*v)+.48*Math.sin(1.23*v-.25*u);
}
export function plaza(x:number,z:number,extra=0) {
  if(x < -1010 || x > -640 || z < -340 || z > -175) return false;
  const u=x-footX, v=z-footZ, along=u*dx+v*dz, across=v*dx-u*dz;
  const bays=(x+963-.49*(z+296))/2.49;
  return (along>=-151 && along<=13 && Math.abs(across)<2.06+extra)
    || (x+668)**2+(z+246)**2 < (10.45+extra)**2
    || forecourt(x,z)<extra
    || (Math.abs(x+671)<2+extra && Math.abs(z+278)<8+extra)
    || (Math.abs(bays)<6+extra/2 && z+bays > -310-extra && z+bays < -188+extra);
}
const lanes=[...lifts,...pistes].flatMap((points,i)=>points.slice(1).map(([x,z],j)=>{
  const [a,b]=points[j],u=x-a,v=z-b;
  return {a,b,u,v,scale:1/(u*u+v*v),width:i<3?6:i===4?7:12};
}));
/** On a lift's or a run's lane, `beside` metres past its edge counted in. */
export function piste(x:number,z:number,beside=0) {
  if(z > -15400+beside || z < -16000-beside || x < -800-beside || x > -155+beside) return false;
  return lanes.some(({a,b,u,v,scale,width})=>{
    const t=Math.min(1,Math.max(0,((x-a)*u+(z-b)*v)*scale));
    return (x-a-u*t)**2+(z-b-v*t)**2 < (width+beside)**2;
  });
}
// The entrance, the lifts and the standing ruin are shown from the stop of 2012 on.
export const BUILT=2012;
export const reserved = (x:number,z:number,date=yearNow) => insidePit(x,z)
  || (date>=BUILT && (plaza(x,z,2) || piste(x,z) || (Math.abs(x+378)<20 && Math.abs(z-345)<19)));
