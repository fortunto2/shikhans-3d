import * as T from 'three/webgpu';
import { positionGeometry } from 'three/tsl';
import { curve } from '../planet.ts';
import { SEED, SALT } from '../seed.ts';
import { mulberry32 } from '../noise.ts';
import { hill } from '../hill.ts';
import { ground } from './batch.ts';
import { places } from './places.ts';

export const spruceHeight=(name:string,k:number)=>[2.5,3.35,4.45,6][Number(name.slice(-1))]*k;

// Prepare the spruce shoots while the visitor approaches the avenue.
export function growNeedles() {
  return new Promise<T.MeshLambertNodeMaterial>((resolve,reject)=>{
    const worker=new Worker(new URL('./needle-worker.ts',import.meta.url),{type:'module'});
    worker.onmessage=({data}:MessageEvent<{pixels:Uint8Array<ArrayBuffer>,size:number}>)=>{
      worker.terminate();
      resolve(needles(data.pixels,data.size));
    };
    worker.onerror=e=>{worker.terminate();reject(new Error(e.message));};
    worker.postMessage(SEED);
  });
}

function needles(pixels:Uint8Array<ArrayBuffer>,size:number) {
  const map=new T.DataTexture(pixels,size,size);
  map.colorSpace=T.SRGBColorSpace;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipMapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  const m=new T.MeshLambertNodeMaterial({map,alphaTest:.14,side:T.DoubleSide,vertexColors:true});
  m.positionNode=curve(positionGeometry);
  return m;
}

export function avenue(foliage:T.MeshLambertNodeMaterial) {
  const pos:number[]=[], uv:number[]=[], colour:number[]=[], index:number[]=[];
  const rand=mulberry32(SALT^931);
  for(const [name,x,z,,scale] of places) {
    if(!name.startsWith('spruce')) continue;
    const y=ground(x,z),height=spruceHeight(name,scale);
    const tone=.79+.28*rand();
    // A card spans a single twig. Crop from the base on short shoots
    // so the needles stay the same length all the way up to the leader.
    function spray(X:number,Y:number,Z:number,a:number,rise:number,roll:number,len:number,light:number) {
      const n=pos.length/3,s=Math.sin(a),c=Math.cos(a),v=Math.sin(rise),w=Math.cos(rise);
      const p=Math.sin(roll),q=Math.cos(roll);
      const dx=c*q-s*v*p,dy=p*w,dz=-s*q-c*v*p;
      const width=Math.min(.28,len*.56);
      for(const [side,end] of [[-1,0],[1,0],[1,1],[-1,1]]) {
        const across=side*width,t=end*len;
        pos.push(X+s*w*t+dx*across,Y+v*t+dy*across,Z+c*w*t+dz*across);
        uv.push(.5+across/.56,1-(1-end)*len/.56);
        const g=light*(.63+.47*end);
        colour.push(g,g,g*1.03);
      }
      index.push(n,n+2,n+1,n,n+3,n+2);
    }
    const X=x-hill.at[0],Z=z-hill.at[1];
    const whorls=Math.round(9+height*1.45);
    for(let i=0;i<whorls;i++) {
      const t=.058+.875*(i+(i ? .36*rand()-.18 : 0))/(whorls-1),lift=y+t*height;
      const length=(1-t)*height*(.24+.075*rand())+.06;
      const count=i===whorls-1?4:5+Math.floor(2*rand());
      for(let j=0;j<count;j++) {
        const a=j*2*Math.PI/count+i*2.4+.41*rand(),s=Math.sin(a),c=Math.cos(a);
        const l=length*(.78+.4*rand()),tilt=.88*t*t-.19+rand()*.18;
        const light=tone*(.66+.43*t)*(.87+.22*rand());
        const along=l*Math.cos(tilt);
        const drop=i===0 ? ground(x+s*along,z+c*along)+.03-lift : l*Math.sin(tilt);
        const steps=Math.ceil(Math.hypot(along,drop)/.54);
        for(let k=0;k<steps;k++) {
          const u=k/steps,v=(k+1)/steps;
          // Low branches sweep down to the turf and curl up at the buds.
          const bend=(f:number)=>drop*f-(i===0 ? .19 : .38)*l*f*(1-f);
          const dy=bend(v)-bend(u),r=along/steps;
          const px=X+s*u*along,py=lift+bend(u),pz=Z+c*u*along;
          const angle=Math.atan2(dy,r);
          spray(px,py,pz,a,angle,(rand()-.5)*1.2,Math.min(.56,Math.hypot(dy,r)),light);
          for(const sign of [-1,1]) {
            const f=.14+.22*rand();
            spray(px+s*r*f,py+dy*f,pz+c*r*f,a+sign*(.41+.55*rand()),
              angle+.09+.38*rand(),sign*(.35+rand()),Math.min(.49,l*.55)*(.65+.32*rand()),light);
          }
        }
      }
    }
    for(let i=0;i<3;i++) spray(X,y+height-.28,Z,i*Math.PI/3,Math.PI/2,0,.39,tone*1.13);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colour,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(index);
  g.computeVertexNormals();
  const mesh=new T.Mesh(g,foliage);
  mesh.name='Young spruce avenue';
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.layers.enable(1);
  return mesh;
}
