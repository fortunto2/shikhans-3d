import q from './generated/quest.json' with {type:'json'};
import type {Hold} from './generated/toratau.js';

export {q};
export type Lang='ru'|'en';
export type Text={ru:string;en:string};
export type Point={x:number;z:number};
export type Routes=Record<string,{ticks:number;xz2:number[][]}>;
export const places:Record<string,Point>=Object.fromEntries(Object.entries(q.places).map(([k,[x,z]])=>[k,{x:x-97.5,z:z-35}]));
export const at=(k:string,x=0,z=0)=>({x:places[k].x+x,z:places[k].z+z});
export const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
export const toward=(a:Point,b:Point)=>Math.atan2(b.x-a.x,b.z-a.z);
export const cast:Record<string,typeof q.people.agidel>=q.people;
export const restart={ru:'Закладка от прежней версии. Начинаем заново.',en:'This bookmark belongs to an older chapter. Starting over.'};
export const key='toratau.hold.v1';
export type End=keyof typeof q.outcomes;
export type Post=keyof typeof q.posts;
type Choice='lift'|'signal'|'wait';
type Offer={margin:number;chance:number;cost:number};
type Night={gap:boolean;moving:boolean;distance:number;crack:number;lift:Offer;signal:Offer;end:End|null};
export type Plan={posts:Post[];ring?:number;choice?:Choice;delay?:number};
type Save={version:2;seed:number;scene:string;plan:Plan};
const parts=q.scenes.flatMap(({id:number,title,hour,parts})=>parts.map(p=>({...p,number,title,hour})));
const posts=Object.keys(q.posts) as Post[];
export const teller=q.scenes[0].parts[0].lines.map(l=>l.words);
export const ticks=(seconds:number)=>Math.min(600,Math.max(0,Math.floor(seconds*10+1e-6)));
export type Option={id:string;label:string;detail:string;disabled:boolean};

export class Story{
  core:Hold;
  routes:Routes;
  save:Save;
  night:Night;
  constructor(core:Hold,seed:number){
    this.core=core;
    this.routes=JSON.parse(core.routes());
    this.save={version:2,seed,scene:'teller',plan:{posts:[]}};
    this.night=this.replay(this.save);
  }
  replay(s:Save):Night{return JSON.parse(this.core.replay(s.seed,JSON.stringify(s.plan)))}
  restore(data:string|null){
    if(!data)return false;
    try{
      const s:Save=JSON.parse(data);
      if(s.version!==2||!Number.isInteger(s.seed)||s.seed<0||s.seed>4294967295)return false;
      const n=this.replay(s),b=parts.find(p=>p.id===s.scene);
      if(!b||b.when!=='always'&&b.when!==n.end)return false;
      if(b.number<4?s.plan.posts.length!==0:b.number===4?s.plan.posts.length>1:s.plan.posts.length!==2)return false;
      if((b.number>6||b.id==='rescue'||b.id==='return')!==(s.plan.ring!=null))return false;
      if((b.number===8||b.when!=='always')!==!!n.end)return false;
      this.save=s;this.night=n;return true;
    }catch{return false}
  }
  get beat(){return parts.find(p=>p.id===this.save.scene)!}
  get plan(){return this.save.plan}
  get late(){return (this.plan.ring??0)>=85}
  get goal(){return this.beat.id==='rescue'&&this.late?q.events.wall.words:this.beat.goal}
  get lines(){
    const b=this.beat,e=q.events;
    if(b.id==='rescue'&&this.late)return [e.ring,...b.lines];
    if(b.id!=='gate')return b.lines;
    const state=this.night.gap?e.gap:this.plan.posts.includes('bar')?(this.late?e.ready:e.early):(this.late?e.late:e.alone);
    return [...b.lines,state,this.night.moving?e.near:e.far,e.risk];
  }
  assigned(post:Post){return posts.filter(k=>this.plan.posts.includes(k)).indexOf(post)===0?'timer':this.plan.posts.includes(post)?'elder':'agidel'}
  get empty(){return posts.find(k=>!this.plan.posts.includes(k))!}
  options(lang:Lang,time:number):Option[]{
    const ru=lang==='ru',a=this.beat.action,p=this.plan,t=ticks(time);
    if(a==='posts')return posts.map(id=>{
      const [label,detail]=q.posts[id][lang].split(' · ');
      const selected=p.posts.includes(id);
      return {id,label:(selected?'✓ ':'')+label,detail,disabled:false};
    });
    if(a==='ring')return [{id:'ring',label:q.controls.ring[lang],detail:(ru?'Жди без нажатия':'Wait without pressing')+' · '+Math.max(0,12-t/10).toFixed(1),disabled:false}];
    if(a!=='gate')return [];
    return (['lift','signal'] as const).map(id=>{
      const {margin,chance}=this.night[id],disabled=t>margin;
      const label=q.controls[id==='signal'&&!p.posts.includes('fire')?'run':id][lang];
      const detail=disabled?(ru?'Уже не успеть':'Too late'):
        (ru?(id==='lift'?'Зерно ':'Ворота '):(id==='lift'?'Grain ':'Gate '))+chance+'% · '+((margin+1-t)/10).toFixed(1)+(ru?' с':' s');
      return {id,label,detail,disabled};
    });
  }
  // Both presentation modes commit the same input prefix to Rust.
  advance(id='next',seconds=0){
    const b=this.beat,t=ticks(seconds),p=this.plan;
    if(b.action==='posts'){
      if(!posts.includes(id as Post))return false;
      p.posts=p.posts.includes(id as Post)?[]:[...p.posts,id as Post];
      if(p.posts.length<2){this.night=this.replay(this.save);return false}
    }else if(b.action==='ring'){
      if(id!=='ring')return false;
      p.ring=Math.min(t,120);
    }else if(b.action==='gate'){
      if(id==='wait'){
        if(this.options('en',seconds).some(o=>!o.disabled))return false;
      }else if(!this.options('en',seconds).some(o=>o.id===id&&!o.disabled))return false;
      p.choice=id as Choice;p.delay=t;
    }else if(id!=='next')return false;
    this.night=this.replay(this.save);
    const next=parts.slice(parts.indexOf(b)+1).find(p=>p.when==='always'||p.when===this.night.end);
    if(!next)return false;
    this.save.scene=next.id;return true;
  }
}
