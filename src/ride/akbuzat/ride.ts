import * as T from 'three/webgpu';
import { akbuzat } from './model.ts';
import { passenger } from './passenger.js';
import type { Factory } from '../controller.ts';
import { clamp, ease } from '../rules.ts';

const smooth = T.MathUtils.smoothstep;
export interface Ride { speed: number; air: number; spread: number; rise: number; drive: number; roll: number; turn: number }

/** Akbuzat with his rider: how hard he beats, how he holds his legs and wings, all from how he moves. */
export function mounted(phone: boolean, salt: number, floor: (x: number, z: number) => number, far = false) {
  const rig = akbuzat(far), rider = passenger(T,phone,salt), foot = new T.Vector3();
  rig.mesh.add(rider.group);
  let t = 0, work = 0;
  return { body: rig.group, update(dt: number, s: Ride) {
    t += dt;
    rig.group.updateMatrixWorld();
    // Slow in the air costs the most wing; a fast descent is a glide.
    const effort = s.spread*clamp(.75*(1-s.speed/12)+.3*s.drive+s.rise/8,0,1);
    work += (effort-work)*ease(3,dt);
    const run = Math.min(1,s.speed/12), planted = 1-smooth(s.air,0,.4);
    const bounce = rig.update(t,{ speed:s.speed, air:s.air, open:smooth(s.spread,0,1), work, climb:clamp(s.rise/12), bank:s.roll,
      h(x,z) {
        if (!planted) return 0;
        foot.set(x,0,z).applyMatrix4(rig.group.matrixWorld);
        return clamp(floor(foot.x,foot.z)-foot.y,-.5,.5)*planted;
      } });
    rider.group.position.y = bounce;
    rider.update(t,{ lean:run*(.45+.55*s.air), bank:s.roll*s.air, turn:s.turn });
  } };
}

export const winged: Factory = (s,phone,salt=0) => {
  const rig = mounted(phone,salt,s.land.floor), body = rig.body;
  const view = { body, back:6.4, focus:2.1, side:1.05, pose(dt: number) {
    body.position.set(s.x,s.y,s.z);
    body.rotation.set(s.pitch,s.yaw,0,'YXZ');
    rig.update(dt,{ ...s, drive:s.power });
    // Room for the wings: he steps back as they open, and comes to the middle.
    const open = smooth(s.spread,0,1);
    view.back = 6.4+2.4*open;
    view.side = 1.05*(1-open);
  } };
  return view;
};
