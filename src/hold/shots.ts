import {position} from './fort.ts';
import {at,places} from './story.ts';
import type {World} from './world.ts';
import type {Person} from './people/pose.ts';

export const pursuit=['arslan','scout','buran'];

// Cut back along the line of travel before the camera settles on the pair.
export function chase(w:World,time:number){
  const lead=w.cast.arslan;
  const eye=position(w.h,lead,2.07),look=position(w.h,lead,1.94);
  const distance=Math.max(1,1.38/w.camera.aspect);
  eye.x-=6.1*distance;eye.z+=2.7+.76*time;
  look.x+=.95;
  w.aim(eye,look,47);
}

// Stay on each speaker’s side of the planks. The two eyelines look in
// opposite directions, with the hinge on the same edge throughout.
export function atGate(w:World,speaker:Person){
  const sign=speaker===w.cast.arslan?1:-1;
  const look=position(w.h,speaker,1.57*speaker.k);
  const eye=position(w.h,at('gate',sign*.55,-.74),1.64);
  w.aim(eye,look,w.camera.aspect<1?54:42);
}

export function fallingGate(w:World,time:number){
  const leaf=w.fort.leaf;
  const amount=Math.min(1,Math.pow(time/1.42,2));
  leaf.rotation.set(0,0,amount*Math.PI/2);
  leaf.position.y=w.h(places.gate.x,places.gate.z)+amount*.16;
  if(time>=2.28)return;
  const look=position(w.h,places.gate,1.18-.65*amount);
  const eye=position(w.h,at('gate',-6.7,2.52),2.12);
  w.aim(eye,look,57);
}
