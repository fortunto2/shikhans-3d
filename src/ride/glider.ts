import * as T from 'three/webgpu';
import { uniform } from 'three/tsl';
import { dither } from '../nanite-lib/gpu/shading.ts';
import { beforeLens } from './light.ts';
import { wing } from './wing.js';
import type { Factory } from './controller.ts';

export const glider: Factory = (s,phone,salt=0) => {
  const body = wing(T,phone,salt,true), sail = body.children[0];
  const point = new T.Vector3(), visible = uniform(1);
  const smooth = T.MathUtils.smoothstep;
  let ready = false;
  return { body, back: 10.5, focus: 1.1, pose() {
    // illuminate installs the final materials once the rig is mounted.
    if (!ready && (sail as T.Mesh).material instanceof T.MeshStandardNodeMaterial) {
      for (const mesh of body.children) {
        const mat = (mesh as T.Mesh).material as T.MeshStandardNodeMaterial;
        mat.maskNode = dither().lessThan(visible.mul(beforeLens()));
        mat.maskShadowNode = dither().lessThan(visible);
      }
      ready = true;
    }
    visible.value = 1-smooth(s.runout,.9,1.24);
    body.position.set(s.x,s.y,s.z);
    body.rotation.y = s.yaw;
    const c=Math.cos(s.yaw), d=Math.sin(s.yaw);
    const ground = (x:number,z:number) => s.land.floor(s.x+c*x+d*z,s.z-d*x+c*z)-s.y;
    const gap = -ground(0,0)-.5;
    const stand = 1-smooth(gap,.04,1.65), near = 1-smooth(gap,1.9,6);
    let pitch=s.pitch, roll=s.roll;
    sail.position.set(0,0,.24*smooth(s.runout,0,.95));
    if (near) {
      const grade=Math.atan((ground(0,-1.8)-ground(0,1.8))/3.6);
      const cross=Math.atan((ground(5,1)-ground(-5,1))*Math.cos(grade)/10);
      pitch += near*(grade+.18*Math.exp(-3*s.runout)-pitch);
      roll += near*(cross-roll);
    }
    sail.rotation.set(pitch,0,roll,'YXZ');
    if (near) {
      // Low corners of the swept planform, including the aft ties. Leave clearance
      // for the tallest reeds (1.50 m), even where a tip crosses a convex ridge.
      sail.updateMatrix();
      let lift=0;
      for (let i=-6;i<=6;i++) {
        const u=Math.abs(i)/6;
        for (const edge of [0,1]) {
          point.set(5.08*i/6,2.02-.42*u*u+edge*(.26*u-.15),-1.86+2.83*u+edge*(3.42-2.45*u)).applyMatrix4(sail.matrix);
          lift=Math.max(lift,ground(point.x,point.z)+1.62-point.y);
        }
      }
      sail.position.y=lift;
    }
    body.userData.pose(s,stand,(x:number,z:number)=>stand ? ground(x,z)+gap : 0);
  }};
};
