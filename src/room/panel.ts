import { button,put,type Menu } from '../menu.ts';
import { say } from '../counter/say.ts';
import { EN,T } from '../text.ts';
import type { FlyControls } from '../controls.ts';
import type { camp } from './camp.ts';
import { sites } from './sites.ts';
import { ancient } from '../years/index.ts';
import { today,type Valley } from './wire.ts';
import { called,names } from './names.ts';
import type { Talk } from './talk.ts';
import { profile } from './profile.ts';
import { side } from './side.ts';

export function panel(c:FlyControls,menu:Menu,net:Valley,talk:Talk,actions:ReturnType<typeof camp>,toggle:()=>void){
  const box=document.getElementById('p_room')!, open=document.getElementById('b_room')!;
  box.style.alignSelf=c.touchMode?'stretch':'flex-start';
  const heading=put(box,'h2'), hint=put(box,'p'), crowd=put(box,'div','','row');
  crowd.style.marginTop='8px';
  const rows=new Map<number,HTMLButtonElement>();
  const status=put(document.body,'div','','btn');
  status.style.cssText='background:var(--panel);padding:10px 16px;border-radius:12px;position:fixed;top:15%;left:50%;transform:translateX(-50%);z-index:5;pointer-events:none;text-align:center;width:max-content;max-width:88vw;white-space:normal';
  status.hidden=true;
  let timer=0;
  function tell(s:string){
    status.textContent=s;
    status.hidden=false;
    clearTimeout(timer);
    timer=window.setTimeout(()=>status.hidden=true,4600);
  }
  const you=()=>net.self===undefined?T.offline:T.seen+(talk.me.name || names[net.self]);
  function wave(){
    menu.open(null);
    const waved=actions.wave();
    if(waved) say('person_waved');
    tell(waved?T.waving:T.onFoot);
  }
  function visit(id:number,from:'list'|'talk'){
    const who=net.peers.get(id);
    if(!who || who.row[9]!==today) return tell(T.gone);
    actions.meet(who);
    say('person_visited',{placement:from});
    menu.open(null);
    tell(called(who)+T.here+you());
  }
  const own=profile(box,c,menu,net,talk), right=side(c,menu,net,talk,id=>visit(id,'talk'));
  const line=put(box,'div','','row');
  button(line,T.wave,wave);
  line.style.marginBlock='12px';
  const sit=button(line,T.sit,()=>{actions.sit();menu.open(null);});
  put(box,'h2',T.fires);
  const places=put(box,'div','','row');
  sites.forEach((site,i)=>button(places,T.camps[i],()=>{actions.sit(site);menu.open(null);}));
  places.style.marginBottom='12px';
  const alone=button(box,T.alone,toggle);
  window.addEventListener('keydown',e=>{
    if(e.target instanceof HTMLInputElement) return;
    if(e.code==='Enter' && !e.repeat && !(e.target instanceof HTMLButtonElement) && right.start()) return e.preventDefault();
    if(e.ctrlKey || e.metaKey || e.altKey || !['KeyC','KeyG'].includes(e.code) || ancient()) return; // (C is "down" to a diver)
    e.stopImmediatePropagation();
    e.preventDefault();
    if(e.repeat) return;
    if(e.code==='KeyG') wave();
    else {actions.sit();menu.open(null);}
  },true);
  let next=0;
  return {away:right.hide,step(now:number,enabled:boolean){
    right.step(now);
    if(actions.seat) status.hidden=true;
    if(now<next) return;
    next=now+350;
    const pos=c.camera.position;
    for(const [id,b] of rows) if(net.peers.get(id)?.row[9]!==today){b.remove();rows.delete(id);}
    for(const [id,p] of net.peers){
      if(p.row[9]!==today) continue;
      let b=rows.get(id);
      if(!b){
        b=button(crowd,'',()=>visit(id,'list'));
        rows.set(id,b);
      }
      const d=Math.hypot(pos.x-p.row[1],pos.z-p.row[2]);
      b.textContent=called(p)+' · '+Math.round(d)+(EN?' m':' м');
    }
    const count=rows.size+1;
    own();
    open.textContent=T.people+' '+count;
    heading.textContent=T.valley+count;
    hint.textContent=you()+(rows.size?T.join:'');
    sit.textContent=actions.seat?T.up:T.sit;
    alone.textContent=enabled?T.alone:T.together;
  }};
}

