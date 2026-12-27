import { type Animal, sin,cos,atan2,min,max,PI,clamp } from './habitat.ts';
import { heightAt } from '../valley.ts';
import { type Moment, slope } from './motion.ts';
import type { Batch } from './render.ts';
import type { Music } from '../music.ts';

export function whistle(music:Music) {
  if (music.valley) {
    const valley = music.valley;
    let next = 0;
    return (d: number, bearing = 0) => {
      const now = performance.now();
      if (now >= next && valley.event('squirrel', bearing, d)) next = now + 6000;
    };
  }
  let audio:AudioContext|undefined,next=0;
  function unlock(){
    if(!music.on||typeof AudioContext==='undefined')return;
    audio??=new AudioContext();
    void audio.resume();
  }
  document.addEventListener('pointerdown',unlock);
  document.addEventListener('keydown',unlock);
  return (d:number)=>{
    if(!audio||!music.on||document.hidden||audio.currentTime<next||audio.state!=='running')return;
    const t=audio.currentTime,o=audio.createOscillator(),g=audio.createGain();
    next=t+6;
    o.frequency.setValueAtTime(3250,t);
    o.frequency.exponentialRampToValueAtTime(3850,t+.056);
    o.frequency.exponentialRampToValueAtTime(3010,t+.24);
    g.gain.setValueAtTime(0,t);
    g.gain.linearRampToValueAtTime(.026/(1+.09*d),t+.025);
    g.gain.exponentialRampToValueAtTime(.0001,t+.24);
    o.connect(g).connect(audio.destination);
    o.start(t);o.stop(t+.25);
  };
}

export function colony(a:Animal,models:Map<string,Batch>,c:Moment,d:number,call:(d:number,bearing?:number)=>void){
  const m=models.get('squirrel')!,{hx:x,hz:z}=a, y=heightAt(x,z), t=c.time+a.phase;
  const face=atan2(x-c.x,z-c.z);
  const pitch=slope(x,z,face,.18),roll=-slope(x,z,face+PI/2,.16);
  models.get('hole')?.put(x,y,z,0,slope(x,z,0,.18),-slope(x,z,PI/2,.16));
  if(!c.preview && (c.hour<5||c.hour>21))return;
  const beam=c.preview==='joke2'||(c.mode==='ufo' && d<6 && c.y-y<16);
  if(beam&&!a.alert){a.alert=true;a.flight=8;}
  if(!beam)a.alert=false;
  if(a.flight>0){
    a.flight=max(0,a.flight-c.dt);
    const u=8-a.flight, fall=clamp((u-4)/4),lift=clamp(u/3);
    const h=(c.preview?.73:min(3.5,max(.65,c.y-y-.7)))*lift*(2-lift)*(1-fall);
    const angle=face+u*1.25;
    m.put(x,y+.05+h,z,angle,0,.1*sin(u),1,9,9,0,1+.65*lift*(1-fall));
    if(u>=3.5)models.get('chute')?.put(x,y+.26+h,z,angle,0,0,clamp((u-3.5)*3));
    return;
  }
  if(c.preview==='joke1'||(!c.preview&&c.mode==='walk'&&d<14&&c.still>=12)){
    const rise=c.preview?1:clamp((c.still-12)*3);
    for(let i=-2;i<=2;i++){
      const X=x+.24*i*cos(face),Z=z-.24*i*sin(face);
      m.put(X,heightAt(X,Z)+.053*(1-absHalf(i))-.29*(1-rise),Z,face,
        slope(X,Z,face,.1),0,1,i===1?7:1,i===1?8:2,.5+.5*sin(t*(i===1?8:1.8)+i));
    }
    a.hide=6;a.stare=1; a.travel=0;
    return;
  }
  if(c.preview){m.put(x,y+.05,z,a.yaw,pitch,roll,1,1,2,.5+.5*sin(t*2));return;}
  if(!a.alert && !a.stare && Math.hypot(d,c.y-y)<15*c.scale && a.hide<=0){
    call(d,atan2(x-c.x,c.z-z)*180/PI);a.stare=1;a.hide=5+a.phase%10;a.wait=.18;
    if(!a.travel)a.travel=1.05;
  }
  if(d>16*c.scale)a.stare=0;
  const fleeing=a.hide>0;
  if(fleeing){
    a.hide=max(0,a.hide-c.dt);a.wait=max(0,a.wait-c.dt);
    if(!a.wait)a.travel=max(0,a.travel-3.2*c.dt);
    if(a.travel<=0){
      if(a.hide>.4)return;
      m.put(x,y+.05-.5*a.hide,z,face,0,0,1,1,2,.5);
      return;
    }
  }else if(d>16*c.scale)a.travel=min(1.35,a.travel+.55*c.dt);
  else {m.put(x,y-.12,z,face,0,0,1,1,2,.5+.5*sin(t));return;}
  const X=x-a.travel*sin(a.yaw), Z=z-a.travel*cos(a.yaw);
  const yaw=a.yaw+(fleeing?PI:0), u=(a.travel/.28%1)*4, i=Math.floor(u);
  const run=!a.wait && (fleeing||a.travel<1.35),up=clamp(.45+1.8*sin(t*.81));
  m.put(X,heightAt(X,Z),Z,yaw,slope(X,Z,yaw,.11),0,a.size,run?3+i:0,run?3+(i+1)%4:1,run?u-i:up);
}
function absHalf(i:number){return Math.min(1,Math.abs(i)*.85);}

