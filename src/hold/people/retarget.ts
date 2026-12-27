import clips from './toratau-motion.json' with {type:'json'};
import type {Action} from './pose.ts';
import {ease} from '../../people/walk.ts';

// Angles (milliradians) and offsets (mm) from Carnegie Mellon Graphics Lab
// captures. See assets-src/mocap/retarget.py. Leave hand contacts and planted
// feet to the terrain-aware rig, especially while carrying things or riding.
function read(track:number[][],fraction:number,out:Float32Array,weight=1){
  const t=Math.min(1,Math.max(fraction,0))*(track.length-1);
  const i=Math.min(Math.floor(t),track.length-2),a=track[i],b=track[i+1];
  for(let j=0;j<out.length;j++)out[j]+=weight*((a[j]+(b[j]-a[j])*(t-i))*.001-out[j]);
}
export function capture(action:Action,age:number,phase:number,speed:number,pose:Float32Array){
  if(action==='stand'&&speed>.04){
    read(clips.walk,phase%1,pose);
    if(speed>1.76)read(clips.run,phase%1,pose,ease((speed-1.76)/1.24));
    return .93*ease(speed/1.12);
  }
  if(action==='strike'&&age<.71){
    read(clips.strike,age/.71,pose);
    return .83*ease(age/.21)*ease((.71-age)/.30);
  }
  if(action==='kneel'&&age<1.32){
    read(clips.lift,age/1.32,pose);
    return .6*ease(age/.51)*ease((1.32-age)/.46);
  }
  return 0;
}
