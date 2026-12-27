import { inPatch, revision } from '../years/index.ts';
import { HILLS } from '../hill.ts';
import * as T from 'three/webgpu';
import { curve } from '../planet.ts';
import { dither } from '../nanite-lib/gpu/shading.ts';
import { uniform, select, attribute, positionGeometry, positionLocal, texture, vec2, vec3, uv } from 'three/tsl';
import { heightAt } from '../valley.ts';
import { setEmissive } from '../three-gaps.ts';
import { day } from '../sky/hours.ts';
import { swatches } from './swatches.ts';
import { hill } from '../hill.ts';

export type P = [number, number, number];
export const material = new T.MeshLambertNodeMaterial({vertexColors:true, side:T.DoubleSide, flatShading:true});
material.positionNode = curve(positionGeometry);
const tile=attribute<'float'>('tile','float');
const sample=texture(swatches(),vec2(uv().x,uv().y.fract().mul(.98).add(.01).add(tile.max(0)).mul(.25)));
material.colorNode=vec3(tile.lessThan(0).select(1,sample.r.mul(1.14)));
setEmissive(material,vec3(1,.46,.14).mul(day.oneMinus()).mul(attribute<'float'>('lit','float')).mul(2.6));
const distant = new T.MeshLambertNodeMaterial({vertexColors:true,side:T.DoubleSide,flatShading:true});
distant.positionNode=curve(positionLocal);
// One value per draw. Negative encodes the complementary side including zero.
// Both meshes test the same pixel, even where their roof heights differ.
const share=uniform(1).onObjectUpdate(({object})=>object?.userData.share ?? 1);
const sampleAt=dither();
material.maskNode=distant.maskNode=select(share.lessThan(0),
  sampleAt.greaterThanEqual(share.negate().sub(1)),sampleAt.lessThan(share));
export const ground = (x:number,z:number) => heightAt(x-hill.at[0],z-hill.at[1]);

interface Footing { x:number; z:number; start:number; end:number; floor:number }
const foundations=new Map<T.BufferGeometry,Footing[]>();
let seen=0;
export function followFoundations() {
  if(seen===revision)return;
  seen=revision;
  for(const [geometry,ranges] of foundations){
    const attr=geometry.getAttribute('position');
    let moved=false;
    for(const r of ranges){
      const y=ground(r.x,r.z),dy=y-r.floor;
      if(!dy)continue;
      for(let i=r.start+1;i<r.end;i+=3)attr.array[i]+=dy;
      r.floor=y;
      moved=true;
    }
    if(moved){attr.needsUpdate=true;geometry.boundingSphere=null;}
  }
}

// One indexed draw per occupied cell. All dimensions in metres in the local
// frame of a house, with +z pointing out of its front and y=0 at the sill.
export class Batch {
  readonly flues:[number,number,number][]=[];
  private readonly detailed:boolean;
  constructor(detailed:boolean) { this.detailed=detailed; }
  private pos:number[] = [];
  private lights:number[]=[];
  private coords:number[]=[];
  private tiles:number[]=[];
  tile=-1;
  private rgb:number[] = [];
  private index:number[] = [];
  x=0; y=0; z=0; c=1; s=0;

  private feet?:Footing[];
  private footing?:Footing;
  frame(x:number,y:number,z:number,a:number) {
    if(this.footing) this.footing.end=this.pos.length;
    this.footing=undefined;
    if(inPatch(x-HILLS.shakhtau.at[0],z-HILLS.shakhtau.at[1])){
      this.footing={x,z,start:this.pos.length,end:0,floor:ground(x,z)};
      (this.feet??=[]).push(this.footing);
    }
    this.x=x; this.y=y; this.z=z; this.c=Math.cos(a); this.s=Math.sin(a);
  }
  point(u:number,v:number):[number,number] {
    return [this.x+this.c*u-this.s*v,this.z+this.s*u+this.c*v];
  }
  floor(u:number,v:number) {
    return ground(...this.point(u,v))-this.y;
  }
  face(color:number, a:P,b:P,c:P,d?:P,shade?:number[]) {
    const start=this.pos.length/3;
    const r=color>>16&255, g=color>>8&255, blue=color&255;
    for (const [u,y,v] of d ? [a,b,c,d] : [a,b,c]) {
      this.pos.push(this.x-hill.at[0]+this.c*u-this.s*v,this.y+y,this.z-hill.at[1]+this.s*u+this.c*v);
      const gain=shade?.[this.pos.length/3-start-1] ?? 1;
      this.rgb.push(r*gain,g*gain,blue*gain);
      if(!this.detailed) continue;
      const floor=this.tile===3,roof=this.tile===0;
      const scale=floor?4:roof?4.8:2.5;
      this.tiles.push(this.tile);
      this.coords.push((floor||roof||Math.abs(a[0]-b[0])>Math.abs(a[2]-b[2])?u:v)/scale,
        (floor||roof?v:y)/scale);
      this.lights.push(color>>>24);
    }
    this.index.push(start,start+1,start+2);
    if(d) this.index.push(start,start+2,start+3);
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,col:number,top=col) {
    const l=x-w/2,r=x+w/2,b=z-d/2,f=z+d/2,t=y+h;
    this.face(col,[l,y,f],[r,y,f],[r,t,f],[l,t,f]);
    this.face(col,[r,y,b],[l,y,b],[l,t,b],[r,t,b]);
    this.face(col,[r,y,f],[r,y,b],[r,t,b],[r,t,f]);
    this.face(col,[l,y,b],[l,y,f],[l,t,f],[l,t,b]);
    this.face(top,[l,t,f],[r,t,f],[r,t,b],[l,t,b]);
  }
  mesh() {
    const shadows=this.detailed;
    if (!this.pos.length) return;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    g.setAttribute('color',new T.Uint8BufferAttribute(this.rgb,3,true));
    if(shadows) {
      g.setAttribute('lit',new T.Float32BufferAttribute(this.lights,1));
      g.setAttribute('uv',new T.Float32BufferAttribute(this.coords,2));
      g.setAttribute('tile',new T.Float32BufferAttribute(this.tiles,1));
    }
    if(this.feet){
      if(this.footing)this.footing.end=this.pos.length;
      foundations.set(g,this.feet);
      g.addEventListener('dispose',()=>foundations.delete(g));
    }
    g.setIndex(this.index);
    g.computeVertexNormals();
    const mesh=new T.Mesh(g,shadows?material:distant);
    mesh.name='Village';
    mesh.receiveShadow=true;
    mesh.castShadow=shadows;
    mesh.layers.enable(1);
    return mesh;
  }
}
