import { Color } from 'three';
import type { Model } from './render.ts';

type Point = [number,number,number];
type Section = [number,number,number,number,number];
const {sin,cos,PI} = Math;

// Rings in a moving frame along a spine in the sagittal plane.
// Each section gives centre x,y,z, lateral and transverse radius.
export class Shape {
  p:number[]=[];
  c:number[]=[];
  i:number[]=[];
  loft(color:number, rings:Section[], n=12, shade?:(c:Color,x:number,y:number,z:number,j:number)=>void) {
    const base = this.p.length/3, rgb=new Color(color), tone=new Color();
    rings.forEach(([cx,cy,cz,w,h],j)=>{
      const a=rings[Math.max(0,j-1)], b=rings[Math.min(rings.length-1,j+1)];
      const angle=Math.atan2(b[1]-a[1],b[2]-a[2]);
      for (let k=0;k<n;k++) {
        const t=2*PI*k/n, x=cx+w*cos(t), y=cy+h*sin(t)*cos(angle), z=cz-h*sin(t)*sin(angle);
        this.p.push(x,y,z);
        tone.copy(rgb);
        shade?.(tone,x,y,z,j);
        this.c.push(tone.r,tone.g,tone.b);
        const u=base+n*j+k,v=base+n*j+(k+1)%n;
        if(j) this.i.push(u-n,v-n,u,u,v-n,v);
        if(k>0 && k<n-1) {
          if(!j) this.i.push(base,v,u);
          if(j===rings.length-1) this.i.push(base+n*j,u,v);
        }
      }
    });
  }
  oval(color:number,[x,y,z]:Point,[w,h,d]:Point,n=10) {
    const rings:Section[]=[];
    for(let j=0;j<=6;j++) {
      const a=(j/6-.5)*3.12;
      rings.push([x,y,z+d*sin(a),w*cos(a),h*cos(a)]);
    }
    this.loft(color,rings,n);
  }
}

export function sculpt(count:number, draw:(s:Shape,pose:number)=>void):Model {
  const s=new Shape();
  draw(s,0);
  const poses=[new Float32Array(s.p)];
  for(let i=1;i<count;i++){
    const other=new Shape();
    draw(other,i);
    poses.push(new Float32Array(other.p));
  }
  return {index:new Uint16Array(s.i),color:new Float32Array(s.c),poses};
}

