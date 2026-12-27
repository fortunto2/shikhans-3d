import * as T from 'three/webgpu';
import { akbuzat } from './model.ts';
import { passenger } from './passenger.js';
import type { Factory } from '../controller.ts';
import { clamp, ease } from '../rules.ts';

const smooth = T.MathUtils.smoothstep;
export interface Ride { speed: number; air: number; spread: number; stoop: number; rise: number; drive: number; roll: number; turn: number; loose?: boolean; graze?: number }

/** Akbuzat with his rider: how hard he beats, how he holds his legs and wings, all from how he moves. */
export function mounted(phone: boolean, salt: number, floor: (x: number, z: number) => number, far = false) {
  const rig = akbuzat(far), rider = passenger(T,phone,salt), foot = new T.Vector3();
  rig.mesh.add(rider.group);
  let head = 0;
  let t = 0, work = 0, bout = 0;
  return { body: rig.group, update(dt: number, s: Ride) {
    t += dt;
    rig.group.updateMatrixWorld();
    // Slow in the air costs the most wing; a fast descent is a glide.
    // Level he beats a few times and glides; up he beats all the way, once the speed of a stoop is spent.
    bout += dt*.8;
    const beats = .45*s.drive*smooth(Math.sin(bout),-.35,.25), climb = s.rise > .5 ? clamp(.35+s.rise/9-.7*smooth(s.speed,20,34),0,1) : 0;
    const effort = s.spread*(1-s.stoop)*clamp(.75*(1-s.speed/12)+Math.max(beats,climb),0,1);
    work += (effort-work)*ease(3,dt);
    const run = Math.min(1,s.speed/12), planted = 1-smooth(s.air,0,.4);
    // Loose he carries nobody, and bends to the grass when he stands.
    rider.group.visible = !s.loose;
    head += ((s.graze ?? 0)-head)*ease(1.6,dt);
    const bounce = rig.update(t,{ graze:head*(1-s.air), speed:s.speed, air:s.air, open:smooth(s.spread,0,1)*(1-.66*s.stoop), work, climb:clamp(s.rise/12), bank:s.roll,
      h(x,z) {
        if (!planted) return 0;
        foot.set(x,0,z).applyMatrix4(rig.group.matrixWorld);
        return clamp(floor(foot.x,foot.z)-foot.y,-.5,.5)*planted;
      } });
    rider.group.position.y = bounce;
    if (!s.loose) rider.update(t,{ lean:Math.min(1.05,run*(.45+.55*s.air)+.2*s.stoop), bank:s.roll*s.air, turn:s.turn });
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
    view.back = 6.4+2.4*open+.05*Math.max(0,s.speed-17);
    view.side = 1.05*(1-open);
  } };
  return view;
};
