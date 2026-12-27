import type {Stock} from './camp.ts';
import {relics} from './relics.ts';
import {herd} from './herd.ts';
import {contact} from './contact.ts';
import * as T from 'three/webgpu';
import { createPeople } from './people/index.ts';
import { type Person, type Look } from './people/pose.ts';
import { horse } from './people/horse.ts';
import { setHour } from '../sky/hours.ts';
import { type Ground } from '../people/walk.ts';
import { arms } from './arms.ts';
import { fort, position, wood } from './fort.ts';
import { at, places, toward, distance, type Point } from './story.ts';

const looks:Record<string,Look>={
  agidel:'woman',ashak:'man',arslan:'smith',herder:'elder',elder:'elder',
  timer:'smith',ilyas:'man',yuldash:'man',koyash:'widow',ay:'woman',buran:'elder',
  aysylu:'woman',sumaya:'widow',salim:'man',tan:'widow',rival:'smith',scout:'man',child:'boy',little:'girl'
};
const {sin,cos,max,min,PI}=Math;
export async function world(scene:T.Scene,camera:T.PerspectiveCamera,h:Ground) {
  const stage=new T.Group();stage.name='Toratau · Hold';scene.add(stage);
  const fortification=fort(stage,h),props=relics(stage,h);
  let id='';
  let herdTime=0;
  const band=herd(stage,h);
  function storyScene(beat:string){
    id=beat;props.mark();herdTime=0;band.root.visible=false;
    fortification.leaf.rotation.set(0,0,0);
    fortification.crack.visible=fortification.ram.visible=fortification.spill.visible=fortification.light.visible=fortification.sacks.visible=false;
    fortification.sideDoor.visible=beat!=='down';
    fortification.leaf.position.y=h(places.gate.x,places.gate.z);
  }
  const people=await createPeople(stage,h,true);
  const cast:Record<string,Person>={};
  const dyes=[0xf6e6d2,0xffe1bc,0x8fa9be,0xceb493,0xaea9b2,0xffb26a,0x9fbfaa,0xdddad0,0xd1a486,0xf9bb85];
  Object.entries(looks).forEach(([name,look],i)=>{
    const p=cast[name]=people.add(look,0,0,0,i<3?1:.96+.07*((i*17)%8)/7,1+.04*cos(i*7),dyes[i%dyes.length]);
    p.time=i*2.216;p.hidden=true;
  });
  const shadows=contact(stage,h,Object.values(cast));
  const mounted=['agidel','ashak','arslan','scout','buran'].map((k,i)=>{
    const g=new T.Group();stage.add(g);
    const p=cast[k],update=horse(g,p,k==='agidel'?2:i===1?1:i+2);
    return (t:number)=>{g.visible=!p.hidden&&p.mount>.01;if(g.visible)update(t+i*.138)};
  });
  const kits=['agidel','ashak','rival','scout'].map(k=>arms(stage,cast[k]));
  function equip(stock?: Stock,lit=false){kits[0].outfit(stock,lit)}
  const water=new T.Group(),bucket=new T.Mesh(new T.CylinderGeometry(.182,.146,.32,16),wood(0x99492a));
  water.add(bucket);stage.add(water);
  const slosh=new T.Mesh(new T.CylinderGeometry(.164,.165,.02,16),wood(0x5bafb8));
  slosh.position.y=.146;water.add(slosh);
  const lamp=new T.PointLight(0xffb66a,0,8,1.6);stage.add(lamp);
  const sun=new T.HemisphereLight(0xffebd7,0xd9a479,.45);stage.add(sun);
  let hour=19.6;
  function sky(t:number) {
    hour=t;setHour(t);
    const night=t>21||t<5.5;
    lamp.intensity=night?8:0;
    sun.intensity=night?.26:.46;
  }
  function show(name:string,p:Point,face:number|Point=0){
    const a=cast[name];
    a.hidden=false;a.place(p.x,p.z,typeof face==='number'?face:toward(p,face));
    return a;
  }
  function clear(){storyScene('');for(const p of Object.values(cast))p.hidden=true}
  function tick(t:number,dt:number,hero:Person,transfer=0) {
    for(const ride of mounted)ride(t);
    herdTime+=dt;
    band.update(id,t,herdTime);
    people.update(dt,camera);
    shadows(camera.position);
    for(const kit of kits)kit.update();
    props.tick(hero,t,id,cast.agidel,cast.ashak,transfer);
    water.visible=hero.action==='carry'&&hero===cast.agidel&&['firstSpark','water'].includes(id);
    if(water.visible)water.position.set(0,1.11,.37).applyMatrix4(hero.matrices[1]);
    lamp.position.copy(position(h,hero,2.6));lamp.position.z+=.6;
    if(id==='gate'||id==='attack'||id==='ledge'){
      lamp.position.copy(position(h,places.gate,2.54));
      lamp.position.x+=.24;lamp.position.z+=1.15;lamp.intensity=13;
    }else if(band.root.visible&&herdTime<4.25&&['behind','turn','in','out'].includes(id)){
      lamp.position.copy(band.view(t).look);lamp.position.y+=2.22;
      lamp.position.z-=2.52;lamp.intensity=21;
    }else lamp.intensity=hour>21||hour<5.5?8:0;
  }
  function aim(eye:T.Vector3,look:T.Vector3,fov:number,dt=0) {
    eye.y=max(eye.y,h(eye.x,eye.z)+.54);
    camera.position.lerp(eye,dt?1-Math.exp(-12*dt):1);
    camera.lookAt(look);
    if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix()}
    camera.updateMatrixWorld();
  }
  function title(t:number){
    const a=cast.agidel;
    const portrait=camera.aspect<.84;
    const ratio=portrait?1.11:min(1,.44+camera.aspect/2.4);
    const eye=position(h,a,1.53);
    const v=new T.Vector3(-.105,.065,.994).normalize();
    const side=new T.Vector3(v.z,0,-v.x);
    eye.addScaledVector(v,1.32/ratio+.032*sin(t*.24)).addScaledVector(side,.030*sin(t*.19));
    const target=position(h,a,portrait?1.301:1.452);
    target.addScaledVector(side,portrait?-.023:-.407*min(1,camera.aspect));
    aim(eye,target,39);
  }
  function opening(){
    clear();sky(17.32);
    const a=show('agidel',at('gate',6.5,2),-.61);
    show('ashak',at('gate',-5.58,-.74),-1.32).act('staff');
    show('arslan',at('gate',-2.1,2.2),places.gate);
    fortification.leaf.rotation.y=-1.55;
    title(0);return a;
  }
  function follow(p:Person,yaw:number,pitch:number,zoom:number,dt:number,target?:Point){
    const rider=p.mount>.1;
    const focus=position(h,p,(rider?1.99:1.16)*p.k);
    if(target){
      focus.lerp(position(h,target,1.21),min(.45,2.4/max(.1,distance(p,target))));
    }
    if(target)yaw-=.99;
    const out=focus.clone();
    const back=new T.Vector3(-sin(yaw),0,-cos(yaw)),side=new T.Vector3(cos(yaw),0,-sin(yaw));
    const walking=!rider&&!target;
    const len=(rider?5.7:target?3.35+min(2.9,distance(p,target)*.52):3.6)*zoom*max(1,min(walking?1.19:1.31,1/camera.aspect));
    focus.addScaledVector(side,target?-.11:-.56);
    for(let i=1;i<=15;i++){
      const step=focus.clone().addScaledVector(back,len*i/15*cos(pitch));
      if(!rider&&i>1&&!fortification.free(step))break;
      step.y+=len*i/15*sin(pitch);
      if(i>2&&step.y<h(step.x,step.z)+.45)break;
      out.copy(step);
    }
    aim(out,focus,target?54:walking?62:70,dt);
  }
  return {stage,band,equip,props,storyScene,cast,show,clear,sky,tick,opening,title,follow,aim,fort:fortification,h,camera,
    get hour(){return hour}};
}
export type World=Awaited<ReturnType<typeof world>>;
