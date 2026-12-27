import {type Lang, type Text, cast, q, teller, type End} from './story.ts';
import {names,raw,crafts,recipes,structures,type Craft,type Item,type Structure, type Camp} from './camp.ts';

const icons:Record<string,string>={
  council:'M12 4a3 3 0 1 0 0 6 3 3 0 1 0 0-6 M6 20v-2a6 6 0 0 1 12 0v2Z M5 6a2.5 2.5 0 1 0 0 5 M19 6a2.5 2.5 0 1 1 0 5 M2 18v-1a4 4 0 0 1 3-4 M22 18v-1a4 4 0 0 0-3-4',
  pause:'M8 5v14M16 5v14',bag:'M8 7V5a4 3 0 0 1 8 0v2M5 10l1-4h12l1 4 2 9-3 2H6l-3-2z M5 11h14 M12 10v4',
  hand:'M4 12l4 3V6a1 1 0 0 1 2 0v5 -7a1 1 0 0 1 2 0v7 -6a1 1 0 0 1 2 0v6 -4a1 1 0 0 1 2 0v6l1-3q3-3 2 2l-3 8H9z',
  shield:'M12 2L3 6v4q1 8 9 12 8-4 9-12V6z M12 6v11',
  staff:'M4 20L20 4M3 18l3 3M15 5l4 4M6 15l3 3',axe:'M4 21L17 3M9 4L20 13L23 6L17 7L12 2Z',
  exit:'M5 5l14 14M5 19L19 5',branch:'M4 19L17 6M8 21L21 8M3 14L15 2M6 8l9 8M9 5l9 8',
  flint:'M2 14L5 7L12 4L21 9L22 15L15 20L6 19Z M2 14l9-3 4 9M11 11l1-7 4 8 5-3',
  reed:'M12 21V7m0 1q-4-7 0-7 4 0 0 7M12 21L5 9M12 21L20 10M5 9L3 4M20 10l2-6',
  berry:'M11 15a4 4 0 1 1-8 0 4 4 0 1 1 8 0M21 15a4 4 0 1 1-8 0 4 4 0 1 1 8 0M7 11Q12 3 17 11M12 7Q11 1 20 2Q19 7 12 7',
  cord:'M2 19Q3 13 12 12C26 11 20 1 15 4S17 21 8 18S3 8 9 8H21',
  hearth:'M12 19Q1 17 9 7l2 4q4-3 1-9 14 13 0 17M4 22l16-3M4 19l16 3',
  tent:'M1 19L14 3M23 19L10 3M1 19H23M8 19l4-8 4 8',
  fence:'M4 21V4l2-2 2 2v17M14 21V4l2-2 2 2v17M2 9h19M2 15h19',
  totem:'M12 2v20M3 6h18M6 7v5M18 7v5M4 15l2-4 2 4H4M16 15l2-4 2 4h-4',
  torch:'M12 21V11m0 0Q5 8 11 2q7 5 1 9M9 12h6',
  meal:'M2 11h20q-2 9-10 9T2 11M7 8l2-5M12 8l2-5M17 8l2-5',
  coat:'M8 4L3 8L1 14L6 16L8 12L6 21H18L16 12L18 16L23 14L21 8L16 4L12 7Z',
  goal:'M12 2L21 12L12 22L3 12ZM12 9L15 12L12 15L9 12Z',
  bow:'M4 3Q28 4 21 21L4 3M3 21L20 4M14 4h6v6',
  run:'M7 12L12 7L17 12M7 18L12 13L17 18',
};
export function icon(k:string){
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(icons[k]??icons.goal)+'"/></svg>';
}
export function button(id:string,text:string,kind='',attrs=''){
  return '<button type="button" data-id="'+id+'" class="'+kind+'" '+attrs+'>'+text+'</button>';
}
export function escapeLabel(value:string){
  return value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
}
export type Panel='teller'|'battle'|'council'|'title'|'pause'|'bag'|'orders'|'ending'|'help'|'rename'|'new'|'';
export class UI {
  root=document.createElement('main');
  private readonly hud=new Map<string,HTMLElement>();
  lang:Lang;
  panel:Panel='title';
  names:Record<string,string>={};
  pressed=new Set<string>();
  tap=new Set<string>();
  action:(id:string)=>void=()=>{};
  forward=0;right=0;lookX=0;lookY=0;zoom=1;
  buttonDown=false;block=false;fast=false;skip=false;
  aimX=0;aimY=0;
  close:()=>void=()=>{};
  constructor(lang:Lang){
    this.lang=lang;
    try{const saved=JSON.parse(localStorage.getItem('toratau.names')||'{}');
      for(const k of ['agidel','ashak'])if(typeof saved[k]==='string')this.names[k]=saved[k].slice(0,28)}catch{/* Private mode. */}
    this.root.id='hold';document.body.classList.add('hold');
    this.root.innerHTML=`
      <div id="skyhand"></div><div id="gameHud">
        <header><div id="hour"></div><div id="tools"></div></header>
        <section id="task"><small id="chapter"></small><div id="goal"></div><div id="track"><i></i></div></section>
        <div id="vitals"></div><div id="hint"></div><div id="callout"></div>
        <div id="marker"></div><div id="reticle"></div>
        <button id="subtitle"><b></b><span></span></button>
        <div id="choices"></div><div id="stick"><i></i></div>
        <div id="hands"></div><div id="hotbar"></div><div id="keys"></div>
      </div>
      <div id="screen"></div><div id="toast" role="status"></div><div id="cut"></div>`;
    // Only these nodes survive every panel change. Look up transient controls on demand.
    this.root.querySelectorAll<HTMLElement>('[id]').forEach(el=>this.hud.set(el.id,el));
    document.body.append(this.root);
    this.bind();
  }
  tr=(ru:string,en:string)=>this.lang==='ru'?ru:en;
  t=(x:Text)=>x[this.lang];
  item=(k:Item)=>this.tr(...names[k]);
  actor=(k:string)=>this.names[k]||cast[k]?.name[this.lang]||'';
  el=(id:string)=>this.hud.get(id)??this.root.querySelector<HTMLElement>('#'+id)!;
  html(id:string,s:string){const e=this.el(id);if(e.dataset.content!==s){e.innerHTML=s;e.dataset.content=s}}
  text(id:string,s:string){const e=this.el(id);if(e.textContent!==s)e.textContent=s}
  caption(by='',line=''){
    const e=this.el('subtitle');e.hidden=!line;
    e.querySelector('b')!.textContent=by;e.querySelector('span')!.textContent=line;
  }
  get use(){return this.buttonDown||this.pressed.has('Space')||this.pressed.has('KeyE')}
  get guard(){return this.block||this.pressed.has('KeyQ')}
  get sprint(){return this.fast||this.pressed.has('ShiftLeft')||this.pressed.has('ShiftRight')}
  get dx(){return this.right+Number(this.pressed.has('KeyD'))-Number(this.pressed.has('KeyA'))}
  get dz(){return this.forward+Number(this.pressed.has('KeyW'))-Number(this.pressed.has('KeyS'))}
  reset(){this.pressed.clear();this.tap.clear();this.block=this.fast=this.buttonDown=this.skip=false;
    this.forward=this.right=this.lookX=this.lookY=0;this.el('stick').querySelector('i')!.style.transform=''}
  bind(){
    const ui=this,root=this.root;
    const press=(e:KeyboardEvent,down:boolean)=>{
      if(e.target instanceof HTMLInputElement&&e.code!=='Escape'&&e.code!=='Enter')return;
      if(e.metaKey||e.ctrlKey||e.altKey||/^F\d+$/.test(e.code))return;
      e.stopImmediatePropagation();
      const code=({ArrowUp:'KeyW',ArrowDown:'KeyS',ArrowRight:'KeyD',ArrowLeft:'KeyA'} as Record<string,string>)[e.code]||e.code;
      if(!down){ui.pressed.delete(code);return}
      if(e.repeat)return;
      if(code==='Space'||code==='Enter'){
        if(ui.panel&&document.activeElement instanceof HTMLButtonElement)return;
        e.preventDefault();
      }
      ui.pressed.add(code);ui.tap.add(code);
      if(code==='Escape')ui.action('escape');
      else if(code==='KeyI'||code==='KeyB')ui.action('bag');
      else if(code==='Enter')ui.action('enter');
      else if(code==='KeyC')ui.action('council');
      else if(code==='KeyP')ui.action('pause');
      else if(/^Digit[1-9]/.test(code))ui.action('num'+code[5]);
    };
    window.addEventListener('keydown',e=>press(e,true),true);
    window.addEventListener('keyup',e=>press(e,false),true);
    window.addEventListener('blur',()=>this.reset());
    document.addEventListener('visibilitychange',()=>{if(document.hidden){ui.reset();if(!ui.panel)ui.action('pause')}});
    root.addEventListener('click',e=>{
      const b=(e.target as HTMLElement).closest('button');
      if(!b||b.disabled)return;
      const id=b.dataset.id;if(id)ui.action(id);
    });
    let joystick=-1,orbit=-1,pressId=-1,defId=-1,runId=-1,lineId=-1,mx=0,my=0;
    root.addEventListener('contextmenu',e=>e.preventDefault());
    root.addEventListener('wheel',e=>{if(!ui.panel)ui.zoom=minmax(ui.zoom+e.deltaY*.001,.61,1.57)});
    root.addEventListener('pointerdown',e=>{
      if(ui.panel)return;
      const n=e.target as HTMLElement,button=n.closest('button'),id=button?.dataset.id;
      const i=e.pointerId;
      if(n.closest('#stick'))joystick=i;
      else if(n.closest('#subtitle')){lineId=i;ui.skip=true}
      else if(id==='guard'||e.button===2){defId=i;ui.block=true}
      else if(id==='run'){runId=i;ui.fast=true}
      else if(id==='use'){pressId=i;ui.buttonDown=true;ui.tap.add('Space')}
      else if(!button&&e.button===0){
        orbit=i;mx=e.clientX;my=e.clientY;
        if(root.classList.contains('aiming')||root.classList.contains('duel')){
          pressId=i;ui.buttonDown=true;ui.tap.add('Space');
        }
      }else return;
      n.setPointerCapture?.(i);e.preventDefault();
    });
    root.addEventListener('pointermove',e=>{
      if(e.pointerId===joystick){
        const b=ui.el('stick').getBoundingClientRect();
        const dx=e.clientX-b.x-b.width*.5,dz=e.clientY-b.y-b.height*.5;
        const r=Math.max(b.width*.34,Math.hypot(dx,dz));ui.right=dx/r;ui.forward=-dz/r;
        ui.el('stick').querySelector('i')!.style.transform='translate('+ui.right*32+'px,'+(-ui.forward*32)+'px)';
      }else if(e.pointerId===orbit){
        ui.lookX+=(e.clientX-mx)*.005;ui.lookY+=(e.clientY-my)*.004;
        mx=e.clientX;my=e.clientY;
      }
    });
    const release=(e:PointerEvent)=>{
      const i=e.pointerId;
      if(i===joystick){joystick=-1;ui.right=ui.forward=0;ui.el('stick').querySelector('i')!.style.transform=''}
      if(i===orbit)orbit=-1;
      if(i===pressId){pressId=-1;ui.buttonDown=false}
      if(i===defId){defId=-1;ui.block=false}
      if(i===runId){runId=-1;ui.fast=false}
      if(i===lineId){lineId=-1;ui.skip=false}
    };
    root.addEventListener('pointerup',release);root.addEventListener('pointercancel',release);
  }
  show(panel:Panel,content=''){
    this.panel=panel;this.reset();
    // Freeze a cut behind a panel. Closing it reveals the remaining transition.
    this.el('cut').hidden=!!panel;
    this.el('gameHud').hidden=!!panel;this.el('screen').hidden=!panel;
    this.el('screen').className=panel;
    this.el('screen').innerHTML=content;
    this.el('screen').scrollTop=0;
  }
  teller(){
    const title=this.tr('Торатау · III век н. э. · Сказка','Toratau · Third century AD · A tale');
    this.show('teller','<section><h3>'+title+'</h3>'+
      teller.map(line=>'<p>'+escapeLabel(this.t(line))+'</p>').join('')+
      button('ride',this.tr('Пропустить ▸','Skip ▸'))+'</section>');
  }
  title(hold:boolean,camp:boolean){
    const f=this.tr;
    document.title=f('Песнь шиханов','Song of the Shihans');
    this.show('title',`<div class="opening">
      <a class="edition" href="./?lang=${this.lang}">← ${f("Исследовать долину","Explore the valley")}</a>
      <div class="lead"><h1>${f('Песнь шиханов','Song of the Shihans')}</h1>
      <div class="knot"><i></i>${icon('goal')}<i></i></div>
      <p>${f('Двое в седле. Один колокольчик.','Two riders. A single bell.')}<br>${f('До рассвета надо удержать ворота.','Hold the gate until dawn.')}</p></div>
      <nav>${hold?button('continue',f('Продолжить главу','Resume story'),'primary'):''}
      ${button('story','<b>'+f('Ашак и Агидель','Ashak and Agidel')+'</b><span>'+f('4–7 минут','4–7 min')+'</span>',hold?'':'primary')}
      ${button('survive','<b>'+f('Три ночи','Three nights')+'</b><span>'+(camp?f('Продолжить','Resume'):f('Выживание','Survival'))+'</span>')}
      ${button('free',f('Вольная стройка','Free building'))}
      ${button('practice',f('Поединок у ворот','Spar at the gate'))}</nav>
      <footer><a href="/hold/trailer" class="watch">${f('Трейлер','Trailer')}</a>${button('battle',f('Битва','Battle'))}${button('help',f('Как играть','Controls'))}${button('rename',f('Имена','Names'))}${button('lang',f('EN','РУ'))}</footer></div>`);
  }
  sheet(panel:Panel,name:string,body:string){
    this.show(panel,'<article><div class="heading"><h2>'+name+'</h2>'+button('close',icon('exit'),'small','aria-label="'+this.tr('Закрыть','Close')+'"')+'</div>'+body+'</article>');
  }
  bag(c:Camp,p:{x:number;z:number}){
    const t=this.tr;
    const line=(k:Item)=>icon(k)+'<span>'+this.item(k)+'</span><b>'+c.stock[k]+'</b>';
    let s='<section class="pockets">'+raw.map(k=>'<div>'+line(k)+'</div>').join('')+'</section>';
    s+='<div class="useful">'+([...raw,...crafts] as Item[]).filter(k=>c.stock[k]&&['berry','torch','meal',...structures].includes(k)).map(k=>
      button('item-'+k,line(k))).join('')+'</div>';
    const gear:Item[]=['staff','shield','coat','axe'];
    const equipped=gear.filter(k=>c.stock[k]>0);
    if(equipped.length)s+='<h3>'+t('С собой','Equipped')+'</h3><section class="pockets">'+equipped.map(k=>'<div>'+icon(k)+this.item(k)+'</div>').join('')+'</section>';
    if(!c.free)s+='<p class="tip">'+t('Три рассвета подряд с огнём и без спасения','Three dawns in a row with fire and no rescue')+' · '+c.streak+' / 3</p>';
    s+='<h3>'+t('Сделать','Make')+'</h3><section class="recipes">';
    for(const k of crafts){
      const have=c.stock[k],cost=(Object.entries(recipes[k]) as [Item,number][]).map(([r,n])=>'<span class="'+(c.stock[r]<n&&!c.free?'low':'')+'">'+this.item(r)+' × '+n+'</span>').join(' · ');
      const notes:Record<Craft,[string,string]>={
        meal:['Готовить у огня','Cook at a fire'],cord:['Две за раз','Makes two'],staff:['Прогоняет духов','Drives off spirits'],
        axe:['Больше хвороста','More wood'],shield:['Защита вблизи','Blocks spirits'],coat:['Сохраняет тепло','Keeps you warm'],
        hearth:['Огонь и еда','Heat and food'],torch:['Свет на минуту','Light for a minute'],fence:['Замедляет духов','Slows spirits'],
        totem:['Один дух за ночь','One spirit a night'],tent:['Укрытие от ветра','Windbreak']};
      const note=t(...notes[k]);
      s+=button('make-'+k,icon(k)+'<div><b>'+this.item(k)+(have?' × '+have:'')+'</b><small>'+cost+'</small><small class="effect">'+note+'</small></div>','',c.can(k,p)?'':'disabled');
    }
    s+='</section>';
    this.sheet('bag',t('Сумка','Satchel'),s);
  }
  ending(end:End,photo:string){
    const t=this.tr;
    const heading=end==='yard'?t('Во дворе','In the yard'):end==='bend'?t('У поворота','At the bend'):t('Последний мешок','The last sack');
    this.show('ending','<article class="keepsake"><div><small>'+t('Рассвет на Торатау','Dawn on Toratau')+'</small><h2>'+heading+'</h2>'+
      (photo?'<img src="'+photo+'" alt="'+t('Два камня','Two stones')+'">':'')+'</div><div><p><strong>'+this.t(q.outcomes[end])+'</strong></p><h3>'+this.t(q.card)+'</h3>'+
      q.truth.map(row=>'<p><a target="_blank" rel="noopener noreferrer" href="'+row.url+'">'+escapeLabel(this.t(row.words))+' ↗</a></p>').join('')+
      button('home',t('В меню','Main menu'),'primary')+button('again',t('Другая ночь','Another night'))+'</div></article>');
  }
}
export const minmax=(v:number,a:number,b:number)=>Math.min(b,Math.max(a,v));
