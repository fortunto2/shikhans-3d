import * as T from 'three/webgpu';
import type {Ground} from '../people/walk.ts';
import type {Person} from './people/pose.ts';

// Soft contact at the feet complements the engine's sun shadows on low quality
// devices. Follow the ground tangent and attenuate the mark when a foot lifts.
export function contact(scene:T.Object3D,h:Ground,people:Person[]){
  const size=64;
  const data=new Uint8Array(size*size*4);
  for(let i=0;i<size;i++)for(let j=0;j<size;j++){
    const r=((i+.5)/size*2-1)**2+((j+.5)/size*2-1)**2;
    data.set([15,10,7,Math.round(192*Math.max(0,1-r)**2.6)],4*(i*size+j));
  }
  const map=new T.DataTexture(data,size,size);
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearFilter;map.needsUpdate=true;
  const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const g=new T.PlaneGeometry(2,2).rotateX(-Math.PI/2);
  const stamps=new T.InstancedMesh(g,mat,people.length*3);
  stamps.frustumCulled=false;stamps.renderOrder=4;
  scene.add(stamps);
  const transform=new T.Object3D(),axis=new T.Vector3(0,1,0),normal=new T.Vector3();
  const shade=(x:number,z:number,yaw:number,w:number,d:number)=>{
    transform.position.set(x,h(x,z)+.026,z);
    normal.set(h(x-.17,z)-h(x+.17,z),.34,h(x,z-.17)-h(x,z+.17)).normalize();
    transform.quaternion.setFromUnitVectors(axis,normal);transform.rotateY(yaw);
    transform.scale.set(w,1,d);transform.updateMatrix();stamps.setMatrixAt(stamps.count++,transform.matrix);
  };
  return (eye:T.Vector3)=>{
    stamps.count=0;
    for(const p of people){
      if(p.hidden||Math.hypot(p.x-eye.x,p.z-eye.z)>24)continue;
      const seat=p.mount>.1;
      shade(p.x,p.z,p.yaw,seat?.86:.58,seat?1.72:.46);
      if(!seat)for(const f of p.feet){
        const x=f.p.x+.05*Math.sin(p.yaw),z=f.p.z+.05*Math.cos(p.yaw);
        const lift=Math.max(.16,1-5*Math.max(0,f.p.y-h(x,z)-.087));
        shade(x,z,p.yaw,.142*lift,.276*lift);
      }
    }
    stamps.instanceMatrix.needsUpdate=true;
  };
}
