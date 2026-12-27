import * as T from 'three/webgpu';
import { akbuzat } from '../ride/akbuzat/model.ts';

export interface Placement {
  x: number; y: number; z: number;
  yaw: number; phase: number; air: number; open: number;
}

export function akbuzats(scene: T.Scene, camera: T.Camera, height: (x: number,z: number) => number,
                         count: number, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const point = new T.Vector3();
  const slots = Array.from({length: count}, (_,i) => {
    const row = Math.floor(i/5), width = Math.min(5,count-5*row);
    const lateral = (i%5 - (width-1)/2)*3, distance = 7+5*row;
    const x = camera.position.x + lateral*c-distance*s, z = camera.position.z-lateral*s-distance*c;
    const y = height(x,z);
    const home = { x,y,z,yaw,air:0,open:0,phase:i*2.4 };
    const h = (dx: number,dz: number) => height(x+c*dx+s*dz,z-s*dx+c*dz)-y;
    return { home, h, near: undefined as ReturnType<typeof akbuzat> | undefined,
      far: undefined as ReturnType<typeof akbuzat> | undefined };
  });
  let film: Placement[] | undefined, t = 0;
  function frame(dt: number) {
    t += dt;
    slots.forEach((slot,i) => {
      if (slot.near) slot.near.group.visible = false;
      if (slot.far) slot.far.group.visible = false;
      const a = film ? film[i] : slot.home;
      if (!a) return;
      const { x,y,z,air,open,phase,yaw } = a;
      const dist = camera.position.distanceToSquared(point.set(x,y,z));
      const key = dist > 3600 ? 'far' : 'near';
      if (!slot[key]) {
        slot[key] = akbuzat(key === 'far',phase);
        scene.add(slot[key].group);
      }
      const rig = slot[key];
      rig.group.visible = true;
      rig.group.position.set(x,y,z);
      rig.group.rotation.y = yaw;
      rig.update(film ? phase : t+phase, { speed:film ? 10 : 0, air,open,bank:0,
        climb:0, phase:film ? phase : undefined, h:film ? undefined : slot.h });
    });
  }
  function setHerd(poses: Placement[]) {
    if (poses.length > count || poses.some(a => ![a.x,a.y,a.z,a.yaw,a.phase,a.air,a.open].every(Number.isFinite)
      || a.air<0 || a.air>1 || a.open<0 || a.open>1)) throw new RangeError('Invalid Akbuzat placement');
    film = poses;
    frame(0);
  }
  frame(0);
  return {frame,setHerd};
}
