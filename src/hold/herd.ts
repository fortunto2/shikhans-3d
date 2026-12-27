import * as T from 'three/webgpu';
import {horse} from './people/horse.ts';
import {Person} from './people/pose.ts';
import type {Ground} from '../people/walk.ts';
import {at, type Point} from './story.ts';
import {position} from './fort.ts';

// Reuse the articulated horse skeleton. These handlers have no rider mesh.
// A fixed line at the foot turns into a moving herd when the small lamp is visible.
export function herd(stage:T.Group,h:Ground){
  const root=new T.Group();stage.add(root);root.visible=false;
  const horses=Array.from({length:5},(_,i)=>{
    const group=new T.Group();root.add(group);
    const p=new Person('man',0,0,0,h);
    const move=horse(group,p,i+2,i===0);
    return {p,group,move,offset:i*.152};
  });
  function update(id:string,t:number,local:number){
    const moving=['rescue','turn','in','out'].includes(id);
    const quiet=['bridle','meadow','needle'].includes(id);
    root.visible=quiet||moving&&local<4.25;
    if(!root.visible)return;
    for(const [i,{p,group,move,offset}] of horses.entries()){
      group.visible=moving||i<2;
      if(!group.visible)continue;
      p.action=moving||id==='needle'&&i===0?'ride':'stand';
      if(moving){
        const turn=id==='turn'?Math.min(1,Math.max(0,(local-1-i*.21)/2)):0;
        const stride=5.5*local;
        const point=at('foot',18-stride+turn*Math.max(0,stride-13)+i*3.4,
          (i%2?3.45:0)+.56*Math.sin(i+local)+turn*Math.max(0,stride-8));
        if(id==='rescue'||id==='in'||id==='out'){
          const up=id==='rescue'?21-local*1.92:10.2-local*5.45;
          const onPath=at('gate',up+i*2.67,(i%2?-.94:1.15)+.2*Math.sin(i+t));
          point.x=onPath.x;point.z=onPath.z;
        }
        p.x=point.x;p.z=point.z;p.yaw=-1.57+turn*1.59;
      }else{
        const spot=at('foot',1.87-3.41*i,3.14+i*1.43);
        p.x=spot.x;p.z=spot.z;p.yaw=Math.PI+.15*Math.cos(.8*t+i);
      }
      if(id==='needle'&&i===0){
        p.x+=local*1.1;p.yaw=Math.PI/2;
      }
      move(t+offset);
    }
  }
  function view(t:number){
    const p:Point=horses[2].p;
    const eye=position(h,p,2.19),look=position(h,p,1.31);
    eye.x-=8.41;eye.z-=9.85;look.x+=1.23;look.z+=.54*Math.sin(t*.35);
    eye.y=Math.max(eye.y,h(eye.x,eye.z)+1.63);
    return {eye,look};
  }
  return {root,update,view};
}
