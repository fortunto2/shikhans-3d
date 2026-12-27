import { spruceHeight } from './spruce.ts';
import { Batch, ground, type Shape, type P } from './batch.ts';
import { places } from './places.ts';
import { dx,dz,footX,footZ } from './mask.ts';

const step=Math.PI*14.5/180, sx=Math.cos(step), sz=Math.sin(step);
export const sill=()=>ground(footX,footZ)+.085;
export function deck(x:number,z:number) {
  if(x < -844 || x > -656 || z < -294 || z > -232) return -Infinity;
  if((x+839)**2+(z+287)**2 < 4.4**2) return ground(-839,-287)+.26;
  const a=x-footX,b=z-footZ, t=a*sx+b*sz;
  if(t>=0 && t<=12.4 && Math.abs(b*sx-a*sz)<1.69)
    return sill()+.1751*Math.min(9,1+Math.floor(t/1.3571));
  if((x+668)**2+(z+246)**2 < 10.23**2) return sill()+1.59;
  const s=a*dx+b*dz;
  if(s<=0 && s>=-147 && Math.abs(b*dx-a*dz)<1.82) return ground(x,z)+.08;
  return -Infinity;
}

function path(b:Batch) {
  function pavement(s:number,u:number):P {
    const x=footX+dx*s-dz*u,z=footZ+dz*s+dx*u;
    return [x,ground(x,z)+.08,z];
  }
  for(let i=-147;i<0;i++) for(let j=-2;j<2;j++) {
    const u=j*.875,v=u+.875;
    b.face(pavement(i,u),pavement(i,v),pavement(i+1,v),pavement(i+1,u),0xded5bf,3,.92+.07*Math.sin(i*57+j*13));
  }
}

export function entrance(models:Map<string,Shape>,ruin:boolean,far=false) {
  const b=new Batch(), base=sill();
  if(!ruin) path(b);
  for(const [name,x,z,degrees,k,seed=0] of places) {
    const car=name.startsWith('car');
    if(ruin!==name.startsWith('ruin')) continue;
    if(far && !/^(pavilion|platform|letters|steps|pole)/.test(name)) continue;
    if(name.startsWith('spruce')) {
      const y=ground(x,z),h=spruceHeight(name,k);
      b.beam([x,y-.16,z],[x,y+h,z],h*.015,0x61422d,.009);
      continue;
    }
    const shape=models.get(name);
    if(!shape) continue;
    const t=degrees*Math.PI/180, u=Math.sin(t), v=-Math.cos(t);
    const follows=name==='kerb0' || name==='fence0';
    const h=name==='steps0'?base:name==='platform0'?base+1.576:
      ruin?ground(x,z)+1.8:ground(x,z);
    // Cars use a tangent plane so the body stays rigid over the camber.
    const gx=car?(ground(x+1,z)-ground(x-1,z))*.5:0;
    const gz=car?(ground(x,z+1)-ground(x,z-1))*.5:0;
    // The three kits share vertex order. Only paint differs in the RGB streams.
    let kit=shape;
    if(car) {
      const cream=models.get('car0'), blue=models.get('car1');
      const paint=[0xebeae4,0x883e36,0x59655d,0xc3c5c6,0x435369,0xaba090,0x454448][(seed*31>>4)%7];
      if(cream && blue) {
        const rgb=shape.rgb.slice();
        for(let i=0;i<rgb.length;i+=3) {
          if(cream.rgb[i]===blue.rgb[i]) continue;
          const gain=cream.rgb[i]/230;
          for(let j=0;j<3;j++) rgb[i+j]=Math.min(255,((paint>>(16-8*j))&255)*gain);
        }
        kit={...shape,rgb};
      }
    }
    b.stamp(kit,(side,y,back)=>{
      const a=k*(-side*v-back*u), c=k*(side*u-back*v);
      const floor=follows?ground(x+a,z+c)+(name==='kerb0' ? .08:0):h+gx*a+gz*c+(car ? .071:0);
      return [x+a,floor+k*y,z+c];
    },ruin?1:name==='platform0'?3:name==='steps0'?2:-1,name==='lamp0');
  }
  return b.mesh(ruin?'Toratau ruin':'Toratau west');
}
