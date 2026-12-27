import * as T from 'three/webgpu';
import { uv } from 'three/tsl';
import { day, localHour } from '../sky/hours.ts';
import { SALT } from '../seed.ts';

export type Flue=[number,number,number];
// One transparent draw. Keep the smoke local and let mist swallow it.
export function smoke(scene:T.Scene, camera:T.PerspectiveCamera) {
  const mat=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,color:0x969188});
  mat.opacityNode=uv().sub(.5).length().smoothstep(.02,.5).oneMinus().mul(.115);
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(1,1),mat,60);
  mesh.name='Chimney smoke';
  mesh.frustumCulled=false;
  mesh.visible=false;
  scene.add(mesh);
  const puff=new T.Object3D();
  let bark=0;
  return (flues:Flue[],near:boolean)=>{
    const now=performance.now()/1000;
    if(near && now>bark) {
      // The audio owner can subscribe and route through the existing mute bus.
      bark=now+44+(SALT%31);
      window.dispatchEvent(new CustomEvent('village-dog',{detail:{distance:180}}));
    }
    mesh.visible=flues.length>0 && (localHour.value>18 || day.value<.75);
    if(!mesh.visible) return;
    let n=0;
    for(const [x,y,z] of flues) {
      if(n>=60 || Math.hypot(camera.position.x-x,camera.position.z-z)>125) continue;
      for(let i=0;i<6;i++) {
        const t=(now*.148+Math.abs(x)+i/6)%1;
        puff.position.set(x+2.65*t*t,y+4.3*t,z+.33*t*Math.sin(6*t+now));
        puff.quaternion.copy(camera.quaternion);
        puff.scale.setScalar((.32+1.68*t)*Math.min(1,(1-t)*5));
        puff.updateMatrix();
        mesh.setMatrixAt(n++,puff.matrix);
      }
    }
    mesh.count=n;
    mesh.instanceMatrix.needsUpdate=true;
  };
}

