import * as T from 'three/webgpu';
import { wing } from './wing.js';
import type { Factory } from './controller.ts';

export const glider: Factory = (s,phone,salt=0) => {
  const body = wing(T,phone,salt);
  return { body, back: 10.5, focus: 1.1, pose() {
    body.position.set(s.x,s.y,s.z);
    body.rotation.set(s.pitch,s.yaw,s.roll,'YXZ');
  }};
};
