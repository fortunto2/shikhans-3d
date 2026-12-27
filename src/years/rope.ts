// Three lines on the ways mapped by OpenStreetMap contributors, and one inferred
// spur. The court record of 2024 tells them apart by length: 6,400 m to the soda
// works (6,285 mapped, by the angle station), 6,800 to the cement works (6,713),
// 5,940 to the soda works (5,956). Confidence 2.
import * as T from 'three/webgpu';
import { Batch,ground,type P } from '../village/batch.ts';
import { beam } from '../village/lines.ts';
import { hill } from '../hill.ts';
import { roadDistance } from '../valley.ts';
import { yearNow } from './index.ts';
import type { AddSite } from './camp.ts';
import { ropeway } from '../built/ropeway.ts';

const way=(id:number)=>ropeway.find(r=>r.id===id)!.points;
export const lines:[number,number][][]=[
  [...way(1461899360),...way(1461899361).slice(1),...way(190402803).slice(1)],
  way(109506561),
  way(190402802),
  [[-2560,-9945],[-2110,-10051]],
];
const ANGLE=way(1461899360).length-1; // (where the first line turns west, in its station)
const iron=0x302d27, rust=0x602e19, speed=3.15, spacing=60.75;
type Node={x:number;z:number;y:number;d:number};
type Span={a:Node;b:Node;angle:number;length:number;line:number;station:boolean;end:boolean};
const running=(line:number)=>line<2 ? yearNow>=1962 : yearNow>=1967;
const sag=(s:Span,f:number)=>s.a.y+(s.b.y-s.a.y)*f-4*f*(1-f)*s.length*.022;
function routes(){
  const spans:Span[]=[];
  for(let line=0;line<4;line++){
    const branch=line===3, points=lines[line];
    let a:Node|undefined;
    for(let i=1;i<points.length;i++){
      const [x,z]=points[i-1],dx=points[i][0]-x,dz=points[i][1]-z;
      const n=Math.ceil(Math.hypot(dx,dz)/150),angle=Math.atan2(dz,dx);
      for(let j=i===1?0:1;j<=n;j++){
        const u=x+dx*j/n,v=z+dz*j/n,length=Math.hypot(dx,dz)/n;
        const b:Node={x:u,z:v,y:Math.max(11,ground(u,v))+(branch?20:30),d:a?a.d+length:0};
        if(a)spans.push({a,b,angle,length,line,station:!a.d || (line===0 && i===ANGLE+1 && j===1),end:i===points.length-1 && j===n});
        a=b;
      }
    }
  }
  return spans;
}
function loading(b:Batch,x:number,y:number,close:boolean,col:number) {
  for(const i of [-7,0,7])for(const z of [-4,4]){
    const f=b.floor(x+i,z);
    // The brick plinths carry a steel lattice, with the lift machinery above.
    const base=Math.min(f+5,y-7);
    b.box(x+i,f-1,z,1.56,base-f+1,1.56,0x702f1c);
    b.box(x+i,base-.38,z,1.85,.41,1.85,0x625a4d);
    b.box(x+i,base,z,.51,y+3-base,.51,col);
    if(close && i<7)for(let j=0;j<3;j++){
      const h=(y-7-base)/3,k=base+j*h;
      for(const d of [0,1])beam(b,[x+i,k+h*d,z],[x+i+7,k+h*(1-d),z],.083,col);
      b.box(x+i+3.5,k,z,7,.18,.24,col);
    }
    if(close && i<7)for(const s of [-1,1])
      beam(b,[x+i,y-2+s*4,z],[x+i+7,y-2-s*4,z],.082,col);
  }
  if(close){
    for(const d of [-1,1]){
      b.box(x,y+.27,2.62*d,17,.2,.34,col);
      for(let i=-6;i<=6;i+=3)b.box(x+i,y+.47,2.62*d,.2,2.3,.18,col);
      for(let j=-8;j<=8;j++)b.box(x+j,y-6.5,d*4.6,.06,3.02,.17,col);
    }
    for(const i of [-7,0,7]){
      b.box(x+i,y+2.33,0,.24,.38,9,col);
      for(const d of [-1,1]){
        beam(b,[x+i,y-7,d*4],[x+i,y-13,-d*4],.075,col);
        beam(b,[x+i,y-13,d*4],[x+i,y-20,-d*4],.075,col);
      }
    }
  }
  b.box(x,y-7,0,17,.54,9,col);
  b.box(x,y+2.7,0,18,.48,10,0x46433d);
  for(const z of [-4.4,4.4]){
    b.box(x,y-6.54,z,17,3,.22,0x603121);
    b.box(x,y-.45,z,17,1,.19,col);
  }
}
function section(b:Batch,s:Span,lod:number) {
  if(yearNow===1949 || (s.line===2 && yearNow<1967) || (s.line===3 && yearNow<2012))return;
  const {a,length}=s,close=lod<2,col=s.line===3?rust:iron;
  b.frame(a.x,0,a.z,s.angle);
  if(s.station && lod<3)loading(b,0,a.y,close,col);
  else {
    const bottom=ground(a.x,a.z)-1;
    const corner=(i:number,t:number):P=>{
      const r=(1-t)*1.68+.46;
      return [i&1?r:-r,bottom+(a.y-bottom)*t,i&2?r:-r];
    };
    if(lod===3)beam(b,[0,bottom,0],[0,a.y,0],.38,col);
    else {
      for(let i=0;i<4;i++){
        beam(b,corner(i,0),corner(i,1),.12,col);
        if(close)for(let j=0;j<7;j++){
          const next=i^(i===0 || i===3?1:2);
          beam(b,corner(i,j/7),corner(next,(j+1)/7),.06,col);
          beam(b,corner(next,j/7),corner(i,(j+1)/7),.055,col);
        }
      }
      b.box(0,a.y-.2,0,.56,.27,6.8,col);
      for(const d of [-1,1])beam(b,[0,a.y-3,0],[0,a.y,d*3],.106,col);
    }
  }
  if(s.line===3 && close){
    for(let i=0;i<length;i+=3){
      const u=Math.min(length,i+3);
      const p=(x:number,d:number):P=>[x,b.floor(x,d)+.06,d];
      for(const v of [6,7.55])b.face(0x63563b,p(i,v),p(i,v+.54),p(u,v+.54),p(u,v));
    }
  }
  if(s.end && lod<3)loading(b,length,s.b.y,close,col);
  if(lod===3)return;
  const steps=close?14:7;
  for(const d of [-2.62,2.62]){
    for(let i=0;i<steps;i++){
      const t=i/steps,u=(i+1)/steps;
      beam(b,[t*length,sag(s,t),d],[u*length,sag(s,u),d],close?.046:.11,col);
    }
    if(close && s.line===3)bucket(b,length*.43,sag(s,.43),d,rust);
  }
  // Catch decking only at a crossing with a mapped road.
  if(close && s.line!==3)for(let i=6;i<length-6;i+=3){
    const [x,z]=b.point(i,0);
    if(roadDistance(x-hill.at[0],z-hill.at[1])>0)continue;
    const y=sag(s,i/length)-6;
    b.box(i,y,0,16,.32,8.6,0x544c41);
    for(const v of [-4,4])for(const u of [-7,7]){
      const base=b.floor(i+u,v);
      b.box(i+u,base-1,v,.38,y-base+1,.38,col);
    }
    i+=17;
  }
}
function bucket(b:Batch,x:number,y:number,z:number,col:number) {
  b.box(x,y-.35,z,.85,.36,.25,iron);
  for(const d of [-1,1])beam(b,[x,y-.21,z],[x+.61*d,y-1.66,z],.047,col);
  for(const d of [-1,1]){
    b.face(col,[x-.67,y-1.44,z+d*.54],[x+.67,y-1.44,z+d*.54],
      [x+.44,y-2.34,z+d*.32],[x-.44,y-2.34,z+d*.32]);
    b.face(col,[x+.67*d,y-1.44,z-.54],[x+.67*d,y-1.44,z+.54],
      [x+.44*d,y-2.34,z+.32],[x+.44*d,y-2.34,z-.32]);
  }
  b.box(x,y-2.36,z,.94,.09,.69,col);
}

