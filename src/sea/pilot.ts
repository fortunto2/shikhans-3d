import {heightAt} from '../valley.ts';
import type { FlyControls } from '../controls.ts';
import { reef, tide, yearNow } from '../years/index.ts';
import { floorAt,level } from './bed.ts';

export const board={on:false};
export const flooding=()=>yearNow===reef || tide>0;

// Reuse the page's touch stick, zoom, keyboard and acceleration. The modern
// collision and vehicle callbacks also update villages, so suspend both.
export function pilot(c:FlyControls,dt:number){
  c.settle();
  if(c.rides?.state){
    board.on=c.rides.state.mode==='sup' && flooding();
    c.rides.leave(false);
    c.leap();
  }
  const {speed,maxSpeed,maxRamp,fastMul,groundAt,solid,rides,walkEnabled}=c;
  const p=c.camera.position;
  const water=flooding();
  if(!water)board.on=false;
  try{
    // Walk on the firm survey below the loose drifts. Do not send
    // each handspan of dry powder straight to the visitor's eye.
    c.rides=undefined;c.solid=null;c.groundAt=water?floorAt:heightAt;
    if(water){
      c.walkEnabled=c.walking=false;
      c.lift=c.vy=0;
      c.speed=board.on?3.8:2.35;c.fastMul=2.8;c.maxSpeed=8;c.maxRamp=1.1;
      c.velocity.clampLength(0,8);
    }
    c.update(dt);
  }finally{
    Object.assign(c,{speed,maxSpeed,maxRamp,fastMul,groundAt,solid,rides,walkEnabled});
  }
  p.x=Math.max(-30000,Math.min(30000,p.x));
  p.z=Math.max(-30000,Math.min(30000,p.z));
  const bed=floorAt(p.x,p.z);
  if(board.on){
    p.y=Math.max(level(),bed)+c.eye;c.velocity.y=0;
  }else if(p.y<bed+.95){
    p.y=bed+.95;c.velocity.y=Math.max(0,c.velocity.y);
  }
  p.y=Math.min(p.y,12000);
  c.camera.updateMatrixWorld();
}
