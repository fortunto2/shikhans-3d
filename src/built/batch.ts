import * as T from 'three/webgpu';
import { material, ground, type P } from '../village/batch.ts';
import { hill } from '../hill.ts';
import { grab } from '../grab.ts';
import { unpack } from '../valley.ts';

export interface Shape { xyz:Int16Array; rgb:Uint8Array; index:Uint16Array }

// Kit records are little-endian millimetres, face tints and local indices.
// The original image atlases are discarded. The village shader lays its generated
// wood, masonry and gravel over the tints with the same sun and night lighting.
export async function shapes() {
  const bytes = await unpack(await (await grab('./valley/built.bin')).arrayBuffer());
  const models = new Map<string,Shape>(), view = new DataView(bytes);
  for (let p=0; p<bytes.byteLength;) {
    const name = new TextDecoder().decode(new Uint8Array(bytes,p,12)).replace(/\0+$/, '');
    const n=view.getUint16(p+12,true), count=view.getUint16(p+14,true);
    p+=16;
    const xyz=new Int16Array(bytes,p,n*3); p+=6*n;
    const rgb=new Uint8Array(bytes,p,n*3); p+=3*n;
    const index=new Uint16Array(bytes,p,count); p+=2*count;
    models.set(name,{xyz,rgb,index});
  }
  return models;
}

const linear = Array.from({length:256},(_,i)=>255 * (i/255)**2.2);
export class Batch {
  private pos:number[]=[];
  private rgb:number[]=[];
  private uv:number[]=[];
  private tiles:number[]=[];
  private lit:number[]=[];
  private idx:number[]=[];
  vertex([x,y,z]:P, color:number, tile=-1, gain=1, light=0) {
    this.pos.push(x-hill.at[0],y,z-hill.at[1]);
    for(const c of [color>>16&255,color>>8&255,color&255]) this.rgb.push(Math.min(255,linear[c]*gain));
    this.uv.push((x+.36*z)/3,(tile===3?z:y+.21*z)/3);
    this.tiles.push(tile);
    this.lit.push(light);
    return this.tiles.length-1;
  }
  face(a:P,b:P,c:P,d:P,color:number,tile=-1,gain=1) {
    const i=this.vertex(a,color,tile,gain);
    this.vertex(b,color,tile,gain); this.vertex(c,color,tile,gain); this.vertex(d,color,tile,gain);
    this.idx.push(i,i+1,i+2,i,i+2,i+3);
  }
  // A tapered blade with a folded shoulder. The thicker dark bases
  // disappear in the short turf around each hollow.
  blade(x:number,y:number,z:number,a:number,h:number,d:number,w:number,color:number,gain:number) {
    const s=Math.sin(a),c=Math.cos(a);
    const at=(t:number,r:number,k:number)=>this.vertex(
      [x+s*d*t*t+c*r*w,y+h*t,z+c*d*t*t-s*r*w],color,-1,k*gain);
    const i=at(0,-1,.42);
    at(0,1,.52); at(.62,-.65,.88); at(.62,.65,1.08); at(1,0,1.47);
    this.idx.push(i,i+1,i+2,i+1,i+3,i+2,i+2,i+3,i+4);
  }
  // A square section along any axis, also used for narrow cable runs.
  beam(a:P,b:P,r:number,color:number,end=r) {
    const p=new T.Vector3(...a), q=new T.Vector3(...b), dir=q.clone().sub(p).normalize();
    const side=new T.Vector3(0,1,0);
    if(Math.abs(dir.y)>.99) side.set(1,0,0);
    side.cross(dir).normalize();
    const up=dir.clone().cross(side);
    const corner=(v:T.Vector3,i:number,w:number):P=>v.clone().addScaledVector(side,i&2?w:-w)
      .addScaledVector(up,(i+1)&2?w:-w).toArray();
    for(let i=0;i<4;i++) this.face(corner(p,i,r),corner(p,i+1,r),corner(q,i+1,end),corner(q,i,end),color);
  }
  stamp(shape:Shape, point:(u:number,y:number,v:number)=>P, tile:number, lamp=false) {
    const start=this.tiles.length, {xyz,rgb,index}=shape;
    for(let i=0;i<xyz.length;i+=3) {
      const y=xyz[i+1]*.001;
      this.vertex(point(xyz[i]*.001,y,xyz[i+2]*.001),rgb[i]<<16|rgb[i+1]<<8|rgb[i+2],tile,
        .76+.24*Math.min(1,Math.max(0,y+.4)),lamp && y>6.9 && xyz[i]>1000 ? 1:0);
    }
    for(const i of index) this.idx.push(start+i);
  }
  mesh(name:string,cast=true) {
    if(!this.tiles.length) return;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    g.setAttribute('color',new T.Uint8BufferAttribute(this.rgb,3,true));
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    g.setAttribute('tile',new T.Float32BufferAttribute(this.tiles,1));
    g.setAttribute('lit',new T.Float32BufferAttribute(this.lit,1));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const mesh=new T.Mesh(g,material);
    mesh.name=name;
    mesh.castShadow=cast;
    mesh.receiveShadow=true;
    mesh.layers.enable(1);
    return mesh;
  }
}
export { ground, type P };
