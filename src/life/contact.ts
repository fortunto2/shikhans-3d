import * as T from 'three/webgpu';
import { dither } from '../nanite-lib/gpu/shading.ts';
import { attribute, uv } from 'three/tsl';
import { heightAt } from '../valley.ts';
import { slope } from './motion.ts';
import type { Animal } from './habitat.ts';

// A small penumbra under the belly survives when a hoof is narrower
// than the shadow texel. The actual cast shadow stays sun-directed.
export function contact(scene:T.Scene,coverage={shadow:1}) {
  const mat=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,color:0x21150e});
  mat.opacityNode=uv().sub(.5).length().mul(2).oneMinus().max(0).pow(1.6).mul(.53);
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(2,2).rotateX(-Math.PI/2),mat,80);
  // One scalar per contact, including the four hooves, on the instance itself.
  const share=new T.InstancedBufferAttribute(new Float32Array(80),1);
  mesh.geometry.setAttribute('contactShare',share);
  mat.maskNode=dither().lessThan(attribute<'float'>('contactShare','float'));
  mesh.frustumCulled=mesh.visible=false;
  scene.add(mesh);
  const pose=new T.Object3D();
  let n=0;
  return {
    add(a:Animal,lift:number){
      if(lift>.25||n>=75)return;
      const {x,z,yaw,kind}=a;
      share.array.fill(coverage.shadow,n,n+5);
      const length=(kind==='horse'?1.27:kind==='hare'?.4:kind==='fox'?.52:.83)*a.size;
      pose.position.set(x,heightAt(x,z)+.014,z);
      pose.rotation.set(slope(x,z,yaw,length*.55),yaw,-slope(x,z,yaw+Math.PI/2,length*.32),'YXZ');
      pose.scale.set(length*.53,1,length);
      pose.updateMatrix();
      mesh.setMatrixAt(n++,pose.matrix);
      if(kind!=='horse'||a.flight>0||a.wait>0)return;
      for(const side of [-1,1])for(const rear of [false,true]){
        const localX=side*.192*a.size;
        const localZ=((rear?.55:-.57)-side*(rear?.085:.11))*a.size;
        const X=x+Math.cos(yaw)*localX+Math.sin(yaw)*localZ;
        const Z=z-Math.sin(yaw)*localX+Math.cos(yaw)*localZ;
        pose.position.set(X,heightAt(X,Z)+.011,Z);
        pose.scale.set(.162*a.size,1,.185*a.size);
        pose.updateMatrix();
        mesh.setMatrixAt(n++,pose.matrix);
      }
    },
    flush(){
      mesh.visible=n>0;
      mesh.count=n;
      if(n)share.needsUpdate=mesh.instanceMatrix.needsUpdate=true;
      n=0;
    }
  };
}

