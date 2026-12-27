import {newCrew,group} from './council.ts';
import {at,distance,places,type Point} from './story.ts';
import type {Cue} from './fight.ts';
export const raw=['branch','flint','reed','berry'] as const;
export type Resource=typeof raw[number];
export type Structure='hearth'|'tent'|'fence'|'totem';
export type Craft=Structure|'cord'|'staff'|'shield'|'axe'|'meal'|'coat'|'torch';
export type Item=Resource|Craft;
export type Stock=Record<Item,number>;
export const structures:Structure[]=['hearth','tent','fence','totem'];
export const names:Record<Item,[string,string]>={
  branch:['Хворост','Kindling'],flint:['Кремень','Flint'],reed:['Стебли','Reeds'],berry:['Ягоды','Berries'],
  cord:['Верёвка','Rope'],staff:['Посох','Staff'],axe:['Топор','Axe'],shield:['Плетёный щит','Woven shield'],
  hearth:['Очаг','Hearth'],tent:['Навес','Shelter'],fence:['Изгородь','Fence'],totem:['Шест с бубенцом','Bell post'],
  meal:['Похлёбка','Stew'],coat:['Накидка','Cloak'],torch:['Факел','Torch']
};
export const recipes:Record<Craft,Partial<Stock>>={
  cord:{reed:2},hearth:{branch:3,flint:2},staff:{branch:2,cord:1},torch:{branch:1,reed:1},
  tent:{branch:4,reed:3,cord:1},fence:{branch:2,reed:1},totem:{branch:2,flint:1,cord:1},
  axe:{branch:1,flint:2,cord:1},shield:{branch:2,reed:3,cord:1},coat:{reed:6,cord:2},meal:{berry:2,branch:1}
};
export const items=Object.keys(names) as Item[];
export const crafts=Object.keys(recipes) as Craft[];
export const amount=(k:Item)=>k==='cord'?2:1;
export type Loot=Point & {kind:Resource; ready:number};
export type Build=Point & {kind:Structure;yaw:number;fuel:number};
export type Shade=Point & {checked?:boolean;age:number;stun:number;fade:number;angle:number};
export const empty=()=>Object.fromEntries(items.map(k=>[k,0])) as Stock;
const {max,min,sin,cos,PI}=Math;
export const campKey='toratau.camp.v1';
export function closest<T extends Point>(p:Point,list:T[],r=Infinity,condition:(a:T)=>boolean=()=>true){
  let best:T|undefined;
  for(const a of list)if(condition(a)){
    const d=distance(p,a);if(d<r){best=a;r=d}
  }
  return best;
}
export type Event='harvest'|'dark'|'cold'|'dawn'|'lost'|'hungry'|'safe'|'wave'|'ember'|'hungryCold'|'three'|'failed';
export class Camp {
  stock=empty();
  crew=newCrew();
  time=0;
  // 25 seconds per game hour. Day starts at 15.00, the next dawn is at 05.00.
  day=1;
  dawns=0;
  streak=0;
  rescues=0;
  rescued=false;
  won=false;
  warmth=1;
  food=.9;
  light=0;
  buildings:Build[]=[];
  loot:Loot[]=[];
  ghosts:Shade[]=[];
  nextGhost=166;
  notice?:Event;
  repelled=0;
  free=false;
  cue:Cue;
  constructor(cue:Cue,free=false){
    this.cue=cue;this.free=free;
    let seed=2516;
    const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let i=0;i<148;i++){
      const r=3+(i%32)*1.43+rnd(),a=i*2.39996;
      const p=at('store',sin(a)*r,cos(a)*r);
      this.loot.push({...p,kind:raw[(i+Math.floor(i/32))%4],ready:0});
    }
    for(let i=0;i<12;i++)this.loot[i]={...at('store',(i%4-1.5)*2,-4+Math.floor(i/4)*4),kind:raw[i%4],ready:0};
    this.loot[4].z+=1.7;this.loot[5].z+=1.7;this.loot[6].z+=1.7;this.loot[7].z+=1.7;
    if(free)for(const k of raw)this.stock[k]=12;
  }
  get hour(){return (15+this.time/25)%24}
  get night(){return this.hour>=21||this.hour<5}
  get slow(){return this.food<.17||this.warmth<.2}
  get fire(){return this.buildings.filter(b=>b.kind==='hearth'&&b.fuel>0)}
  get next(){return this.night?Math.ceil((5-this.hour+24)%24*25):Math.ceil((21-this.hour)*25)}
  can(k:Craft,p:Point){
    if(this.free)return true;
    if(k==='meal'&&!closest(p,this.fire,4))return false;
    if(['staff','shield','axe','coat'].includes(k)&&this.stock[k])return false;
    return Object.entries(recipes[k]).every(([r,n])=>this.stock[r as Item]>=n);
  }
  craft(k:Craft,p:Point){
    if(!this.can(k,p))return false;
    if(!this.free)for(const [r,n] of Object.entries(recipes[k]))this.stock[r as Item]-=n;
    this.stock[k]+=amount(k);this.cue('make');return true;
  }
  place(k:Structure,p:Point,yaw:number){
    if(!this.stock[k]||this.buildings.length>=80)return false;
    this.stock[k]--;this.buildings.push({kind:k,x:p.x,z:p.z,yaw,fuel:k==='hearth'?165:1});
    this.cue('wood');return true;
  }
  remove(b:Build){
    const i=this.buildings.indexOf(b);if(i<0)return;
    this.buildings.splice(i,1);
    if(b.kind==='hearth'){
      this.stock.flint+=2;
    }else this.stock[b.kind]++;
    this.cue('wood');
  }
  eat(k:'meal'|'berry'){
    if(!this.stock[k]||this.food>=.999)return false;
    this.stock[k]--;this.food=min(1,this.food+(k==='berry'?.135:.61));
    if(k==='meal')this.warmth=min(1,this.warmth+.41);
    this.cue('water');return true;
  }
  gather(a:Loot){
    if(a.ready>this.time)return 0;
    a.ready=this.time+(a.kind==='berry'?162:114);
    const n=a.kind==='branch'?(this.stock.axe?8:3):a.kind==='flint'?2:a.kind==='reed'?4:3;
    this.stock[a.kind]+=n;this.cue('pick');return n;
  }
  tend(b:Build){
    if(b.kind!=='hearth'||(!this.stock.branch&&!this.free)||b.fuel>=240)return false;
    if(!this.free)this.stock.branch--;
    b.fuel=min(270,b.fuel+70);this.cue('flame');return true;
  }
  ignite(){
    if(!this.stock.torch||this.light>5)return false;
    this.stock.torch--;this.light=67;this.cue('flame');return true;
  }
  banish(p:Point,yaw:number,block:boolean){
    const r=this.light>0?5.8:this.stock.staff?3.55:2.05;
    let hit=false;
    for(const g of this.ghosts){
      const d=distance(p,g);
      if(g.fade||d>r||((g.x-p.x)*sin(yaw)+(g.z-p.z)*cos(yaw)<-.1*d&&this.light<=0))continue;
      if(this.light>0||this.stock.staff||g.stun>0||block&&this.stock.shield){
        g.fade=.015;this.repelled++;this.cue('bell',g);
      }else{g.stun=1.4;this.cue('guard',g)}
      hit=true;
    }
    return hit;
  }
  step(dt:number,hero:Point,guard:boolean,running:boolean){
    const was=this.night;
    if(this.free)return;
    this.time+=dt;this.light=max(0,this.light-dt);
    if(!was&&this.night){this.rescued=false;this.notice='dark';this.cue('alarm')}
    if(was&&!this.night){
      this.ghosts=[];this.day++;this.dawns++;
      for(const member of Object.values(this.crew))member.energy=5;
      const keepsFire=!this.rescued&&this.fire.some(b=>b.fuel>dt)&&this.warmth>0;
      this.streak=keepsFire?this.streak+1:0;
      this.notice=!keepsFire?'failed':this.streak===3&&!this.won?'three':'dawn';
      if(this.streak===3)this.won=true;
      this.cue('bell');
      this.nextGhost=this.time+416;
    }
    for(const b of this.buildings)if(b.kind==='hearth')b.fuel=max(0,b.fuel-dt);
    const fires=this.fire, warm=closest(hero,fires,5),tent=closest(hero,this.buildings,3,b=>b.kind==='tent');
    const prev=this.food;
    this.food=max(0,this.food-dt*(running?.0028:.00185));
    if(prev>=.22&&this.food<.22)this.notice='hungry';
    const old=this.warmth;
    const chill=(tent?.001:this.light?.002:.007)*(this.stock.coat?.43:1);
    this.warmth=min(1,this.warmth+dt*((warm?.036:this.night?-chill:.011)-(this.food<=0?.013:0)));
    if(old>=.28&&this.warmth<.28)this.notice='cold';
    if(this.night&&this.time>=this.nextGhost&&this.ghosts.length<6){
      const a=this.time*2.03;
      const target=fires[0]??hero;
      this.ghosts.push({x:target.x+sin(a)*18,z:target.z+cos(a)*18,angle:a,age:0,stun:0,fade:0});
      this.nextGhost=this.time+max(12,26-2*this.day);
      this.notice='wave';this.cue('alarm',this.ghosts.at(-1));
    }
    for(const g of this.ghosts){
      g.age+=dt;
      if(g.fade){g.fade+=dt;continue}
      if(g.stun>0){g.stun-=dt;continue}
      const f=closest(g,fires,27);
      const target=f??hero;
      const barrier=closest(g,this.buildings,1.64,b=>b.kind==='fence');
      const bell=closest(g,this.buildings,4.5,b=>b.kind==='totem'&&b.fuel>0);
      if(bell){bell.fuel=0;g.fade=.01;this.repelled++;this.cue('bell',g);continue}
      const d=distance(g,target);
      if(d<1.4){
        if(f){
          f.fuel=max(0,f.fuel-67);this.notice='ember';
        }else if(guard&&this.stock.shield){this.repelled++;this.cue('guard',hero)}
        else this.warmth-=.26;
        g.fade=.01;this.cue('wind',g);continue;
      }
      const speed=(barrier?.24:1.35)*dt/d;
      g.x+=(target.x-g.x)*speed;g.z+=(target.z-g.z)*speed;
    }
    this.ghosts=this.ghosts.filter(g=>g.fade<.84);
    if(this.warmth<=0){
      this.rescues++;this.rescued=true;this.notice='lost';this.warmth=.67;this.food=.54;
      this.stock.branch=Math.floor(this.stock.branch/2);this.ghosts=[];
      this.nextGhost=this.time+26;this.cue('alarm');
      return true;
    }
    if(was&&!this.night)for(const b of this.buildings)if(b.kind==='totem')b.fuel=1;
    return false;
  }
  save(p:Point,yaw:number){
    const {time,day,dawns,warmth,food,light,buildings,stock,nextGhost,repelled,free,ghosts}=this;
    return JSON.stringify({v:1,crew:this.crew,streak:this.streak,rescues:this.rescues,rescued:this.rescued,won:this.won,time,day,dawns,warmth,food,light,buildings,stock,nextGhost,repelled,free,ghosts,
      ready:this.loot.map(a=>a.ready),x:p.x,z:p.z,yaw});
  }
  load(str:string){
    const s=JSON.parse(str);
    const ok=(v:number)=>Number.isFinite(v)&&v>=0&&v<=1e9;
    const point=(p:Point)=>Number.isFinite(p.x)&&Number.isFinite(p.z)&&distance(p,places.store)<1100;
    if(s.streak===undefined)Object.assign(s,{streak:0,rescues:0,rescued:false,won:false});
    if(!ok(s.streak)||!Number.isInteger(s.streak)||s.streak>s.dawns||!ok(s.rescues)||
      typeof s.rescued!=='boolean'||typeof s.won!=='boolean'||s.free!==this.free||
      !Array.isArray(s.ready)||!Array.isArray(s.ghosts)||!Array.isArray(s.buildings)||
      s.v!==1||typeof s.free!=='boolean'||!point(s)||!Number.isFinite(s.yaw)||s.ready.length!==this.loot.length||
      !s.ready.every(ok)||!items.every(k=>ok(s.stock[k])&&Number.isInteger(s.stock[k]))||
      ![s.time,s.day,s.dawns,s.warmth,s.food,s.light,s.nextGhost,s.repelled].every(ok)||
      s.buildings.length>80||!s.buildings.every((b:Build)=>point(b)&&structures.includes(b.kind)&&ok(b.fuel)&&Number.isFinite(b.yaw))||
      s.ghosts.length>6||!s.ghosts.every((g:Shade)=>(g.checked===undefined||typeof g.checked==='boolean')&&point(g)&&[g.age,g.fade,g.angle,g.stun+.2].every(ok)))throw Error('Bad camp save');
    this.crew=s.crew===undefined?newCrew():group.parse(s.crew);
    for(const k of ['streak','rescues','rescued','won','time','day','dawns','warmth','food','light','nextGhost','repelled','free','stock','buildings','ghosts'] as const)this[k]=s[k] as never;
    this.loot.forEach((l,i)=>l.ready=s.ready[i]);
    return {x:s.x as number,z:s.z as number,yaw:s.yaw as number};
  }
}
