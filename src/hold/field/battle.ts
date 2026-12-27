import {button,icon} from '../ui.ts';
import type {Play} from '../play.ts';
import type {Field} from './renderer.ts';
import {signals,type Signal} from './lines.ts';

const stances:Record<Signal,[string,string]>={
  wall:['Стена','Wall'],push:['Натиск','Charge'],flank:['Обход','Flank']
};
const tips:Record<Signal,[string,string]>={
  wall:['Плотнее щиты. Стена выдерживает натиск.','Link shields. A wall holds against a charge.'],
  push:['Прорви середину, пока противник расходится на фланги.','Drive through the centre before the flanks close.'],
  flank:['Крайние ряды обходят стену щитов.','The outer ranks wheel around a shield wall.']
};
const winners:Record<'win'|'loss'|'tie',[string,string]>={win:['Поле за нами','The field is ours'],loss:['Отходим к воротам','Fall back to the gate'],tie:['Разошлись миром','A truce']};
export class Battle{
  private game:Play;
  private field?:Field;
  private screen:HTMLElement;
  private loading=false;
  private closed=false;
  private previous:Signal='push';
  private sound=0;
  private range=1;
  private clock=0;
  private seed=0;
  private size=0;
  private mobile:boolean;
  constructor(game:Play){
    this.game=game;
    this.mobile=typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches;
    this.screen=document.createElement('div');
    this.screen.id='companies';this.screen.hidden=true;
    game.ui.root.appendChild(this.screen);
    this.setup();
  }
  private setup(){
    const u=this.game.ui,f=u.tr;
    this.screen.hidden=true;
    const sizes=this.mobile?[64,128,256,512]:[128,512,1000,2048];
    u.sheet('battle',f('На склоне','On the slope'),
      '<p>'+f('Ты ведёшь синих справа. Следи за строем красных и отдавай приказы.','Lead the blue shields on the right. Read the red formation and give orders.')+'</p>'+
      '<h3>'+f('Бойцов с обеих сторон','Total fighters')+'</h3>'+
      sizes.map((size,i)=>button('field-'+size,String(size),i===0?'primary':'')).join('')+
      '<ul class="stances">'+signals.map(k=>'<li><b>'+f(...stances[k])+'</b> · '+f(...tips[k])+'</li>').join('')+'</ul>'+
      '<p>'+f('Побеждает сторона, у которой через минуту останется больше сил. Когда в строю не больше 28% отряда, бой заканчивается досрочно.','Keep more strength than the other side for a minute. The drill ends early if a force falls to 28% or less.')+'</p>'+
      '<p class="tip">'+f('Начни с малого отряда. Большой бой сильнее нагружает устройство. Сохранения главы и стоянки останутся на месте.','Try the smallest force first. Larger battles need more power. This leaves your camp and story saves untouched.')+'</p>'+
      button('home',f('К началу','Main menu')));
  }
  private async enter(n:number){
    if(this.loading)return;
    this.loading=true;
    const {game}=this,u=game.ui,f=u.tr;
    u.sheet('battle',f('Собираем отряды…','Mustering…'),button('home',f('К началу','Main menu')));
    try{
      if(!this.field){
        const {createField}=await import('./renderer.ts');
        if(this.closed)return;
        const field=await createField(game,this.mobile?512:2048);
        if(this.closed){field.dispose();return}
        this.field=field;
      }
      game.w.clear();game.w.sky(16.7);
      this.size=n;this.seed=(Date.now()>>>0);
      const detailed=this.mobile?12:n<=128?32:48;
      this.previous='push';this.sound=0;this.range=n>256?2:1;this.clock=0;
      this.field.set(n,detailed,false,true,this.seed,this.range);this.field.frame(0);
      this.screen.innerHTML='<div class="combat-top">'+
        '<div class="combat-side red"><b id="red-count"></b><meter id="red-force" max="1"></meter><span id="red-signal"></span></div>'+
        '<div class="battle-time" id="field-time"></div>'+
        '<div class="combat-side blue"><b id="blue-count"></b><meter id="blue-force" max="1"></meter><span id="blue-signal"></span></div>'+
        button('pause',icon('pause'),'small','aria-label="'+f('Пауза','Pause')+'"')+'</div>'+
        '<div class="orders-field"><span id="field-note"></span><div>'+
        signals.map((k,i)=>button('signal-'+k,(i+1)+' · '+f(...stances[k]))).join('')+
        button('view',f('Обзор','View'))+'</div></div>';
      this.overlay();
      this.resume();
    }catch{
      if(!this.closed)u.sheet('battle',f('Не загрузились отряды','Could not load the troops'),
        '<p>'+f('Открой тренировку ещё раз или вернись к главе.','Retry this drill or return to the story.')+'</p>'+button('home',f('К началу','Main menu')));
    }finally{this.loading=false}
  }
  private overlay(){
    const u=this.game.ui,f=u.tr,l=this.field!.lines;
    const remaining=Math.ceil(l.limit-l.seconds);
    u.text('field-time',Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0'));
    for(const [side,k] of ['red','blue'].entries()){
      u.text(k+'-count',(side?f('Наши','Ours'):f('Соперник','Rival'))+' · '+l.alive[side]);
      (u.el(k+'-force') as HTMLMeterElement).value=l.strength[side]/(2*l.n);
      const extra=side?(l.ourFront<0?'':f(['низ','центр','верх'][l.ourFront],['near','centre','far'][l.ourFront])):l.fooled?f('обман','feint'):'';
      u.text(k+'-signal',f(...stances[l.commands[side]])+(extra?' · '+extra:''));
    }
    const order=l.commands[1];
    u.text('field-note',l.cooldown>0?f('Следующий приказ через ','Next order in ')+l.cooldown.toFixed(1)+f(' с',' s'):f(...tips[order]));
    for(const k of signals){
      const el=this.screen.querySelector<HTMLButtonElement>('[data-id="signal-'+k+'"]')!;
      el.classList.toggle('primary',k===order);
      el.disabled=l.cooldown>0&&k!==order;
      el.setAttribute('aria-pressed',String(order===k));
    }
  }
  pause(){
    if(!this.field||this.loading||this.field.lines.outcome)return;
    const u=this.game.ui,f=u.tr;
    this.screen.hidden=true;
    u.sheet('battle',f('Передышка','Rest'),
      '<ul class="stances">'+signals.map(k=>'<li><b>'+f(...stances[k])+'</b> · '+f(...tips[k])+'</li>').join('')+'</ul>'+
      '<p class="tip">'+f('После названия нашего строя показан участок, куда спешит резерв. Низ ближе к тебе, верх дальше. Соперник может заметить твой ответ и обмануть быстрым вторым приказом.','The word after our order shows where reserves are needed. Near is at the bottom of the field. If the rival learns your response, expect a feint and a second signal.')+'</p>'+
      button('resumeField',f('Продолжить','Continue'),'primary')+button('home',f('К началу','Main menu')));
  }
  private resume(){
    this.game.ui.show('');this.screen.hidden=false;
  }
  action(id:string){
    const u=this.game.ui,lines=this.field?.lines;
    if(id==='home')return false;
    if(id==='close'||id==='enter'||id==='escape'){
      if(u.panel){
        if(u.root.querySelector('[data-id="resumeField"]'))this.resume();
        else this.game.home();
      }else this.pause();
      return true;
    }
    if(id==='pause'){if(!u.panel)this.pause();return true}
    if(id==='resumeField'){this.resume();return true}
    if(id==='sizes'){this.setup();return true}
    if(id.startsWith('field-')){
      const size=Number(id.slice(6));
      if([64,128,256,512,1000,2048].includes(size)&&size<=(this.mobile?512:2048))void this.enter(size);
      return true;
    }
    if(!lines||u.panel)return true;
    if(id==='view'){this.range=(this.range+1)%3;return true}
    if(id.startsWith('num'))id='signal-'+signals[Number(id.slice(3))-1];
    for(const k of signals)if(id==='signal-'+k&&lines.order(k)){this.game.cue('bell');this.overlay()}
    return true;
  }
  frame(dt:number){
    if(this.screen.hidden||!this.field)return;
    const {game,field}=this,u=game.ui,f=u.tr,l=field.lines;
    field.view(this.range);field.frame(dt);
    this.sound-=dt;this.clock-=dt;
    if(this.sound<=0&&l.contacts){game.cue(l.hits%2?'guard':'hit');this.sound=.42+(l.hits%7)*.046}
    if(this.previous!==l.commands[0]){
      this.previous=l.commands[0];game.cue('alarm');this.clock=0;
    }
    if(this.clock<=0){this.overlay();this.clock=.093}
    if(l.outcome){
      this.screen.hidden=true;
      u.sheet('battle',f(...winners[l.outcome]),
        '<p>'+f('В строю осталось наших ','Our fighters still standing ')+l.alive[1]+' / '+this.size/2+' · '+f('соперников ','rivals ')+l.alive[0]+'</p>'+
        '<p>'+f('Силы наших и соперников','Strength, ours and theirs')+' · '+l.strength[1]+' / '+l.strength[0]+'</p>'+
        button('field-'+this.size,f('Ещё раз','Again'),'primary')+button('sizes',f('Сменить отряд','Change forces'))+
        button('home',f('К началу','Main menu')));
    }
  }
  dispose(){
    this.closed=true;this.screen.remove();this.field?.dispose();
  }
}