function carriers(){
  const b=new Batch(false);
  // Cancel the village frame translation. One bucket in model space.
  b.frame(hill.at[0],0,hill.at[1],0);
  bucket(b,0,0,0,0x543926);
  const source=b.mesh()!;
  const mesh=new T.InstancedMesh(source.geometry,source.material,768);
  mesh.name='Limestone buckets';
  mesh.layers.enable(1);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled=false;
  return mesh;
}

export function freight(add:AddSite,scene:T.Scene) {
  const spans=routes();
  for(const s of spans)add(s.a.x,s.a.z,(b,lod)=>section(b,s,lod));
  let mesh:ReturnType<typeof carriers>|undefined;
  const matrix=new T.Matrix4();
  return (x:number,z:number,seconds:number)=>{
    if(yearNow===1949 || Math.abs(z+10600)>3300 || x>600){
      if(mesh)mesh.removeFromParent();
      return;
    }
    let n=0;
    for(const s of spans){
      const {a,length,line,angle}=s;
      if(line===3 || !running(line) || (a.x-x)**2+(a.z-z)**2>1600**2)continue;
      if(!mesh)mesh=carriers();
      for(const d of [-1,1]){
        const phase=(seconds*speed*d+line*19)%spacing;
        const side=2.62*d;
        const c=Math.cos(angle),u=Math.sin(angle);
        for(let k=Math.ceil((a.d-phase)/spacing);;k++){
          const t=k*spacing+phase-a.d;
          if(t>=length)break;
          matrix.makeRotationY(-angle);
          matrix.setPosition(a.x+c*t-u*side-hill.at[0],sag(s,t/length),a.z+u*t+c*side-hill.at[1]);
          mesh.setMatrixAt(n++,matrix);
        }
      }
    }
    if(!mesh)return;
    if(!n){mesh.removeFromParent();return;}
    if(mesh.parent!==scene)scene.add(mesh);
    mesh.count=n;
    mesh.instanceMatrix.needsUpdate=true;
  };
}
