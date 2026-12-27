import * as T from 'three/webgpu';
import {stage,shot} from './night.ts';
import {pursuit} from './shots.ts';
import {Dialogue} from './voice.ts';
import {Companions} from './companions.ts';
import {CouncilUI} from './council-ui.ts';
import {Battle} from './field/battle.ts';
import {Guide} from './navigation.ts';
import {type World} from './world.ts';
import {type Person} from './people/pose.ts';
import {Story,key,at,toward,distance,places,q,restart,teller,type Post,type Point} from './story.ts';
import {position,passage} from './fort.ts';
import {keepsake} from './relics.ts';
import {UI,button,icon,minmax,escapeLabel} from './ui.ts';
import {Skirmish,walk,pose,type Cue} from './fight.ts';
import {Camp,campKey,closest,crafts,structures,raw,type Structure,type Craft,type Item,type Event} from './camp.ts';
import {settlement} from './settlement.ts';
import {arrow,grip} from './arms.ts';
import {turn} from '../people/walk.ts';
import {read,put,rejected} from './saves.ts';
import {type Hold} from './generated/toratau.js';

type Mode='battle'|'title'|'story'|'camp'|'practice';
const {sin,cos,PI,max,min,abs}=Math;
const clapperHold=.67;

const events:Record<Event,[string,string]>={
  dark:['Темнеет. Поддерживай огонь.','Dusk. Feed the fire.'],cold:['Мёрзнешь. Подойди к огню.','Cold. Get close to a fire.'],
  dawn:['Рассвет. Бубенцы снова на страже.','Dawn. The bells stand guard again.'],
  lost:['Соседи отогрели тебя. Часть хвороста ушла на огонь.','The camp warmed you with some of your kindling.'],
  hungry:['Пора поесть. Открой сумку.','Hungry. Open the satchel.'],
  wave:['Дух идёт к огню.','A spirit approaches.'],ember:['Дух остудил очаг.','A spirit chilled the hearth.'],
  failed:['Нет зачёта. Встреть рассвет без спасения и с живым огнём.','Keep a fire alive until dawn without rescue. The count starts over.'],
  three:['Три рассвета! Стоянка устояла. Можно жить дальше.','Three dawns! The camp stands. Keep playing.'],
  harvest:['Собрано','Gathered'],safe:['Тепло','Warm'],hungryCold:['Холод и голод','Cold and hungry']
};
export class Play {
  w:World;ui:UI;story:Story;hero:Person;cue:Cue;
  mode:Mode='title';t=0;elapsed=0;phase=0;clock=0;spent=0;hour=0;bar=0;lift=0;
  yaw=0;pitch=.285;cut=0;fresh=true;toast=0;cool=0;steps=0;auto:Point|null=null;
  target:Point=places.gate;targetName='';choice='';ask='';reply=0;selected='';notice=0;
  lines:{who:string;words:{ru:string;en:string}}[]=[];line=0;reading=0;skip=0;held=false;ended=false;
  duel?:Skirmish;camp?:Camp;build?:ReturnType<typeof settlement>;plan:Structure|null=null;
  angle=0;placed=0;saved=0;hide=false;practiceWon=0;practiceLost=0;
  projectile=arrow();flight=0;velocity=new T.Vector3();stones:T.Mesh[]=[];
  audio?:{music:{on:boolean};theme:{on:boolean};unlock:()=>void};
  guide=new Guide();
  voice=new Dialogue();
  battle?:Battle;
  party?:Companions;
  council?:CouncilUI;
  interrupted=false;
  rideDistance=0;

