import * as T from 'three/webgpu';
import { walker } from './walker.js';

// The server splits a crowd at sixty. Use a single draw for resting hikers
// and a fallback silhouette when the ten articulated slots are all in use.
export function resting(){
  const pose=walker({T,phone:true,salt:0});
  pose.update(0,[1,0,0,1.7,0,0,0,0,0,7],0);
  const mesh=pose.group.children[0] as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
  const body=new T.InstancedMesh(mesh.geometry,mesh.material,60);
  body.frustumCulled=false;
  body.castShadow=body.receiveShadow=true;
  body.layers.enable(1);
  body.count=0;
  const m=new T.Object3D(), tint=new T.Color();
  const palette=[0xfff7ec,0xc1d3dd,0xf4c187,0xdda789,0xb1c499];
  return {body,
    add(x:number,y:number,z:number,yaw:number,salt:number){
      m.position.set(x,y,z);
      m.rotation.y=yaw;
      m.scale.set(1+.035*(salt%5-2),.96+.024*(salt%4),1);
      m.updateMatrix();
      body.setMatrixAt(body.count,m.matrix);
      body.setColorAt(body.count++,tint.set(palette[salt%palette.length]));
    },
    finish(){
      body.instanceMatrix.needsUpdate=true;
      if(body.instanceColor) body.instanceColor.needsUpdate=true;
    }
  };
}

