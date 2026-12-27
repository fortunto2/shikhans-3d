import * as T from 'three/webgpu';
import { makeHorseman } from '../ride/horseman.js';
import { bicycle, makeRider } from '../ride/rider.js';
import { mounted } from '../ride/akbuzat/ride.ts';
import { saucer } from '../ride/saucer.js';
import { makeSup } from '../ride/board.js';
import { wing } from '../ride/wing.js';
import { illuminate } from '../ride/light.ts';
import type { Vec4 } from '../types.ts';
import type { Row } from './wire.ts';
import { walker } from './walker.js';
import { heightAt } from '../valley.ts';

export function dispose(root:T.Object3D) {
  root.removeFromParent();
  root.traverse(o=>{
    if(o instanceof T.Mesh){
      o.geometry.dispose();
      o.material.map?.dispose();
      o.material.dispose();
      if(o instanceof T.InstancedMesh) o.dispose();
    }
  });
}

export function figure(kind:number, salt:number, cover:Vec4,phone=true) {
  const root=new T.Group();
  let animate:(dt:number,r:Row,t:number)=>void=()=>{};
  let time=0, still=false, elapsed=0, next=0;
  if(kind===2){
    const frame=bicycle(T,phone), rider=makeRider({T,phone,salt});
    frame.group.position.z=rider.group.position.z=.56;
    root.add(frame.group,rider.group);
    let spin=0;
    animate=(dt,r,t)=>{
      frame.spin(spin+=dt*r[7]/.368,r[8]);
      rider.update(dt,{crank:r[8],effort:Math.min(1,Math.abs(r[7])),lean:r[6],stand:0,stop:Math.max(0,1-Math.abs(r[7])*2),t});
    };
  } else if(kind===5){
    const rig=makeHorseman({T,phone,salt}), foot=new T.Vector3();
    root.add(rig.group);
    const contact=(x:number,z:number)=>{
      foot.set(x,0,z).applyMatrix4(root.matrixWorld);
      return heightAt(foot.x,foot.z)-foot.y;
    };
    animate=(dt,r,t)=>{
      const speed=Math.abs(r[7]);
      root.updateMatrixWorld();
      rig.update(dt,{phase:r[8],gait:speed<.1?0:speed<2.6?1:speed<6?2:3,speed,turn:0,lean:r[6],t,loose:99,aimYaw:0,aimPitch:0,contact});
    };
  } else if(kind===8){
    const rig=mounted(phone,salt,heightAt,phone);
    root.add(rig.body);
    // The row tells where he is and how fast; that he flies is seen from his height.
    let air=0,last=NaN,rise=0;
    animate=(dt,r)=>{
      const {x,y,z}=root.position, up=y-heightAt(x,z)>.6;
      if(dt>0 && Number.isFinite(last)) rise+=((y-last)/dt-rise)*Math.min(1,3*dt);
      last=y;
      air=Math.max(0,Math.min(1,air+(up?dt:-dt)));
      rig.update(dt,{speed:Math.abs(r[7]),air,spread:air,stoop:up?Math.max(0,Math.min(1,(-rise-7)/12)):0,rise:up?rise:0,drive:Math.min(1,Math.abs(r[7])/17),roll:0,turn:0});
    };
  } else if(kind===6){
    const rig=saucer(T,phone);
    rig.group.scale.setScalar(.72);
    root.add(rig.group);
    animate=(dt,r)=>{rig.rotor.rotation.y+=dt*(.32+Math.abs(r[7])*.05);};
  } else if(kind===3){
    const rig=makeSup({T,phone});
    root.add(rig.group);
    animate=(dt,r,t)=>rig.update(dt,{t,phase:r[8],speed:r[7],side:1,power:Math.min(1,Math.abs(r[7])),turn:0,lean:r[6],sit:0,brake:0});
  } else if(kind===0) root.add(wing(T,phone,salt));
  else {
    const rig=walker({T,phone,salt});
    root.add(rig.group);
    animate=rig.update;
  }
  root.userData.airborne=kind===0||kind===6||kind===8;
  const before=illuminate(root,cover,.35,.7); // (people stand close to each other: only what touches the lens goes)
  return {root,kind,busy:0,pose(dt:number,r:Row,y:number,distance:number){
    // Keep the vehicle moving every frame, but skin its limbs only at
    // film cadence beyond arm’s reach. Settle motion history on a held pose.
    elapsed+=dt;
    time+=dt;
    const interval=distance<3 ? 0 : distance<12 ? 1/24 : distance<45 ? 1/15 : 1/8;
    const change=root.userData.gesture!==r[5] && kind===1;
    // A stationary walker has no deforming vertices. Keep previous positions
    // equal to this pose after the last moving frame for temporal resolve.
    const idle=kind===1 && r[7]===0 && r[5]!==1;
    if(idle && still && root.position.x===r[1] && root.position.y===y && root.position.z===r[2] &&
       root.userData.yaw===r[4] && root.userData.gesture===r[5]){
      elapsed=0; // (or his first step after a minute's rest was a minute long)
      return;
    }
    still=idle;
    root.userData.yaw=r[4];
    root.userData.gesture=r[5];
    before();
    root.position.set(r[1],y,r[2]);
    root.rotation.set([0,2,5,6,8].includes(kind)?r[5]:0,r[4],kind===1?0:r[6],'YXZ');
    if(time>=next || change){
      animate(elapsed,r,time);
      elapsed=0;
      next=Math.max(time,next+interval-.0001);
    }
    if(idle) before();
  }};
}

