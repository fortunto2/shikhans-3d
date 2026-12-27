import type { Batch } from './render.ts';
import { bank } from '../river/course.ts';
import { heightAt } from '../valley.ts';
import { type Animal, sin,cos,atan2,hypot,min,max,abs,PI,clamp,dry } from './habitat.ts';

export interface Moment {
  floor:(x:number,z:number)=>number;
  contact:(a:Animal,h:number)=>void;
  x:number; y:number; z:number; mode:string; time:number; dt:number; hour:number;
  still:number; preview:string|null; scale:number;
}

export function slope(x:number,z:number,yaw:number,r:number) {
  const u=sin(yaw)*r,v=cos(yaw)*r;
  return Math.atan((heightAt(x-u,z-v)-heightAt(x+u,z+v))/(2*r));
}

function advance(a:Animal,target:number,step:number,swimmer=false) {
  const old=heightAt(a.x,a.z);
  for(const da of [0,.72,-.72,1.55,-1.55]){
    const yaw=target+da,x=a.x-step*sin(yaw),z=a.z-step*cos(yaw);
    if(swimmer){
      const b=bank(x,z);
      if(b && b.d<1)continue;
    }else if(!dry(x,z,12) || abs(heightAt(x,z)-old)>step*.48+.002)continue;
    a.travel+=step;
    a.yaw=yaw;a.x=x;a.z=z;
    return true;
  }
  return false;
}

const safe:Record<string,number>={horse:17,hare:18,fox:32,deer:47,wolf:60};
const speed:Record<string,number>={horse:4.1,hare:6,fox:4.2,deer:6.8,wolf:6};
const stride:Record<string,number>={horse:1.8,hare:.35,fox:.58,deer:1.08,wolf:1.16};

export function mammal(a:Animal,m:Batch,c:Moment,d:number) {
  const k=a.kind,horse=k==='horse',fox=k==='fox',wolf=k==='wolf';
  const dawn=c.hour>4.9 && c.hour<9.2, dusk=c.hour>17.6 && c.hour<22;
  if(!c.preview && ((fox&&!dawn&&!dusk)||(k==='deer'&&!dawn)||(wolf&&(!dusk||c.hour<20.6||d<60))))return;
  const t=c.time+a.phase, away=atan2(c.x-a.x,c.z-a.z), rider=fox&&(c.mode==='horse'||c.preview==='joke3');
  const range=hypot(d,c.y-heightAt(a.x,a.z));
  let run=false,walk=false,hop=0,tilt=0,sit=0;
  if(a.herd.on)run=a.herd.pace>0;
  else if(rider && (d<(a.stare>4?85:55)||c.preview)){
    a.stare+=c.dt;
    a.yaw=away+PI;
    sit=clamp(a.stare*2)*clamp((4-a.stare)*2);
    if(a.stare>4 && d>31)walk=advance(a,a.yaw,min(d-30,c.dt*2.4));
    if(a.stare>4 && d<28 && !c.preview)walk=advance(a,away,c.dt*1.7);
  }else{
    a.stare=0;
    if(!c.preview && range<(wolf?85:safe[k])*c.scale && !a.flight){
      a.flight=2.7; a.wait=k==='hare'?.55:horse?.28:.1;
    }
    a.wait=max(0,a.wait-c.dt);
    if(a.flight>0 && !a.wait) {
      a.flight=max(0,a.flight-c.dt);
      const zig=k==='hare'?Math.sign(sin(7*a.flight))*.66:0;
      run=advance(a,away+zig,c.dt*speed[k],a.drink);
      if(a.drink && (bank(a.x,a.z)?.d??30)>6)a.drink=false;
    }else if(!a.wait && !c.preview && hypot(a.hx-a.x,a.hz-a.z)>2 && d>safe[k]*c.scale+8){
      walk=advance(a,atan2(a.x-a.hx,a.z-a.hz),c.dt*.86);
    }else if(fox && !a.wait && !a.flight){
      const f=(t%12)/.86;
      if(f<1){
        hop=3.3*f*(1-f);tilt=.85*sin(2*PI*f);
        if(!c.preview)advance(a,a.yaw,c.dt*1.1);
      }
    }
  }
  let p=0,q=1,w=.5+.5*sin(1.6*t);
  if(sit>0){q=9;w=sit;}
  else if(run||walk){
    const first=horse?3:run||k==='hare'?5:2, count=horse?8:first===5?4:3;
    const u=(a.travel/(stride[k]*a.size)%1)*count;
    p=first+Math.floor(u); q=first+(Math.floor(u)+1)%count; w=u%1;
  }else if(horse){
    const head=clamp(2.5*sin(t*.51)-1.35);
    if(head>0 || a.wait){p=1;q=2;w=a.wait?1:head;}
  }else if(hop){p=0;q=6;w=clamp(hop*4);}
  else if(k==='deer'&&!a.wait){p=0;q=9;w=clamp(1.2*sin(t*.88)+.1);}
  const r=horse?.63:k==='hare'?.14:.23;
  const pitch=slope(a.x,a.z,a.yaw,r)+tilt;
  const roll=-slope(a.x,a.z,a.yaw+PI/2,r*.55);
  if(d<24)c.contact(a,hop);
  m.put(a.x,(d<16?c.floor(a.x,a.z):heightAt(a.x,a.z))+hop,a.z,a.yaw,pitch,roll,a.size,p,q,w,1,a.coat,.007*sin(t*3));
}

export function soar(a:Animal,m:Batch,c:Moment) {
  const kite=a.kind==='kite', radius=kite?46:108+a.phase*12, speed=kite?8:12;
  const t=c.time+a.phase, angle=a.phase+c.time*speed/radius;
  if(!c.preview) {
    a.x=a.hx+radius*cos(angle);a.z=a.hz+radius*sin(angle);a.yaw=PI-angle;
  }
  const y=c.preview?c.y:max(heightAt(a.hx,a.hz)+(kite?30:76)+7*sin(t*.21),heightAt(a.x,a.z)+23);
  const flap=(t%14), f=(flap*2%1)*4;
  const roll=-Math.atan(speed*speed/(9.81*radius))+.07*sin(t);
  if(flap<1.5)m.put(a.x,y,a.z,a.yaw,.04,roll,1,2+Math.floor(f),2+(Math.floor(f)+1)%4,f%1);
  else m.put(a.x,y,a.z,a.yaw,.035*sin(t*.7),roll,1,0,1,.5+.48*sin(t*.56));
}

