import * as T from 'three/webgpu';
import { PHASE2_LAYER } from '../nanite-lib/index.ts';
import { makeSup } from './board.js';
import type { Factory } from './controller.ts';

export const sup: Factory = (s,phone) => {
  const {group:body,wake,update} = makeSup({T,phone});
  // The near river replaces the phase-one colour with refraction in phase two.
  wake.traverse(o => o.layers.set(PHASE2_LAYER));
  return { body, back:5.6, focus:1, extras:[wake], pose(dt) {
    body.position.set(s.x,s.y,s.z);
    body.rotation.set(0,s.yaw,s.roll,'YXZ');
    wake.position.copy(body.position);
    wake.rotation.y = s.yaw;
    update(dt,{ t:s.time, speed:s.speed, side:Math.floor(s.phase/3)%2 ? -1 : 1, phase:s.phase%1,
      power:s.power, turn:s.turn, lean:s.roll, sit:0, brake:Number(s.speed<0) });
  }};
};
