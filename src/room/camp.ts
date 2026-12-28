import { ancient } from '../years/index.ts';
import type { FlyControls } from '../controls.ts';
import { say } from '../counter/say.ts';
import { sites } from './sites.ts';
import { wet } from '../ride/controller.ts';
import { heightAt } from '../valley.ts';
import { localHour } from '../sky/hours.ts';
import type { Peer } from './wire.ts';
import { today } from './wire.ts';

export const radius=2.4;
type Seat=typeof sites[number];
export function camp(c:FlyControls,people:Map<number,Peer>){
  let seat:Seat|undefined,wave=0,sunset=0;
  // The grass here reaches chest height in summer. Look over it from a
  // raised seat while the shared pose stays anchored to the ground.
  const seatEye=1.31;
  const clock=document.querySelector<HTMLInputElement>('#l_hour input')!;
  const occupied=(x:number,z:number)=>Array.from(people.values()).some(({row:r})=>
    r[9]===today && Math.hypot(r[1]-x,r[2]-z)<1.25);
  function stand(){
    if(seat && !c.rides?.state) c.camera.position.y+=c.eye-seatEye;
    seat=undefined;
    sunset=0;
  }
  function arrive(x:number,z:number,yaw:number,pitch:number){
    stand();
    c.rides?.leave(true);
    c.leap();
    c.camera.position.set(x,heightAt(x,z)+c.eye,z);
    c.velocity.set(0,0,0);
    c.vy=c.lift=c.held=0;
    c.walking=true;
    c.yaw=yaw;
    c.pitch=pitch;
    wave=0;
  }
  function sit(site?:Seat){
    if(ancient()) return; // (no fires there yet)
    if(!site && seat) return stand();
    const pos=c.camera.position;
    const dist=(s:Seat)=>Math.hypot(s.x-pos.x,s.z-pos.z);
    const fire=site ?? [...sites].sort((a,b)=>dist(a)-dist(b))[0];
    for(let i=0;i<12;i++){
      const yaw=fire.yaw+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/6;
      const x=fire.x+radius*Math.sin(yaw),z=fire.z+radius*Math.cos(yaw);
      if(occupied(x,z)||wet(x,z)) continue;
      arrive(x,z,yaw,Math.atan2(heightAt(fire.x,fire.z)-heightAt(x,z)-seatEye+.54,radius));
      seat={x,z,yaw};
      say('fire_sat');
      sunset=localHour.value;
      break;
    }
  }
  function meet(p:Peer){
    if(ancient()) return;
    const [kind,u,v,h,a]=p.row;
    for(const off of [0,.32,-.32,.68,-.68,1,-1,1.4,-1.4,2,-2,Math.PI]){
      const x=u-5*Math.sin(a+off), z=v-5*Math.cos(a+off);
      if(occupied(x,z) || (off!==Math.PI && wet(x,z))) continue;
      const target=heightAt(u,v)+(kind===1 && p.row[5]===1.2?.64:kind===1?1.38:h+1);
      arrive(x,z,a+off+Math.PI,Math.atan2(target-heightAt(x,z)-c.eye,5));
      return;
    }
  }
  clock.addEventListener('pointerdown',()=>sunset=0);
  document.getElementById('clock')?.addEventListener('click',()=>sunset=0);
  return {sit,stand,meet,get seat(){return seat;},
    wave(){
      if(c.rides?.state || !c.walking) return false;
      stand(); wave=2.6; return true;
    },
    step(dt:number){
      wave=Math.max(0,wave-dt);
      const p=c.camera.position;
      if(seat && (!c.walking || c.rides?.state || c.jumped || Math.hypot(p.x-seat.x,p.z-seat.z)>.025)){
        seat=undefined; sunset=0;
      }
      if(!seat) return wave>0?1:0;
      p.y=heightAt(p.x,p.z)+seatEye;
      if(sunset && sunset<21.55){
        sunset=Math.min(21.55,sunset+dt*.075);
        if(sunset-Number(clock.value)>=.05){
          clock.value=String(sunset);
          clock.dispatchEvent(new Event('input'));
        }
      }
      return 1.2;
    }
  };
}

