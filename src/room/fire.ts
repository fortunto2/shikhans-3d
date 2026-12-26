import * as T from 'three/webgpu';
import { heightAt } from '../valley.ts';

// One batch of charred wood, one of luminous motes. A real point light would
// invalidate the pipelines of every lit tree and blade of grass on arrival.
export function hearth(x:number,z:number){
  const root=new T.Group();
  const y=heightAt(x,z);
  root.position.set(x,y,z);
  const wood=new T.InstancedMesh(new T.CylinderGeometry(.04,.057,.7,8),
    new T.MeshStandardMaterial({color:0x49342b,roughness:1}),8);
  wood.castShadow=wood.receiveShadow=true;
  const m=new T.Object3D();
  for(let i=0;i<8;i++){
    const a=i*2.4;
    m.position.set(.16*Math.sin(a),.117,.16*Math.cos(a));
    m.rotation.set(1.12,a,0,'YXZ');
    m.updateMatrix();
    wood.setMatrixAt(i,m.matrix);
  }
  const bytes=new Uint8Array(32*32*4);
  for(let i=0;i<1024;i++){
    const u=(i%32-15.5)/16, v=((i>>5)-15.5)/16;
    bytes.fill(255,4*i,4*i+3);
    bytes[4*i+3]=255*Math.max(0,1-u*u-v*v)**2;
  }
  const map=new T.DataTexture(bytes,32,32);
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  const glow=new T.InstancedMesh(new T.PlaneGeometry(1,1),
    new T.MeshBasicMaterial({map,blending:T.AdditiveBlending,transparent:true,depthWrite:false}),72);
  glow.frustumCulled=false;
  const colour=new T.Color();
  root.add(wood,glow);
  return {root,update(t:number,camera:T.Camera){
    for(let i=0;i<72;i++){
      const a=i*2.4, f=(i*.618+t*(.62+.15*Math.sin(i)))%1;
      const spark=i>=46;
      const r=spark?.14+f*.22:.19*Math.sin(i*13)*(1-f);
      const h=spark?.26+1.2*f:.1+f*(.53+.15*Math.sin(t*6+i));
      const w=spark?.045*(1-f):.19*(1-f)+.055;
      m.position.set(r*Math.sin(a)+.21*h*h*Math.sin(4*t+a),h,r*Math.cos(a));
      m.scale.set(w,2.3*w,w);
      m.quaternion.copy(camera.quaternion);
      m.rotateZ(.27*Math.sin(a+t*8));
      colour.setRGB(2.4,.12+.81*(1-f)**3,.026);
      if(i===0){
        m.position.set(0,.34,0);
        m.scale.setScalar(1.9);
        colour.setRGB(.45,.1,.018);
      }
      m.updateMatrix();
      glow.setMatrixAt(i,m.matrix);
      glow.setColorAt(i,colour);
    }
    glow.instanceMatrix.needsUpdate=true;
    glow.instanceColor!.needsUpdate=true;
  }};
}

