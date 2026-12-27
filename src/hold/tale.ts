// Same Story and WASM deadlines as the playable valley. No 3D context required.
import init,{Hold} from './generated/toratau.js';
import {read,put,rejected} from './saves.ts';
import {Story,q,cast,restart,type Text} from './story.ts';
import {escapeLabel as esc,button} from './ui.ts';
const key='toratau.tale.v1',host=document.getElementById('tale')!;
let lang:'ru'|'en'=new URL(location.href).searchParams.get('lang')==='en'?'en':'ru';
const f=(ru:string,en:string)=>lang==='ru'?ru:en;
const text=(x:Text)=>esc(x[lang]);
let night:Story,done=false,lost=false,readAt=0;
const elapsed=()=>Math.max(0,(performance.now()-readAt)/1000);
function landscape(h:number){
  const dark=h>=21||h<5,dawn=h>=5&&h<8;
  const upper=dark?'#12192c':dawn?'#724950':'#424f57',lower=dark?'#34404c':dawn?'#efac60':'#e7b182';
  const row=Array.from({length:41},(_,i)=>'<path d="M'+(195+i*6)+' 96v-'+(11+Math.round(Math.sin(i*31)*1.9))+'l2-3 3 3v15z"/>').join('');
  return '<svg viewBox="0 0 640 148" aria-hidden="true"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="'+upper+'"/><stop offset="1" stop-color="'+lower+'"/></linearGradient></defs><rect width="640" height="148" fill="url(#sky)"/><circle cx="'+(dawn?116:512)+'" cy="52" r="'+(dark?12:21)+'" fill="#ffe7b6"/><path fill="#614e4966" d="M0 89Q60 60 146 97Q210 66 408 79T640 91V148H0"/><g fill="#162422"><path d="M0 132 Q116 132 174 95 Q183 85 211 91L438 90 Q459 93 476 108 L580 126L640 120V148H0Z"/>'+row+'<path d="M268 84l36-26 32 26 M353 89V67h26v22"/></g><path d="M364 90V78H371V90" fill="#ffd479"/><path d="M223 85l-3-16 5 5 3-13 4 12-4 12" fill="#e29a49"/></svg>';
}
function save(){
  put(key,done?null:JSON.stringify(night.save));
}

function draw(keep=false){
  const b=night.beat;
  document.documentElement.lang=lang;
  document.title=f('Песнь шиханов','Song of the Shihans');
  let body='<header><mark>◇ '+document.title+' · '+text(q.title)+'</mark><a href="#" id="language">'+f('EN','РУ')+'</a></header>';
  body+=landscape(Number(b.hour.split(':')[0]));
  if(lost)body+='<p role="status">'+text(restart)+'</p>';
  if(done){
    body+='<h1>'+f('Рассвет','Dawn')+'</h1><p><strong>'+text(q.outcomes[night.night.end!])+'</strong></p>'+
      '<h2>'+text(q.card)+'</h2>'+q.truth.map(a=>'<p><a href="'+esc(a.url)+'">'+text(a.words)+'</a></p>').join('')+
      button('again',f('Другая ночь','Another night'));
  }else{
    body+='<mark>'+b.number+' / 8 · '+b.hour+' · '+text(b.title)+'</mark>';
    if(b.id!=='teller')body+='<h1>'+text(cast[b.player].name)+'</h1><p>'+text(b.see)+'</p>';
    body+=night.lines.map(l=>'<blockquote><mark>'+text(cast[l.who].name)+'</mark><br>'+text(l.words)+'</blockquote>').join('');
    if(b.id==='attack')body+='<p>'+f('Твой пост — ','Your post · ')+text(q.posts[night.empty]).split(' · ')[0]+'</p>';
    if(b.action!=='auto')body+='<p>'+text(night.goal)+'</p>';
    const opts=night.options(lang,0);
    body+='<div class="actions">'+(opts.length?opts.map(o=>button(o.id,esc(o.label)+'<small></small>')).join(''):
      button('next',f('Дальше →','Continue →'),'main'))+'</div>';
    if(!keep)readAt=performance.now()+1000*(night.lines.reduce((n,l)=>n+Math.max(2.4,Math.ceil(l.words[lang].length/13)),0)+(b.action==='gate'?6:0));
  }
  host.innerHTML=body+'<footer><a href="/hold/trailer">'+f('Трейлер','Trailer')+'</a><a href="./hold.html?lang='+lang+'">'+f('Включить 3D','Play in 3D')+'</a></footer>';
  window.scrollTo(0,0);tick();
}
function choose(id:string){
  const last=night.beat.id==='stones';
  const moved=night.advance(id,elapsed());
  done=last&&!moved;lost=false;save();draw(!moved);
}
function tick(){
  if(!night||done)return;
  const b=night.beat,sec=elapsed();
  if(b.action==='ring'&&sec>=12){choose('ring');return}
  const opts=night.options(lang,sec);
  if(b.action==='gate'&&opts.every(o=>o.disabled)){choose('wait');return}
  for(const opt of opts){
    const el=host.querySelector<HTMLButtonElement>('[data-id="'+opt.id+'"]')!;
    el.disabled=opt.disabled;el.querySelector('small')!.textContent=opt.detail;
  }
  if(b.id==='ledge'){
    const left=Math.max(0,Math.ceil(14*(1-sec/8.5)));
    host.querySelector('p')!.textContent=(left?f('Последним до стены ','Last men from wall · ')+left+f(' м',' m'):f('Все у стены','All at the wall'))+
      f(' · трещина ',' · split ')+Math.round(10+6*sec)+'%';
  }
}
host.onclick=e=>{
  const b=(e.target as HTMLElement).closest('button,a');
  if(!b)return;
  if(b.id==='language'){e.preventDefault();lang=lang==='ru'?'en':'ru';draw(true);return}
  const k=(b as HTMLElement).dataset.id;
  if(k==='again'){night=new Story(night.core,(night.save.seed+1)>>>0);done=false;draw()}
  else if(k)choose(k);
};
init().then(()=>{
  night=new Story(new Hold(),1);
  const data=read(key);lost=data!==null&&!night.restore(data);
  if(lost&&data!==null)rejected(key,data);
  setInterval(tick,100);draw();
}).catch(()=>{host.textContent=f('Не загрузилась история. Обнови страницу.','Could not load the story. Reload this page.')});
