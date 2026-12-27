import * as T from 'three/webgpu';
import { makeHorseman } from './horseman.js';
import { makeTargets } from './targets.js';
import type { Factory } from './controller.ts';
import { clamp,ease } from './rules.ts';

export const horse: Factory = (s,phone,salt=0) => {
  const rig = makeHorseman({T,phone,salt}), body = rig.group;
  const { floor, wet } = s.land;
  const layout = [[19,.18],[32,-.29],[46,.25]];
  const spots: number[][] = [];
  function place() {
    layout.forEach(([r,offset],i) => {
      for (let n=0;n<24;++n) {
        const yaw=s.yaw+offset+(n%2 ? 1 : -1)*Math.ceil(n/2)*Math.PI/12;
        const x=s.x-r*Math.sin(yaw), z=s.z-r*Math.cos(yaw);
        if (!wet(x,z)) { spots[i]=[x,z,yaw]; return; }
      }
      spots[i]=[];
    });
  }
  place();
  const targets = makeTargets({T,hgt:floor,spots});
  const arrows = Array.from({length:6},()=>{
    const mesh = rig.arrow.clone();
    mesh.visible = false;
    return {mesh, v:new T.Vector3(), age:0};
  });
  let count=0, phase=0, gait=0, release=1, aimYaw=0, aimPitch=0;
  const axis = new T.Vector3(0,0,-1), tmp = new T.Vector3(), old = new T.Vector3();
  const foot = new T.Vector3();
  function contact(x:number,z:number) {
    foot.set(x,0,z).applyMatrix4(body.matrixWorld);
    return floor(foot.x,foot.z)-foot.y;
  }
  return { body, back:6.1, focus:2.12, side:1.05, extras:[targets.group,...arrows.map(a=>a.mesh)],
    reset() {
      count=phase=gait=aimYaw=aimPitch=0;
      release=1;
      for (const a of arrows) a.mesh.visible=false;
      place();
      targets.reset();
    },
    shoot(camera,x,y) {
      camera.updateMatrixWorld();
      const ray = new T.Raycaster();
      ray.setFromCamera(new T.Vector2(x,y),camera);
      let far = 110;
      for (let r=6;r<far;r+=1) {
        ray.ray.at(r,tmp);
        if (tmp.y<floor(tmp.x,tmp.z)) far=r;
      }
      for (const [tx,tz] of spots) for (const h of [1.245,4.64]) {
        if (tx===undefined) continue;
        tmp.set(tx,floor(tx,tz)+h,tz);
        const d = tmp.distanceTo(camera.position);
        if (d<=far+1 && ray.ray.distanceToPoint(tmp)<.5+.017*d) far=d;
      }
      const a = arrows[count++%arrows.length];
      a.mesh.position.copy(rig.muzzle().origin);
      a.mesh.visible = true;
      a.age=release=0;
      a.v.copy(ray.ray.at(far,tmp)).sub(a.mesh.position);
      const distance = a.v.length();
      a.v.normalize().multiplyScalar(58);
      a.v.y += 4.905*distance/58;
      const az = Math.atan2(-a.v.x,-a.v.z)-s.yaw;
      aimYaw = clamp(Math.atan2(Math.sin(az),Math.cos(az)),-2.6,2.6);
      aimPitch = Math.atan2(a.v.y,Math.hypot(a.v.x,a.v.z));
    },
    pose(dt) {
      body.position.set(s.x,s.y,s.z);
      body.rotation.set(s.pitch,s.yaw,0,'YXZ');
      body.updateMatrixWorld();
      const g = s.speed<.1 ? 0 : s.speed<2.6 ? 1 : s.speed<6 ? 2 : 3;
      gait += (g-gait)*ease(5,dt);
      if (g) phase = (phase+dt/rig.strideSeconds(Math.max(1,gait),s.speed))%1;
      release += dt;
      rig.update(dt,{phase,gait,speed:s.speed,turn:s.turn,lean:s.roll,t:s.time,
        loose:release,aimYaw,aimPitch,contact});
      targets.update(dt);
      for (const a of arrows) {
        if (!a.mesh.visible) continue;
        const p = a.mesh.position;
        old.copy(p);
        p.addScaledVector(a.v,dt);
        p.y -= 4.905*dt*dt;
        a.v.y -= 9.81*dt;
        a.mesh.quaternion.setFromUnitVectors(axis,tmp.copy(a.v).normalize());
        if (targets.hit(old,p) || p.y<floor(p.x,p.z) || (a.age+=dt)>4) a.mesh.visible=false;
      }
    },
  };
};