  stonesDone=0;photo='';practiceNext=0;reveal=0;
  seed=1;backToTitle=false;pauseFrom=false;
  constructor(w:World,ui:UI,core:Hold,cue:Cue,seed:number){
    this.w=w;this.ui=ui;this.story=new Story(core,seed);this.cue=cue;this.seed=seed;
    this.hero=w.opening();
    w.stage.add(this.projectile);this.projectile.visible=false;
    for(let i=0;i<2;i++){
      const stone=keepsake(i===1);
      w.stage.add(stone);this.stones.push(stone);
    }
    ui.action=id=>this.action(id);
    this.home();
  }
  home(){
    this.persist();this.reset();this.mode='title';this.hero=this.w.opening();
    this.ui.title(!!read(key),!!read(campKey));
  }
  reset(){
    this.voice.stop();this.interrupted=false;
    this.battle?.dispose();this.battle=undefined;this.ui.root.classList.remove('formation');
    this.council?.close();this.council=undefined;this.party=undefined;
    this.build?.dispose();this.build=undefined;this.camp=undefined;this.duel=undefined;this.plan=null;
    this.auto=null;this.ask=this.choice='';this.reply=this.elapsed=this.clock=this.phase=this.spent=this.placed=this.cool=this.notice=0;
    this.bar=this.line=this.reading=this.skip=this.lift=this.cut=this.flight=this.practiceNext=0;this.lines=[];
    this.projectile.visible=false;this.stones.forEach(s=>s.visible=false);this.stonesDone=0;this.photo='';this.reveal=0;
    this.ui.el('cut').classList.remove('on');this.ui.caption();this.ui.text('toast','');
    this.ui.root.classList.remove('duel','aiming','decision');this.ui.zoom=1;this.pitch=.285;
    for(const id of ['hint','choices','hotbar','marker','callout','vitals','keys','goal'])this.ui.html(id,'');
    this.fresh=true;this.ended=false;this.w.clear();this.w.equip();this.ui.show('');
  }
  persist(){
    if(this.mode==='story'&&!this.ended)put(key,JSON.stringify(this.story.save));
    if(this.camp)put(this.camp.free?campKey+'.free':campKey,this.camp.save(this.hero,this.yaw));
  }
  message(s:string,seconds=2.9){this.toast=seconds;this.ui.text('toast',s)}
  startStory(resume=false){
    this.reset();this.mode='story';
    this.story=new Story(this.story.core,this.seed);
    const saved=resume?read(key):null;
    const lost=resume&&!this.story.restore(saved);
    if(lost&&saved!==null)rejected(key,saved);
    this.scene();
    if(lost)this.message(this.ui.t(restart),8);
    else if(resume)this.seed=this.story.save.seed;
  }
  startCamp(free=false,restore=true){
    this.reset();this.mode='camp';const w=this.w;
    const c=this.camp=new Camp(this.cue,free);
    let spawn={...places.store,yaw:PI};
    const slot=free?campKey+'.free':campKey;
    const saved=restore?read(slot):null;
    if(saved!==null)try{spawn=c.load(saved)}catch{
      rejected(slot,saved);
      this.message(this.ui.tr('Стоянка начата заново','A new camp begins'));
    }
    this.hero=w.show('agidel',spawn,spawn.yaw);this.yaw=spawn.yaw;
    w.show('ashak',at('store',7,4),places.store).act('staff');
    w.show('timer',at('gate',-3,1),places.gate);w.show('aysylu',at('store',-4,7),places.store).act('carry');
    const village=this.build=settlement(w,c,this.hero);
    if(!free){
      this.party=new Companions(c,w.cast,a=>w.fort.free(a)&&village.free(a));
      this.council=new CouncilUI(this.ui,c,this.party);
    }
    w.sky(c.hour);this.hour=c.hour;this.persist();
  }
  practice(){
    this.reset();this.mode='practice';const w=this.w;
    w.sky(18.75);
    this.hero=w.show('agidel',at('gate',-9,-.5),PI/2);
    this.yaw=PI/2;
    w.show('ashak',at('gate',-4,3),this.hero);
    this.startFight(42);
  }
  startFight(limit:number){
    const p=this.hero;
    const foe=this.w.show('rival',{x:p.x+4.2*sin(this.yaw),z:p.z+4.2*cos(this.yaw)},p);
    this.duel=new Skirmish(p,foe,this.cue,limit);this.auto=null;
  }
  speak(who:string,words:string){
    this.voice.speak(who,words,this.ui.lang,this.audio?.music.on===true,this.w.cast[who]);
  }
  replayVoice(){
    const l=this.lines[this.line],u=this.ui;
    if(l&&this.reading>0)this.speak(l.who,u.t(l.words));
    this.interrupted=false;
  }
  voiceButton(){
    return this.audio?button('voice',this.voice.label(this.ui.lang,this.audio.music.on)):'';
  }
  controls(){
    const u=this.ui,f=u.tr;
    this.backToTitle=this.mode==='title';
    u.sheet('help',f('Как играть','How to play'),[
      f('Иди на ромб. WASD или стрелки — ходьба, Shift — бег. Веди мышью с зажатой кнопкой, чтобы осмотреться. Потяни левый круг на телефоне.','Walk to the diamond. WASD or arrows to move, Shift to run. Drag to look around. On touch screens use the left stick.'),
      f('E или пробел — действие. Удерживай, пока замкнётся круг. В пути нажми «Идти», чтобы герой пошёл сам. Цифры выбирают ответ. Удерживай титр или Esc, чтобы пропустить реплику.','Hold E or Space to act until the ring closes. Choose Walk for guidance. Numbers select a reply. Hold the caption or Esc to skip it.'),
      f('Выбери два поста. На уступе жди или звони. У ворот на каждой кнопке свой запас времени и шанс спасти зерно или ворота. Путь и работа уже вычтены.','Choose two posts. On the ledge, wait or ring. Each gate button shows time to start and the chance of saving the grain or the gate. Travel and work are included.'),
      f('Правой кнопкой или Q прикройся, когда соперник замахнётся. После стука отпусти щит и ударь пробелом. С луком удерживай и отпускай, когда щит в прицеле.','Hold right click or Q as your opponent raises his staff. Release the guard and strike with Space after the knock. With a bow, hold and release when the shield is in the sights.'),
      f('В стоянке собирай хворост и кремень. I — сумка и ремесло. R поворачивает постройку, E ставит. Ягоды можно съесть. На ночь пригодятся факел, посох и шест с бубенцом.','At camp collect kindling and flint. I opens crafting. R rotates, E builds. Eat berries. Bring a torch, staff and bell post for the night.'),
      f('Встреть три рассвета подряд с горящим очагом и без спасения. Накидка замедляет охлаждение, навес укрывает от ветра. Без посоха отгоняй духа двумя взмахами.','Keep a fire lit at dawn and avoid rescue three nights in a row. A cloak and shelter slow heat loss. Without a staff, wave twice at a spirit.'),
      f('В «Трёх ночах» нажми C или значок спутников. Попроси дежурить у огня или собирать запасы. У каждого пять дел до рассвета.','In Three nights, press C or the companions icon. Ask for help with the hearth, provisions or patrol. Each helper can do five tasks before dawn.'),
      f('Рельеф Торатау настоящий. III век н. э. выбран для сказки. Двор, наряды и битва — вымысел. Сохранения остаются в браузере.','The terrain is real. The third century AD is our choice for the tale. The yard, clothing and battle are imagined. Saves stay in this browser.'),
    ].map(s=>'<p>'+s+'</p>').join('')+this.voiceButton()+button('close',f('Понятно','Got it'),'primary'));
  }
  pause(){
    if(this.battle){this.battle.pause();return}
    this.interrupted ||= this.voice.playing;this.voice.stop();
    const u=this.ui,f=u.tr;
    this.persist();this.backToTitle=false;
    u.sheet('pause',f('Передышка','Rest'),
      '<p>'+f('Прогресс хранится в этом браузере. Сюжет возобновится с начала текущей сцены.','Progress stays in this browser. The story resumes at the start of this scene.')+'</p>'+
      button('close',f('Вернуться','Return'),'primary')+button('help',f('Как играть','Controls'))+
      (this.audio?button('sound',this.audio.music.on?f('Звук включён','Sound on'):f('Звук выключен','Sound off'))+
        button('theme',this.audio.theme.on?f('Музыка включена','Music on'):f('Музыка выключена','Music off')):'')+
      this.voiceButton()+
      (this.camp?button('newCamp',f('Новая стоянка','New camp')):'')+
      button('home',f('К началу','Main menu'))+button('lang',f('EN','РУ')));
  }
  action(id:string){
    const u=this.ui,f=u.tr,c=this.camp;
    if(u.panel==='teller'){
      if(['ride','enter','escape'].includes(id)){this.voice.stop();this.story.advance();this.scene()}
      return;
    }
    if(this.battle?.action(id))return;
    if(id==='battle'&&this.mode==='title'){
      this.reset();this.mode='battle';
      this.ui.root.classList.add('formation');
      this.battle=new Battle(this);return;
    }
    if(this.council?.action(id)){
      if(id.startsWith('assign-'))this.persist();
      return;
    }
    if(id==='voice'){
      this.voice.flip();this.interrupted=this.voice.on;
      if(u.panel==='help')this.controls();else this.pause();
      return;
    }
    if(this.audio&&(id==='sound'||id==='theme')){
      const track=id==='sound'?this.audio.music:this.audio.theme;
      track.on=!track.on;this.audio.unlock();this.pause();return;
    }
    if(id==='escape'&&this.reading&&!u.panel)return;
    if(id==='escape'||id==='pause'){
      if(this.plan){this.plan=null;return}
      if(!u.panel){this.pause();return}
      id='close';
    }
    if(id==='enter'){
      if(u.panel==='title')id=read(key)?'continue':'story';
      else if(u.panel==='rename')id='saveNames';
      else if(u.panel)id='close';
    }
    if(id.startsWith('num')){
      const i=Number(id.slice(3))-1;
      const b=u.root.querySelectorAll<HTMLButtonElement>(u.panel?'#screen button:not(.small)':'#choices button,#hotbar button')[i];
      if(b&&!b.disabled&&b.dataset.id)this.action(b.dataset.id);return;
    }
    if(id==='home'){this.home();return}
    if(id==='close'){
      if(u.panel==='ending'||this.mode==='title'){this.home();return}
      if(u.panel==='help'||u.panel==='new'){this.pause();return}
      this.ask='';u.show('');if(this.interrupted)this.replayVoice();return;
    }
    if(id==='lang'){
      u.lang=u.lang==='ru'?'en':'ru';put('toratau.lang',u.lang);
      if(this.mode==='title')this.home();else this.pause();return;
    }
    if(id==='rename'){
      u.sheet('rename',f('Имена','Names'),'<p>'+u.t(q.naming)+'</p>'+['agidel','ashak'].map(k=>
        '<label>'+u.t(q.people[k as 'agidel'|'ashak'].name)+'<input id="name-'+k+'" maxlength="28" value="'+escapeLabel(u.names[k]||'')+'"></label>').join('')+
        button('saveNames',f('Запомнить','Save'),'primary'));return;
    }
    if(id==='saveNames'){
      for(const k of ['agidel','ashak'])u.names[k]=(u.el('name-'+k) as HTMLInputElement).value.trim();
      put('toratau.names',JSON.stringify(u.names));this.home();return;
    }
    if(id==='help'){this.controls();return}
    if(id==='story'&&read(key)){u.sheet('new',f('Новая история','New story'),'<p>'+f('Заменить сохранённую главу?','Replace the saved chapter?')+'</p>'+button('again',f('Да, начать','Start over'),'primary')+button('close',f('Отмена','Cancel')));return}
    if(id==='again'||id==='story'||id==='continue'){
      if(id==='again')this.seed=(this.seed+1)>>>0;
      this.startStory(id==='continue');return;
    }
    if(id==='newCamp'){u.sheet('new',f('Новая стоянка','New camp'),'<p>'+f('Начать с пустой стоянки?','Replace this settlement?')+'</p>'+button('restart',f('Да, начать','Start over'),'primary')+button('close',f('Отмена','Cancel')));return}
    if(id==='survive'||id==='free'||id==='restart'){this.startCamp(id==='free'||id==='restart'&&!!c?.free,id!=='restart');return}
    if(id==='practice'){this.practice();return}
    if(id==='bag'&&c){
      u.text('toast','');
      if(u.panel==='bag')u.show('');else u.bag(c,this.hero);return;
    }
    if(id.startsWith('make-')&&c){
      const k=id.slice(5) as Craft;
      if(c.craft(k,this.hero)){
        if(structures.includes(k as Structure))this.action('item-'+k);else u.bag(c,this.hero);
        this.persist();
      }
      return;
    }
    if(id.startsWith('item-')&&c){
      const k=id.slice(5) as Item;
      if(!c.stock[k])return;
      if(k==='berry'||k==='meal')c.eat(k);
      if(k==='torch')c.ignite();
      if(structures.includes(k as Structure)){this.plan=k as Structure;this.angle=Math.round(this.yaw/(PI/4))*PI/4;this.placed=.25}
      u.show('');this.persist();return;
    }
    if(['ask','place','feed'].includes(id)){u.tap.add(id);return}
    if(id==='rotate'){this.angle+=PI/4;return}
    if(id==='cancel'){this.plan=null;this.auto=null;return}
    if(id==='remove'&&c){
      const b=closest(this.hero,c.buildings,3.3);if(b)c.remove(b);this.persist();return;
    }
    if(id==='walk'){this.auto=this.auto?null:this.target;return}
    if(this.mode==='story'&&!u.panel&&!this.reading&&this.cut<=0&&this.story.options(u.lang,this.spent).some(o=>o.id===id&&!o.disabled)){
      if(this.story.beat.id==='posts'&&!this.story.plan.posts.length){
        this.story.advance(id);this.persist();this.buttons();return;
      }
      if(this.story.beat.id==='posts'&&this.story.plan.posts.includes(id as Post)){
        this.story.advance(id);this.persist();this.buttons();return;
      }
      this.choice=id;
      if(id==='ring')this.cue('bell',this.hero);
      if(id==='signal')this.cue('flame',this.hero);
      if(id==='lift')this.cue('wood',this.hero);
      this.advance();
    }
  }
  scene(){
    const {story:s,w,ui:u}=this,b=s.beat;
    this.cut=0;this.persist();w.clear();w.storyScene(b.id);u.show('');u.caption();
    this.line=this.reading=this.elapsed=this.spent=this.clock=this.phase=this.bar=this.skip=this.cool=this.reply=this.lift=this.flight=this.rideDistance=0;
    this.projectile.visible=false;this.duel=undefined;this.choice=this.selected=this.targetName='';this.auto=null;this.fresh=true;
    this.options('');this.ring(0);this.progress(-1);u.root.classList.remove('duel','aiming','decision');
    for(const k of ['hint','goal','callout','marker','toast'])u.text(k,'');
    this.pitch=.255;u.zoom=1;
    const [hh,mm]=b.hour.split(':').map(Number);this.hour=hh+mm/60;w.sky(this.hour);
    this.lines=s.lines;
    if(b.id==='teller'){
      u.teller();this.speak('teller',teller.map(u.t).join(' '));return;
    }
    stage(this);
    if(b.id==='pair'||b.id==='stones'){
      this.stonesDone=b.id==='stones'?2:0;
      this.stones.forEach((stone,i)=>{stone.position.copy(position(w.h,at('summit',0,i*.32-.16),.058));stone.visible=this.stonesDone===2});
    }
    if(b.id==='sleeve')this.cue('bell',this.hero);
    if(b.id==='gate')this.cue('palms',w.cast.arslan);
    if(b.id==='attack')this.cue('wood',places.gate);
    if(b.id==='rescue')this.cue('answer',places.foot);
    this.say();
  }
  say(){
    const l=this.lines[this.line],u=this.ui;
    if(!l){this.voice.stop();this.reading=0;u.caption();u.text('goal',u.t(this.story.goal));return}
    const words=u.t(l.words);
    this.reading=max(2.4,Math.ceil([...words].length/13));
    u.caption(u.actor(l.who),words);this.speak(l.who,words);
  }
  advance(){
    if(this.cut>0||this.ended)return;
    this.voice.stop();this.cut=.25;this.ui.el('cut').classList.add('on');
  }
  transition(){
    if(this.story.advance(this.choice||'next',this.spent))this.scene();
    else if(this.story.beat.id==='stones'){
      this.ended=true;
      put(key,null);
      this.ui.ending(this.story.night.end!,this.photo);
    }else throw Error('Invalid input for '+this.story.beat.id);
    this.ui.el('cut').classList.remove('on');
  }
  buttons(){
    const s=this.story,u=this.ui,opts=s.options(u.lang,this.spent);
    u.root.classList.add('decision');
    this.options(opts.map((o,i)=>button(o.id,(i+1)+' · '+escapeLabel(o.label)+'<small></small>',o.label.startsWith('✓')?'primary':'')).join(''));
    const buttons=u.el('choices').children;
    opts.forEach((o,i)=>{
      const el=buttons[i] as HTMLButtonElement;
      el.disabled=o.disabled;
      if(el.lastElementChild!.textContent!==o.detail)el.lastElementChild!.textContent=o.detail;
    });
  }
  chapter(dt:number){
    const {story:s,ui:u,w}=this,b=s.beat,f=u.tr;
    if(this.reading>0){
      this.skip=u.skip||u.pressed.has('Escape')?this.skip+dt:0;
      this.reading-=dt;
      if(this.reading<=0&&this.voice.finishing)this.reading=.01;
      if(this.reading<=0||this.skip>=.55){this.skip=0;this.line++;this.say()}
    }
    if(['gate','rescue','return','turn','in','out'].includes(b.id)&&
      Math.floor(this.elapsed/2)!==Math.floor((this.elapsed-dt)/2))this.cue('herd',places.gate);
    if(b.id==='sleeve'){this.ride(dt);return}
    if(this.reading)return;
    if(b.action==='auto'){
      if(b.id==='stones')this.reveal=1.65;
      else this.advance();
      return;
    }
    if(['posts','ring','gate'].includes(b.action)){
      if(b.action==='posts'){this.buttons();return}
      const ring=b.action==='ring';
      const limit=ring?12:(1+max(s.night.signal.margin,s.night.lift.margin))/10;
      // Give the player time to read the two prices before the clock moves.
      this.clock+=dt;this.spent=max(0,this.clock-(ring?0:6));
      this.buttons();this.progress(1-this.spent/limit);
      if(ring&&Math.floor(this.spent/3)>Math.floor((this.spent-dt)/3))this.cue('wood',places.gate);
      if(ring&&(this.spent>=12||u.tap.has('Space')||u.tap.has('KeyE'))){this.action('ring');return}
      if(!ring&&s.options(u.lang,this.spent).every(o=>o.disabled)){this.choice='wait';this.advance()}
      return;
    }
    if(distance(this.hero,this.target)>2.03){
      this.options(this.walkButton());this.bar=0;this.ring(0);return;
    }
    this.auto=null;this.options('');
    const stones=b.action==='stones',lifting=b.action==='lift';
    const effort=stones?.82:lifting?1.64:1.15;
    u.text('hint',stones?(this.stonesDone?f('Зажми · за Ашака','Hold · for Ashak'):f('Зажми · за Агидель','Hold · for Agidel')):f('Зажми · действие','Hold · act'));
    if(u.use){
      this.hero.turn(toward(this.hero,this.target));
      pose(this.hero,stones?'kneel':lifting?'raise':b.action==='brace'?'brace':'hands');
      this.bar+=dt;
    }else{this.bar=0;pose(this.hero,'stand')}
    if(lifting)this.lift=min(1,this.bar/effort);
    this.ring(this.bar/effort);
    if(this.bar<effort)return;
    this.cue(lifting||b.action==='brace'?'wood':'pick',this.target);
    if(stones){this.stones[this.stonesDone++].visible=true;this.bar=0;if(this.stonesDone<2)return}
    this.advance();
  }
  ride(dt:number){
    const b=this.story.beat,hero=this.hero,u=this.ui;
    const path=this.story.routes.ride.xz2;
    const speed=6.8;
    this.rideDistance+=speed*dt;
    const f=min(path.length-1,this.rideDistance/2.5),i=Math.floor(f),a=path[i],n=path[min(i+1,path.length-1)];
    const x=(a[0]+(n[0]-a[0])*(f-i))*.5-97.5,z=(a[1]+(n[1]-a[1])*(f-i))*.5-35;
    const side=minmax((hero.z-z)+u.dx*dt*2.5,-1.03,1.15);
    const taking=this.bar>0;
    for(const k of ['agidel','ashak']){
      const p=this.w.cast[k];
      p.x=x+(p===hero?0:(taking?.13:.44)+.28*sin(this.elapsed));
      p.z=z+(p===hero?side:b.id==='sleeve'?side+1.78-.39*min(1,this.bar/clapperHold):-2.2+.31*sin(.6*this.elapsed));p.yaw=p.facing=-PI/2;
    }
    if(b.id==='sleeve'){
      for(const [i,k] of pursuit.entries()){
        const p=this.w.cast[k];
        p.x=x+30+i*2.18-.53*min(this.elapsed,18);p.z=z-3.4+(i===1?2.63:i===2?-2.1:0);
        p.hidden=false;
        if(this.phase){p.x-=this.phase*7;p.z+=this.phase*5.5}
      }
    }
    if(Math.floor((this.elapsed-dt)*3.22)!==Math.floor(this.elapsed*3.22))this.cue('hoof',hero);
    if(b.id==='sleeve'){
      if(this.phase){
        this.phase+=dt;
        if(this.phase>=1.65)this.advance();
        return;
      }
      if(this.reading)return;
      this.bar=u.use?this.bar+dt:0;
      u.text('hint',u.tr('Зажми · завернуть колокольчик','Hold to wrap the bell'));
      this.ring(this.bar/clapperHold);
      if(this.bar>=clapperHold){
        this.phase=dt;
        u.text('hint',u.tr('Звон смолк','The bell falls silent'));
      }
      return;
    }
  }
  duelStep(dt:number){
    const duel=this.duel!,u=this.ui,f=u.tr;
    const p=duel.other;
    this.target=p;this.targetName='';
    this.yaw+=turn(toward(this.hero,p)-this.yaw)*(1-Math.exp(-dt*5.2));
    this.pitch=.24;
    duel.step(dt,u.guard,u.tap.has('Space')||u.tap.has('KeyE'));
    u.root.classList.add('duel');
    u.text('goal',f('Встреть удар щитом, затем ответь посохом','Guard the blow, then counter with your staff'));
    const warning=duel.phase==='warn'||duel.phase==='swing';
    u.text('callout',duel.phase==='open'?f('Теперь удар!','Strike now!'):warning?f('Щит!','Guard!'):duel.phase==='repelled'?f('Путь свободен','The way is clear'):duel.phase==='through'?f('Уступили проход','Ground lost'):'');
    u.text('hint',f('Q · щит     Пробел · ответ','Q · guard     Space · strike'));
    this.progress(1-duel.seconds/duel.limit);
    if(duel.done&&duel.clock>1.68){
      u.root.classList.remove('duel');u.text('hint','');u.text('callout','');
      if(duel.phase==='repelled')this.practiceWon++;else this.practiceLost++;
      this.practice();
    }
  }
  campStep(dt:number){
    const c=this.camp!,g=this.build!,p=this.hero,u=this.ui,t=u.tr;
    if(c.step(dt,p,u.guard,u.sprint&&p.speed>1)){
      p.place(places.store.x,places.store.z,PI);this.yaw=PI;this.fresh=true;this.auto=null;
    }
    this.party?.step(dt,(k,job)=>{
      if(!c.notice)this.message(this.council!.report(k,job),2.25);
    });
    if(c.notice){
      const milestone=c.notice==='three';
      this.message(t(...events[c.notice]),milestone?9:4);
      c.notice=undefined;
      if(milestone)this.persist();
    }
    if(abs(c.hour-this.hour)>.05){this.hour=c.hour;this.w.sky(c.hour)}
    if(this.t-this.saved>4){this.persist();this.saved=this.t}
    this.w.equip(c.stock,c.light>0);
    const near=closest(p,c.buildings,3.15),ghost=closest(p,c.ghosts,24,a=>!a.fade);
    const resource=closest(p,c.loot,44,a=>a.ready<=c.time&&this.w.fort.free(a)&&g.free(a));
    const r=resource&&distance(p,resource)<2.27?resource:null;
    const nearestFire=closest(p,c.buildings,3.1,b=>b.kind==='hearth');
    this.target=ghost??resource??places.store;
    this.targetName=ghost?t('Дух','Spirit'):resource?u.item(resource.kind):t('Клеть','Store');
    const task=c.free?t('Открой сумку и выбери постройку','Open the satchel to build'):
      ghost?t('Отгони духа от очага','Drive the spirit away'):
      !c.fire.length?t('Сложи очаг · хворост ×3, кремень ×2','Make a hearth · kindling ×3, flint ×2'):
      !c.stock.staff?t('Сделай верёвку и посох','Make rope and a staff'):
      c.night?t('Доживи до рассвета с огнём','Keep a fire lit at dawn'):t('Запаси еду и хворост на ночь','Stock food and kindling');
    u.text('goal',task);this.progress(c.free?-1:c.next/(c.night?200:400));
    if(!c.free)u.html('vitals',[[t('Тепло','Warmth'),c.warmth],[t('Сытость','Food'),c.food]].map(([k,v])=>'<div>'+k+'<meter min="0" max="100" low="25" high="60" optimum="90" value="'+Math.round(Number(v)*100)+'"></meter></div>').join(''));
    const held=u.use||u.tap.has('Space')||u.tap.has('KeyE');
    const ready=this.cool<=0;
    if(this.plan&&u.tap.has('KeyR'))this.angle+=PI/4;
    const site=g.blueprint(this.plan,this.yaw,this.angle);
    if(site&&this.plan){
      const k=this.plan;
      this.target=site.p;this.targetName=u.item(k);
      u.text('goal',site.ok&&site.joined?t('Стыкуется с изгородью','Joins the fence'):site.ok?t('Установить · E     Повернуть · R','Place · E     Rotate · R'):t('Найди ровное свободное место','Find clear, level ground'));
      this.options(button('rotate',t('Повернуть','Rotate'))+button('place',t('Поставить','Place'),'primary',site.ok?'':'disabled')+button('cancel',t('Убрать','Cancel')));
      if((held||u.tap.has('place'))&&site.ok&&this.placed<=0&&c.place(k,site.p,this.angle)){
        this.cool=.55;
        if(c.free&&k==='fence'&&c.buildings.length<80){
          // Continue the same line until the player puts the blueprint away.
          c.stock.fence++;this.placed=.45;
        }else{this.plan=null;g.blueprint(null,0,0)}
        this.persist();
      }
      return;
    }
    let options=button('bag',icon('bag')+t('Сумка','Craft'));
    if(c.stock.berry&&c.food<.93)options+=button('item-berry',icon('berry')+c.stock.berry);
    if(c.stock.torch&&c.light<=5)options+=button('item-torch',icon('torch')+c.stock.torch);
    if(near)options+=button('remove',t('Разобрать','Dismantle'));
    if(nearestFire)options+=button('feed',t('Дрова','Feed')+' · '+Math.floor(nearestFire.fuel)+t(' с','s'));
    this.options(options);
    if(u.tap.has('feed')&&nearestFire){
      if(!c.tend(nearestFire))this.message(t('Нужен хворост или очаг уже полон','Need kindling or the hearth is full'));
    }
    if(ghost&&distance(p,ghost)<6){
      this.bar=0;this.ring(0);
      p.turn(toward(p,ghost));
      if(!p.goal)this.yaw+=turn(toward(p,ghost)-this.yaw)*(1-Math.exp(-dt*4));
      u.text('callout',c.light>0?t('Подними факел','Raise the torch'):c.stock.staff?t('Удар посохом','Strike with the staff'):t('Дважды взмахни рукой','Wave twice'));
      if(ready){
        pose(p,u.guard&&c.stock.shield?'brace':c.stock.staff?'ready':'stand');
        if(held){
          pose(p,c.stock.staff?'strike':'wave');this.cue('wind',p);
          c.banish(p,p.facing,u.guard);this.cool=.73;
        }
      }
      return;
    }
    u.text('callout','');
    if(ready)pose(p,c.light>0?'staff':'stand');
    if(r&&ready){
      this.target=r;this.targetName=u.item(r.kind);
      u.text('goal',t('Собрать','Collect')+' · '+u.item(r.kind)+'   /   '+t('зажми','hold'));
      if(held){
        pose(p,r.kind==='branch'&&c.stock.axe?'chop':'kneel');p.turn(toward(p,r));
        this.bar+=dt;
        if(this.bar>.71){
          const n=c.gather(r);this.message('+'+n+'  '+u.item(r.kind),1.26);
          this.cool=.38;this.bar=0;this.persist();
        }
      }else this.bar=0;
    }else this.bar=0;
    this.ring(this.bar/.71);
  }
  progress(r:number){
    const track=this.ui.el('track');track.hidden=r<0;
    track.querySelector('i')!.style.transform='scaleX('+minmax(r,0,1)+')';
  }
  ring(f:number){this.ui.el('hands').style.setProperty('--held',minmax(f*100,0,100)+'%')}
  walkButton(){const f=this.ui.tr;return button('walk',this.auto?f('Стой','Stop'):f('Идти','Walk'),'primary')}
  options(s:string){this.ui.html('choices',s);if(s)this.ui.text('hint','')}
  move(dt:number){
    const u=this.ui,p=this.hero,w=this.w;
    if(this.mode==='story'&&(this.reading||!['walk','lift','stones','brace'].includes(this.story.beat.action)))return;
    this.yaw-=u.lookX;this.pitch=minmax(this.pitch+u.lookY,-.14,1.09);
    u.lookX=u.lookY=0;
    const dx=u.dx,dz=u.dz;
    const free=(a:Point)=>w.fort.free(a)&&(!this.build||this.build.free(a));
    let goal:Point|null=null;
    if(abs(dx)+abs(dz)>.1){
      this.auto=null;this.guide.reset();
      const y=this.yaw-Math.atan2(dx,dz);
      goal={x:p.x+sin(y)*3,z:p.z+cos(y)*3};
    }else if(this.auto){
      if(distance(this.auto,p)<1.52)this.auto=null;
      else goal=this.auto;
    }
    if(goal){
      let yaw=this.auto?this.guide.steer(p,goal,free,dt):toward(p,goal);
      if(this.auto&&this.mode==='story'&&abs(u.lookX)<.001&&this.choice!=='bow'){
        this.yaw+=turn(yaw-this.yaw)*(1-Math.exp(-dt*1.9));
      }
      const probe=(a:number)=>({x:p.x+.6*sin(a),z:p.z+.6*cos(a)});
      if(!free(probe(yaw))){
        const side=[.68,-.68,1.33,-1.33].find(j=>free(probe(yaw+j)));
        if(side===undefined){p.goal=undefined;return}
        yaw+=side;
      }
      const next=probe(yaw);
      if(this.camp&&distance(next,places.store)>90){
        this.message(u.tr('Здесь заканчивается стоянка','Edge of camp'),.8);p.goal=undefined;return;
      }
      if(this.mode==='practice'&&distance(next,places.gate)>18){p.goal=undefined;return}
      walk(p,{x:p.x+sin(yaw)*min(4,distance(p,goal)),z:p.z+cos(yaw)*min(4,distance(p,goal))},this.camp?.slow?1.74:this.auto||u.sprint?4.84:2.79);
    }else{p.goal=undefined;this.guide.reset()}
    this.steps+=p.speed*dt;
    if(this.steps>.94){this.steps=0;this.cue('step',p)}
  }
  mark(){
    const u=this.ui,w=this.w,camera=w.camera,d=distance(this.hero,this.target);
    if(this.duel||this.mode==='story'&&(this.reading||!['walk','lift','stones','brace'].includes(this.story.beat.action))){u.html('marker','');return}
    const a=position(w.h,this.target,this.targetName?1.93:1.3);
    const v=a.project(camera);
    const h=u.root.clientHeight,b=u.root.clientWidth;
    let x=(.5+.5*v.x)*b,y=(.5-.5*v.y)*h;
    const dir=turn(toward(this.hero,this.target)-this.yaw);
    if(v.z>1){x=dir>0?0:b;y=h*.47}
    const edge=x<50||x>b-50||y<70||y>h-110;
    u.html('marker','<span>'+(edge&&dir>0?'‹  ':'')+escapeLabel(this.targetName)+(this.targetName?' · ':'')+
      Math.round(d)+u.tr(' м',' m')+(edge&&dir<0?'  ›':'')+'</span>'+icon('goal'));
    const e=u.el('marker');
    e.style.left=minmax(x,68,b-68)+'px';e.style.top=minmax(y,x<405?Math.min(247,h*.49):125,h-137)+'px';
  }
  hud(){
    const u=this.ui,f=u.tr,b=this.story.beat,c=this.camp;
    const hour=c?String(Math.floor(c.hour)).padStart(2,'0')+':'+String(Math.floor(c.hour%1*60)).padStart(2,'0'):this.mode==='practice'?'18:45':b.hour;
    u.text('hour',hour+'  ·  '+(c?c.free?f('Стройка','Build'):(c.won?f('Выжили · ','Survived · ')+c.day:f('Ночи ','Nights ')+c.streak+'/3'):this.mode==='practice'?f('Поединок','Sparring'):u.actor(b.player)));
    u.html('tools',(this.council?button('council',icon('council'),'small','aria-label="'+f('У костра','Camp council')+'"'):'')+
      (c?button('bag',icon('bag'),'small','aria-label="'+f('Сумка','Bag')+'"'):'')+button('pause',icon('pause'),'small','aria-label="'+f('Пауза','Pause')+'"'));
    u.text('chapter',c?c.free?f('Стоянка','Camp'):(c.night?f('До рассвета','Dawn in'):f('До ночи','Night in'))+' · '+c.next+f(' с',' s'):
      this.mode==='practice'?f('Отбито ','Repelled ')+this.practiceWon+'  ·  '+f('Пропущено ','Through ')+this.practiceLost:
      b.number+' / 8  ·  '+u.t(b.title));
    const combat=!!this.duel||c&&c.ghosts.some(a=>!a.fade&&distance(a,this.hero)<6);
    const role=combat?'staff':this.choice==='bow'?'bow':'hand';
    u.html('hands',button('run',icon('run'),'','aria-label="'+f('Бег','Run')+'"')+
      (combat&&(!c||c.stock.shield)?button('guard',icon('shield'),'','aria-label="'+f('Щит','Guard')+'"'):'')+
      button('use',icon(role),'main','aria-label="'+f('Действие','Action')+'"'));
    u.text('keys',f('WASD · идти    Shift · бег    E / пробел · действие    ','WASD · walk    Shift · run    E / Space · act    ')+(c?f('I · сумка    ','I · bag    '):'')+(this.council?f('C · совет    ','C · council    '):'')+f('P · пауза','P · pause'));
    if(this.mode==='story'&&!this.duel)u.text('goal',this.reading&&b.action!=='auto'?'':u.t(this.story.goal));
  }
  stoneView(){
    const {w}=this;
    const centre=this.stones[0].position.clone().lerp(this.stones[1].position,.5);
    const scale=max(1,.957/w.camera.aspect);
    const eye=centre.clone().addScaledVector(new T.Vector3(-.63,.72,.117),scale);
    w.aim(eye,centre,42);
  }
  capture(){
    const canvas=document.querySelector('canvas');if(!canvas)return;
    try{
      const p=document.createElement('canvas');p.width=780;p.height=Math.round(canvas.height*780/canvas.width);
      p.getContext('2d')!.drawImage(canvas,0,0,p.width,p.height);
      this.photo=p.toDataURL('image/jpeg',.86);put('toratau.stones',this.photo);
    }catch{/* The ending also works with storage disabled. */}
  }
  frame(dt:number){
    const u=this.ui,w=this.w,hero=this.hero;
    if(this.battle){this.battle.frame(dt);return}
    if(u.panel==='teller'){
      this.elapsed+=dt;
      const eye=position(w.h,at('foot',58-this.elapsed*1.5,144),158);
      w.aim(eye,position(w.h,places.gate,6),49);
      if(this.elapsed>=18||u.tap.has('Space'))this.action('ride');
      return;
    }
    if(u.panel&&u.panel!=='title')return;
    this.t+=dt;
    if(this.toast>0){this.toast-=dt;if(this.toast<=0)u.text('toast','')}
    if(this.mode==='title'){
      w.title(this.t);w.fort.update(this.t,dt,true,0,false,false,false);w.tick(this.t,dt,hero);return;
    }
    if(this.cut>0){this.cut-=dt;if(this.cut<=0)this.transition();return}
    this.cool-=dt;this.placed-=dt;this.elapsed+=dt;
    this.hud();
    const b=this.story.beat;
    if(this.reveal>0){
      this.reveal-=dt;
      if(this.reveal<=0)this.advance()
      return;
    }
    this.voice.tick(dt);this.move(dt);
    if(this.mode==='story')this.chapter(dt);
    else if(this.mode==='camp')this.campStep(dt);
    else this.duelStep(dt);
    if(this.duel)this.options('');
    if(this.mode==='story'){
      shot(this,dt);
      if(b.id==='stones'||this.stonesDone===2)this.stoneView();
    }else{
      w.fort.update(this.t,dt,true,0,false,false,false);
      w.follow(hero,this.yaw,this.pitch,u.zoom,this.fresh?0:dt,this.duel?.other);
    }
    this.fresh=false;
    w.tick(this.t,dt,this.hero,min(1,this.bar/clapperHold));
    this.build?.tick(this.t);
    this.mark();u.tap.clear();
  }
}
