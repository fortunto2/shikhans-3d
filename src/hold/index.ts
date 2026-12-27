import {onRescue} from '../rescue.ts';
import type * as T from 'three/webgpu';
import type { Ground } from '../people/walk.ts';
import init,{Hold} from './generated/toratau.js';
import {sound} from './sound.ts';
import type {Music} from '../music.ts';
import type {FlyControls} from '../controls.ts';
import { Play } from './play.ts';
import { UI } from './ui.ts';
import {world} from './world.ts';
import './style.css';

export async function startHold(scene:T.Scene,camera:T.PerspectiveCamera,h:Ground,params:URLSearchParams,music:Music,theme:{on:boolean},
    controls:FlyControls, demo:{ready:boolean}, taa:{reset:boolean}, renderWorld:(dt:number)=>void){
  music.valley?.story('free',250);
  await init();
  const w=await world(scene,camera,h);
  let lang=params.get('lang');
  if(!lang)try{lang=localStorage.getItem('toratau.lang')}catch{/* private mode */}
  const ui=new UI(lang==='en'?'en':'ru');
  const sounds=sound(music,()=>game,camera.position);
  const game:Play=new Play(w,ui,new Hold(),sounds.cue,Number(params.get('night')??1)>>>0);
  onRescue(()=>game.persist());
  game.audio={music,theme,unlock:sounds.unlock};
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&!ui.panel&&game.mode!=='title'){game.persist();game.pause()}
  });
  window.addEventListener('pagehide',()=>game.persist());
  if(params.has('inspect')&&['localhost','127.0.0.1'].includes(location.hostname))Object.assign(window,{holdGame:game});
  game.frame(0);
  const lastEye=camera.position.clone(),lastRotation=camera.quaternion.clone();
  const facing=camera.rotation.clone();
  let lastFov=camera.fov;
  return (dt:number)=>{
    game.frame(demo.ready?dt:0);
    // Never reproject the gate over a new sky after a camera cut.
    if(lastEye.distanceToSquared(camera.position)>2.25 || Math.abs(lastRotation.dot(camera.quaternion))<.95 ||
        Math.abs(camera.fov-lastFov)>9) taa.reset=true;
    lastEye.copy(camera.position);lastRotation.copy(camera.quaternion);lastFov=camera.fov;
    facing.setFromQuaternion(camera.quaternion,'YXZ');
    controls.yaw=facing.y;controls.pitch=facing.x;
    sounds.frame();
    renderWorld(dt);
    if(game.reveal>0&&game.reveal<.47&&!game.photo) game.capture();
  };
}
