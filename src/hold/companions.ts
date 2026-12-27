import {friends,type Friend,type Job,type Order} from './council.ts';
import {closest,type Loot,type Build,type Shade,type Camp} from './camp.ts';
import {distance,toward,places,type Point} from './story.ts';
import {walk,pose} from './fight.ts';
import type {Person} from './people/pose.ts';
import {Guide} from './navigation.ts';

type Site=Build|Loot|Shade;
type Task={job:Exclude<Job,'rest'>;site:Site;value:number};
class Helper {
  guide=new Guide();
  task?:Task;
  action=0;
  ignore?:Site;
  until=0;
  last=Infinity;
  stuck=0;
  previous?:Point;
  recover=0;
  clear(){
    this.task=undefined;this.action=0;this.last=Infinity;this.stuck=0;
    this.guide.reset();
  }
}
const specialty={ashak:'watch',aysylu:'food',timer:'fire'};
const busy=(site:Site):site is Shade=>'stun' in site;
const {cos,sin,min,max}=Math;

// Work is allocated on the same local clock as survival. A resource, attacker
// or fireplace has a single claimant. For a manual order, only that job can bid.
export class Companions {
  helpers={ashak:new Helper(),aysylu:new Helper(),timer:new Helper()};
  next=0;
  private camp:Camp;
  private cast:Record<string,Person>;
  private free:(p:Point)=>boolean;
  constructor(camp:Camp,cast:Record<string,Person>,free:(p:Point)=>boolean){
    this.camp=camp;this.cast=cast;this.free=free;
  }
  assign(k:Friend,job:Order){
    this.camp.crew[k].order=job;
    this.helpers[k].clear();this.next=0;this.cast[k].act('stand');
  }
  private plan(){
    const c=this.camp,tasks:Task[]=[];
    const bids:{who:Friend;task:Task;score:number}[]=[];
    for(const g of c.ghosts){
      if(g.fade||g.stun>0||g.checked)continue;
      const at=closest(g,c.fire,27)??this.cast.agidel;
      tasks.push({job:'watch',site:g,value:130-min(20,distance(g,at))});
    }
    for(const b of c.buildings)if(b.kind==='hearth'&&b.fuel<76&&c.stock.branch)
      tasks.push({job:'fire',site:b,value:(b.fuel<24?125:80)+(c.night?12:0)});
    for(const a of c.loot){
      if(a.ready>c.time||!(a.kind==='branch'||a.kind==='berry'))continue;
      const wood=a.kind==='branch';
      if(wood?c.stock.branch>=9:c.stock.berry>=6)continue;
      if(!this.free(a))continue;
      tasks.push({site:a,job:wood?'wood':'food',value:wood?
        (!c.stock.branch?95:c.stock.branch<4?64:32):c.food<.28?86:c.stock.berry<2?56:24});
    }
    for(const who of friends){
      const member=c.crew[who],h=this.helpers[who],p=this.cast[who];
      if(!member.energy||member.order==='rest'||member.ready>c.time)continue;
      for(const task of tasks){
        if(member.order!=='auto'&&member.order!==task.job)continue;
        if(h.ignore===task.site&&h.until>c.time)continue;
        const d=distance(p,task.site);
        if(d>75||task.job==='watch'&&d>34)continue;
        let score=task.value-.83*d+(specialty[who]===task.job?14:0);
        if(task.site===h.task?.site)score+=h.action?52:6;
        if(member.order!=='auto')score+=16;
        // Auto crews conserve a little stamina for the night watch.
        if(member.order==='auto'&&!c.night&&member.energy<=2&&task.value<80)continue;
        if(score>0)bids.push({who,task,score});
      }
    }
    const taken=new Set<Site>(),out=new Set<Friend>();
    for(const {who,task} of bids.sort((a,b)=>b.score-a.score)){
      const h=this.helpers[who];
      if(taken.has(task.site)||out.has(who))continue;
      if(h.task?.site!==task.site)h.clear();
      h.task=task;out.add(who);taken.add(task.site);
    }
    for(const who of friends)if(!out.has(who)&&this.helpers[who].task)this.helpers[who].clear();
  }
  private walkTo(p:Person,h:Helper,target:Point,speed:number,dt:number){
    const d=distance(p,target);
    if(d+.14<h.last){h.last=d;h.stuck=0}else h.stuck+=dt;
    if(h.stuck>6&&h.task){
      h.ignore=h.task.site;h.until=this.camp.time+18;h.clear();p.act('stand');return;
    }
    const yaw=h.guide.steer(p,target,this.free,dt);
    pose(p,'stand');
    for(const turn of [0,.58,-.58,1.1,-1.1,1.57,-1.57]){
      const a=yaw+turn;
      const goal={x:p.x+.6*sin(a),z:p.z+.6*cos(a)};
      if(!this.free(goal)||distance(goal,places.store)>89)continue;
      const span=turn===0?min(3.65,max(.6,d)):.6;
      walk(p,{x:p.x+span*sin(a),z:p.z+span*cos(a)},speed);return;
    }
    p.goal=undefined;
  }
  step(dt:number,finish:(who:Friend,job:Job)=>void){
    const c=this.camp;
    if(c.free)return;
    if(this.next<=c.time){this.plan();this.next=c.time+.38}
    for(const k of friends){
      const member=c.crew[k],h=this.helpers[k],p=this.cast[k];
      if(member.order==='rest')continue;
      // Inertia while turning can carry a shoulder into an obstacle.
      // Keep the last valid footfall, then ask the guide to re-route.
      if(this.free(p))h.previous={x:p.x,z:p.z};
      else if(h.previous&&this.free(h.previous)){
        p.place(h.previous.x,h.previous.z,p.yaw);h.guide.reset();
      }
      const task=h.task;
      if(!task){
        if(member.energy&&member.ready<=c.time&&(member.order==='watch'||member.order==='auto'&&k==='ashak')){
          const at=closest(p,c.fire)??this.cast.agidel;
          const a=friends.indexOf(k)*2.09+.39;
          const post={x:at.x+3.3*sin(a),z:at.z+3.3*cos(a)};
          if(distance(p,post)>1.35&&this.free(post)){this.walkTo(p,h,post,2.66,dt);continue}
        }
        p.goal=undefined;
        if(c.time>=h.recover)pose(p,member.energy?'stand':'sit');
        continue;
      }
      const {job,site}=task;
      if(busy(site)?site.fade||site.stun>0:'ready' in site?site.ready>c.time:!c.buildings.includes(site)||site.fuel>=76||!c.stock.branch){
        h.clear();p.goal=undefined;pose(p,'stand');continue;
      }
      const d=distance(p,site);
      if(d>(job==='watch'?2.35:1.68)){
        h.action=0;
        let goal:Point=site;
        if(busy(site)){
          const to=closest(site,c.fire,27)??this.cast.agidel;
          const a=toward(site,to),lead=min(distance(site,to)*.7,d*.29,3);
          goal={x:site.x+lead*sin(a),z:site.z+lead*cos(a)};
        }
        this.walkTo(p,h,goal,job==='watch'?4.35:2.65,dt);continue;
      }
      p.goal=undefined;p.turn(toward(p,site));
      pose(p,job==='watch'?'strike':'kneel');h.action+=dt;
      if(h.action<(job==='watch'?.25:1.08))continue;
      let worked=false;
      if(busy(site)){
        // Hold the enemy for the player. A second hit from the hero dispels it.
        site.checked=true;site.stun=3.6;
        const goal=closest(site,c.fire,27)??this.cast.agidel;
        const a=toward(goal,site);
        site.x+=1.9*sin(a);site.z+=1.9*cos(a);
        c.cue('guard',site);worked=true;
      }else if('ready' in site)worked=c.gather(site)>0;
      else worked=c.tend(site);
      if(worked){
        h.recover=c.time+.53;member.energy--;member.completed++;member.ready=c.time+(job==='watch'?7:13);
        finish(k,job);
      }
      h.clear();
    }
  }
}
