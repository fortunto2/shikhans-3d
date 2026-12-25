import * as T from 'three/webgpu';
import { bicycle, makeRider } from './rider.js';
import type { Factory } from './controller.ts';

export const bike: Factory = (s,phone) => {
  const body = new T.Group(), frame = bicycle(T,phone), rider = makeRider({T,phone});
  body.add(frame.group,rider.group);
  frame.group.position.z = rider.group.position.z = .56;
  return { body, back: 4.6, focus: 1, pose(dt) {
    body.position.set(s.x,s.y,s.z);
    body.rotation.set(s.pitch,s.yaw,s.roll,'YXZ');
    frame.spin(s.travel/.368,s.phase);
    rider.update(dt,{ crank:s.phase, effort:s.power, lean:s.roll, stand: Math.min(1,Math.max(0,s.pitch*3)),
      stop:Math.max(0,1-s.speed*2), t:s.time });
  }};
};
