import { say,sayOnce } from '../counter/say.ts';
import { board } from '../sea/pilot.ts';
import { resting } from './batch.ts';
import type * as T from 'three/webgpu';
import type { FlyControls } from '../controls.ts';
import type { Music } from '../music.ts';
import type { Menu } from '../menu.ts';
import { heightAt } from '../valley.ts';
import { figure,dispose } from './actor.ts';
import { rehearsal } from './fake.ts';
import { Valley,today,sample,tracker } from './wire.ts';
import { sounds } from './sound.ts';
import { hearth } from './fire.ts';
import { camp,radius } from './camp.ts';
import { panel } from './panel.ts';
import { marks } from './hud.ts';
import { called } from './names.ts';
import { flags } from './flag.ts';
import { Talk } from './talk.ts';
import { reef,tide,yearNow } from '../years/index.ts';

const rooms=new WeakMap<FlyControls,{mount(menu:Menu):void;company():Company}>();
/** How many others are in the valley, and how many of them within sight: for the counter. */
export type Company={people:number;near:number};
export const company=(c:FlyControls):Company=>rooms.get(c)?.company() ?? {people:0,near:0};
export function bindRoom(c:FlyControls,menu:Menu){ rooms.get(c)?.mount(menu); }

export function room(c:FlyControls,scene:T.Scene,music:Music,prepare:(o:T.Object3D)=>Promise<void>) {
  const q=new URLSearchParams(location.search), harness=q.has('harness');
  const net=new Valley(), talk=new Talk(net,called), me=tracker(c), actors=new Map<number,ReturnType<typeof figure>>();
  const fake=q.get('room')==='fake' ? rehearsal(c,net.peers,q.get('crowd')==='10'?10:3,harness) : null;
  const fires=new Map<string,ReturnType<typeof hearth>>();
  // (fires that burnt out are lit again elsewhere; the first one's shaders are built in the background, src/warmup.ts)
  const cold:ReturnType<typeof hearth>[]=[];
  let ready=false,asked=false;
  function kindle(){
    if(asked) return;
    asked=true;
    const first=hearth();
    first.update(0,c.camera);
    void prepare(first.root).then(()=>{cold.push(first);ready=true;});
  }
  flags();
  const near=new Set<number>(), hud=marks(c.camera), audio=sounds(music);
  let crowd:ReturnType<typeof resting>|undefined;
  let shot=0,marked=false;
  let started=false,enabled=true,time=0;
  if(!fake) try { enabled=localStorage.getItem('alone')!=='1'; } catch { /* private browser */ }
  let ui:ReturnType<typeof panel>, actions:ReturnType<typeof camp>;
  function toggle(){
    enabled=!enabled;
    if(fake){
      if(!enabled){net.peers.clear();net.self=undefined;}
      return;
    }
    say('room_switched',{placement:enabled?'together':'alone'});
    try { localStorage.setItem('alone',enabled?'0':'1'); } catch { /* session only */ }
    if(!harness && q.get('room')!=='off') net.connect(enabled);
  }
  function mount(menu:Menu){
    actions=camp(c,net.peers);
    ui=panel(c,menu,net,talk,actions,toggle);
  }
  function frame(dt:number){
    if(!ui) return;
    if(!started){
      started=true;
      if(!fake && !harness && q.get('room')!=='off') net.connect(enabled);
      setTimeout(kindle,9000); // (after the start's own shaders)
    }
    const now=performance.now(), gesture=actions.step(dt);
    ui.step(now,enabled);
    if(!fake && net.self===undefined && !actions.seat && !actors.size && !fires.size && !near.size && !crowd?.body.count) return;
    const own=me(dt,gesture);
    if(actions.seat) own[4]=Math.atan2(Math.sin(actions.seat.yaw),Math.cos(actions.seat.yaw));
    if(fake && enabled){
      net.self=2;
      if(harness && q.has('pair') && c.yaw>=Math.PI*2) net.peers.clear();
      else fake(dt);
      // Offline picture helper supplies poses only. Whole extra turns select
      // the same panel, meet and sit actions a visitor can press.
      if(harness && q.has('meeting')){
        const turn=Math.floor(c.yaw/(2*Math.PI));
        if(turn>shot){
          shot=turn;
          if(turn===1) document.getElementById('b_room')?.click();
          if(turn===2) document.querySelector<HTMLButtonElement>('#p_room .row button')?.click();
          if(turn===3) actions.sit();
        }
      }
    } else net.send(own,now);
    if(!net.peers.size && !actors.size && !fires.size && !actions.seat && !near.size && !crowd?.body.count){
      if(marked){ hud.end(); marked=false; }
      return;
    }
    c.camera.updateMatrixWorld();
    const pos=c.camera.position;
    time+=dt;
    let distance=Infinity, bearing=0;
    const burning=new Set<string>();
    function light(x:number,z:number){
      const key=Math.round(x)+','+Math.round(z);
      if(burning.has(key)) return;
      kindle();
      if(!ready) return;
      burning.add(key);
      let fire=fires.get(key);
      if(!fire){
        fire=cold.pop() ?? hearth();
        fire.root.position.set(x,0,z);
        fire.lay((heightAt(x+1,z)-heightAt(x-1,z))/2,(heightAt(x,z+1)-heightAt(x,z-1))/2);
        fires.set(key,fire);
        scene.add(fire.root);
      }
      fire.root.position.y=heightAt(x,z);
      fire.update(time,c.camera);
      const d=fire.root.position.distanceTo(pos);
      if(d<distance){distance=d; bearing=Math.atan2(x-pos.x,pos.z-z)*180/Math.PI;}
    }
    if(actions.seat){
      const {x,z,yaw}=actions.seat;
      light(x-radius*Math.sin(yaw),z-radius*Math.cos(yaw));
    }
    if(crowd) crowd.body.count=0;
    const seen=new Set<number>();
    for(const id of near) if(net.peers.get(id)?.row[9]!==today) near.delete(id);
    const people=Array.from(net.peers.values()).filter(p=>p.row[9]===today).map(p=>{
      const r=sample(p,now), [k,x,z,h]=r;
      const y=heightAt(x,z)+(k===1?Math.max(0,h-1.7):h);
      return {p,r,y,d:Math.hypot(x-pos.x,y-pos.y,z-pos.z)};
    }).sort((a,b)=>a.d-b.d);
    for(const {p,r,y,d} of people){
      const [k,x,z]=r, sitting=k===1 && r[5]===1.2;
      if(d<=50 && !near.has(p.id)){
        near.add(p.id);
        sayOnce('people_met',{},{people:net.peers.size});
        hud.ping(p.id);
        audio.hello(Math.atan2(x-pos.x,pos.z-z)*180/Math.PI,d);
      } else if(d>54) near.delete(p.id);
      hud.draw(p.id,called(p),p.said && p.said.until>now?p.said.text:'',x,y+(sitting?1.24:k===5||k===8?3:2.12),z,d);
      if(d>200 || !c.rides) continue;
      if(sitting) light(x-radius*Math.sin(r[4]),z-radius*Math.cos(r[4]));
      // Comes out of the crowd at 8 m, goes back at 10.5 and only after 3 s at rest: a visitor at the edge was built and thrown away in turn.
      const had=actors.get(p.id), idle=k===1 && !r[5] && !r[7];
      if(had && !idle) had.busy=time;
      if(seen.size>=10 || (idle && d>(had?10.5:8) && !(had && time-had.busy<3))){
        if(!crowd) crowd=resting();
        crowd.add(x,y,z,r[4],p.name);
        continue;
      }
      const kind=k===4||k===7?1:k;
      let actor=had;
      if(!actor || actor.kind!==kind){
        if(actor) dispose(actor.root);
        actor=figure(kind,p.name,c.rides.cover);
        actor.busy=time;
        actors.set(p.id,actor);
        scene.add(actor.root);
      }
      seen.add(p.id);
      actor.pose(dt,r,y,d);
    }
    if(crowd){
      if(crowd.body.count){
        if(!crowd.body.parent) scene.add(crowd.body);
        crowd.finish();
      } else crowd.body.removeFromParent();
    }
    hud.end(); marked=people.length>0; audio.update(distance,bearing);
    for(const [key,f] of fires) if(!burning.has(key)){
      f.root.removeFromParent(); cold.push(f); fires.delete(key);
    }
    for(const [id,a] of actors) if(!seen.has(id)){
      dispose(a.root); actors.delete(id);
    }
  }
  /** In an ancient world nobody is drawn here, but the others are told: the stops' numbers of the page of all years, where the ice is
   * the twelfth and the sea the thirteenth, with its level in the unused roll. (Left out, one stood in 2024 for them, walking on the spot.) */
  function away(dt:number){
    if(!ui) return;
    ui.away();
    if(actions.seat) actions.stand();
    if(marked){hud.end(); audio.update(Infinity,0); near.clear(); marked=false;}
    if(fake || net.self===undefined) return;
    const own=me(dt,0), sea=yearNow===reef || tide>0;
    own[9]=sea?12:11;
    if(sea){ own[0]=board.on?3:7; own[6]=tide; } // (swims, or stands on the board)
    net.send(own,performance.now());
  }
  const result={frame,mount,away,company:()=>({people:net.peers.size,near:near.size})};
  rooms.set(c,result);
  return result;
}

