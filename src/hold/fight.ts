import { distance, toward, type Point } from './story.ts';
import type {Person,Action} from './people/pose.ts';
import { turn } from '../people/walk.ts';

export type Effect='guard'|'hit'|'wind'|'bell'|'step'|'pick'|'make'|'flame'|'bow'|'water'|'wood'|'alarm'|'hoof'|'herd'|'whistle'|'palms'|'answer';
export type Cue=(fx:Effect,p?:Point)=>void;
export function pose(p:Person,a:Action){if(p.action!==a){p.action=a;p.age=0}}
export const walk=(p:Person,target:Point,speed:number)=>{p.goal={...target,speed}};
export type Duel='approach'|'warn'|'swing'|'open'|'repelled'|'through';
// A contest of ground. Whoever has their shield up at contact wins the opening.
// A counter sends the opponent down the path. A lost exchange costs only time.
export class Skirmish {
  phase:Duel='approach';
  clock=0;
  cooldown=0;
  stun=0;
  impact=false;
  lost=0;
  repelled=0;
  parries=0;
  seconds=0;
  limit=36;
  actor:Person;
  other:Person;
  cue:Cue;
  constructor(player:Person,rival:Person,cue:Cue,limit=36){
    this.actor=player;this.other=rival;this.cue=cue;this.limit=limit;
    rival.hidden=false;
    pose(player,'ready');pose(rival,'ready');
  }
  next(p:Duel){this.phase=p;this.clock=0}
  get done(){return this.phase==='through'||this.phase==='repelled'}
  step(dt:number,block:boolean,attack:boolean){
    const a=this.actor,b=this.other;
    this.seconds+=dt;this.clock+=dt;
    if(this.done){
      if(this.phase==='repelled'&&this.clock>.56){
        walk(b,{x:b.x+4,z:b.z+1},2.84);pose(b,'stand');
      }
      return;
    }
    this.cooldown=Math.max(0,this.cooldown-dt);
    this.stun=Math.max(0,this.stun-dt);
    const d=distance(a,b);
    if(this.seconds>=this.limit){
      this.next('through');this.lost+=1;pose(b,'stand');this.cue('alarm');return;
    }
    if(!a.goal)a.turn(toward(a,b));
    b.turn(toward(b,a));
    const facing=Math.abs(turn(toward(a,b)-a.yaw))<1.25;
    if(this.stun>0)pose(a,'reel');
    else if(this.cooldown===0){
      if(attack){pose(a,'strike');this.impact=false;this.cooldown=.74;this.cue('wind',a)}
      else pose(a,block?'brace':'ready');
    }
    if(a.action==='strike'&&a.age>=.29&&!this.impact){
      this.impact=true;
      if(facing&&d<2.14){
        if(this.phase==='open'){
          this.cue('hit',b);this.next('repelled');this.repelled++;
          b.goal=undefined;pose(b,'reel');return;
        }
        this.cue('guard',b);this.cooldown=.79;
      }
    }
    switch(this.phase){
      case 'approach':
        pose(b,'brace');
        if(d>1.64)walk(b,a,2.1);
        else{b.goal=undefined;this.next('warn');pose(b,'ready');this.cue('wind',b)}
        break;
      case 'warn':
        if(d>2.48)this.next('approach');
        else if(this.clock>.72){this.next('swing');pose(b,'strike')}
        break;
      case 'swing':
        if(this.clock>=.32){
          if(d>=2.12||a.action==='brace'&&facing){
            this.parries++;this.next('open');pose(b,'reel');this.cue('guard',a);
          }else{
            this.stun=.62;this.lost++;this.cooldown=0;this.next('approach');this.cue('hit',a);
          }
        }
        break;
      case 'open':
        if(this.clock>1.66)this.next('approach');
        break;
    }
  }
}
