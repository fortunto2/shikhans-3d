import { heightAt } from '../valley.ts';
import { bank,course } from '../river/course.ts';
import { HILL_KEY } from '../hill.ts';
import type { Batch } from './render.ts';
import { type Animal, actor, sin,cos,atan2,hypot,min,max,PI,clamp } from './habitat.ts';
import type { Moment } from './motion.ts';

export function special(){
  const list:Animal[]=[];
  if(HILL_KEY==='toratau'){
    list.push(actor('fossil',-60,41.25,PI,0)); // (the bear at the honey tree, actor('bear',1559,1745,2.1,0), waits for a body and a tree that pass for real: judged as clay, 2026-12-26)
    const p=course[221];
    if(p)list.push(actor('raft',p.x,p.z,0,0));
  }
  return list;
}

export function secret(a:Animal, models:Map<string,Batch>, c:Moment, d:number){
  const t=c.time,k=a.kind;
  if(k==='raft'){
    const b=bank(a.x,a.z);
    if(!c.preview) {
      const p=course[221+a.phase],q=course[222+a.phase];
      a.travel+=c.dt*.93;
      const f=clamp(a.travel/hypot(q.x-p.x,q.z-p.z));
      a.x=p.x+f*(q.x-p.x);a.z=p.z+f*(q.z-p.z);a.yaw=atan2(p.x-q.x,p.z-q.z);
      if(f===1){a.travel=0;a.phase=(a.phase+1)%36;}
    }
    if(d>150&&!c.preview)return;
    const y=(b?.level??heightAt(a.x,a.z))+.032+.009*sin(2*t);
    models.get('board')?.put(a.x,y,a.z,a.yaw,.024*sin(t),.055*sin(t*1.7));
    models.get('hare')?.put(a.x,y+.035,a.z,a.yaw,.024*sin(t),.055*sin(t*1.7),1,0,9,.55+.43*sin(t*5));
    return;
  }
  if(d>80 && !c.preview)return;
  const y=c.floor(a.x,a.z);
  if(k==='fossil'){
    const seen=c.preview||((c.hour<5||c.hour>21.6)&&hypot(d,c.y-y)<3);
    a.stare=max(0,min(5,a.stare+(seen?1:-1)*c.dt));
    const u=c.preview?1:clamp(a.stare*2);
    models.get(k)?.put(a.x+.2*clamp(a.stare/5),y-(c.preview?0:.075),a.z,c.preview?atan2(a.x-c.x,a.z-c.z):a.yaw,c.preview?0:.28,0,c.preview?1:.64,0,1,u);
  }
  if(k==='bear'){
    const foot=heightAt(a.x-.62*sin(a.yaw),a.z-.62*cos(a.yaw));
    a.stare=max(0,min(3.4,a.stare+(c.preview||d<10?1:-1)*c.dt));
    const u=a.stare;
    models.get('tree')?.put(a.x,min(foot,y),a.z,a.yaw,0,0,1,0,0,0,1.33);
    models.get(k)?.put(a.x,foot-.067,a.z,a.yaw,0,0,1,u<2?0:1,u<2?1:2,u<2?clamp(u*1.65):clamp((u-2)*.94),1.45);
  }
}

