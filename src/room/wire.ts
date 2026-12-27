import { hill } from '../hill.ts';
import type { FlyControls } from '../controls.ts';
import { heightAt } from '../valley.ts';
import { clamp } from '../ride/rules.ts';

export type Row = [number,number,number,number,number,number,number,number,number,number];
const dx = 585 + hill.at[0], dz = 10049.6 + hill.at[1];
// 2024 is the eighth dated stop, followed by four prehistoric stops.
export const today = 7;
const tau = Math.PI*2;
const wrap = (n:number, p:number) => n - p*Math.floor(n/p);
const period = (kind:number) => [3,5,7].includes(kind) ? 1 : tau;
const modes = {glider:0,bike:2,sup:3,horse:5,ufo:6,akbuzat:8};

export function tracker(c:FlyControls) {
  let x=Infinity,z=Infinity,speed=0,phase=0;
  return (dt:number, gesture:number):Row => {
    const s=c.rides?.state, p=s ?? c.camera.position;
    const d=Math.hypot(p.x-x,p.z-z);
    x=p.x; z=p.z;
    if (s || d>5) speed=0;
    else if (dt>0) {
      speed+=(d/dt-speed)*Math.min(1,6*dt);
      phase=wrap(phase+d*tau/(1.4+.12*speed),tau);
    }
    const k=s ? modes[s.mode] : c.walking ? 1 : 0;
    const h=gesture===1.2 ? 1.7 : p.y-heightAt(x,z);
    const yaw=s?.yaw ?? c.yaw;
    if(s?.mode==='horse') phase=wrap(phase+dt*(s.speed<.1?0:s.speed<2.6?1:s.speed<6?1.5:2),1);
    return [k,x,z,clamp(h,-90,2900),Math.atan2(Math.sin(yaw),Math.cos(yaw)),
      k===1 ? gesture : clamp(s?.pitch ?? c.pitch,-1.5,1.5),clamp(s?.roll ?? 0,-3,3),
      clamp(s?.speed ?? speed,-40,150),wrap(s && k!==5 ? s.phase : phase,period(k)),today];
  };
}

export interface Peer { id:number; name:number; row:Row; queue:{at:number;row:Row}[];
  /** What he chose to be called and his country, when he shows it; the key his letters are sealed with (src/room/talk.ts). */
  title?:string; land?:string; key?:string; said?:{text:string;until:number} }

/** One room for both sites: the mirror in Russia serves files only, its visitors meet the rest on the main one. */
export function address(at:{hostname:string;host:string;protocol:string}){
  if(at.hostname==='3dstr.ru') return 'wss://shihans3d.com/room';
  if(!['shihans3d.com','localhost'].includes(at.hostname)) return null;
  return (at.protocol==='https:'?'wss':'ws')+'://'+at.host+'/room';
}
export function sample(p:Peer,now:number) {
  const q=p.queue, t=now-240;
  while(q.length>1 && q[1].at<=t) q.shift();
  const [a,b]=q;
  if(!b || t<=a.at) return a.row;
  const r:Row=[...a.row], u=(t-a.at)/(b.at-a.at);
  for(let i=1;i<=8;i++) {
    if(i===5 && r[0]===1) continue;
    const cycle=i===4 ? tau : i===8 ? period(r[0]) : 0;
    let diff=b.row[i]-r[i];
    if(cycle) diff-=Math.round(diff/cycle)*cycle;
    r[i]+=diff*u;
    if(i===8) r[i]=wrap(r[i],cycle);
  }
  return r;
}

const linger=120000;
export class Valley {
  peers=new Map<number,Peer>();
  self?:number;
  id?:number;
  own?:Row;
  /** Metres within which one is heard, and one's own country: the server says both. No reach: it knows nothing of talk yet, and would shut out who tries. */
  reach=0;
  land='';
  onHello?:()=>void;
  onJoined?:(id:number)=>void;
  onSaid?:(from:number,sealed:string)=>void;
  private socket?:WebSocket;
  private retry=0;
  private behind=0;
  private delay=1000;
  private last=-Infinity;
  private enabled=false;
  constructor(){
    // Behind another tab one still stands in the valley and hears; after two minutes he has left.
    document.addEventListener('visibilitychange',()=>{
      clearTimeout(this.behind);
      if(document.hidden) this.behind=window.setTimeout(()=>this.close(),linger);
      else this.connect(this.enabled);
    });
    window.addEventListener('pagehide',()=>this.close());
    window.addEventListener('pageshow',()=>this.connect(this.enabled));
  }
  private close(){
    clearTimeout(this.retry);
    this.socket?.close();
    this.socket=undefined;
    this.id=this.self=undefined;
    this.reach=0;
    this.peers.clear();
  }
  connect(on:boolean){
    this.enabled=on;
    if(!on) return this.close();
    if(document.hidden) return; // (a lost connection waits for him to look again)
    const url=address(location);
    if(this.socket || !url) return;
    const retry=()=>{
      this.close();
      this.retry=window.setTimeout(()=>this.connect(this.enabled),this.delay);
      this.delay=Math.min(60000,this.delay*2);
    };
    let ws:WebSocket;
    try { ws=this.socket=new WebSocket(url); }
    catch { retry(); return; }
    ws.onclose=()=>{ if(this.socket===ws) retry(); };
    ws.onmessage=e=>{
      if(this.socket!==ws) return;
      let msg:unknown;
      try { msg=JSON.parse(e.data); } catch { return; }
      if(!Array.isArray(msg)) return;
      const [type,id,num,rows,talk]=msg;
      if(type==='hello' && Number.isInteger(id) && Number.isInteger(num) && Array.isArray(rows)){
        this.id=id; this.self=num; this.delay=1000; this.last=-Infinity;
        for(const [key,name,a,who] of rows){
          this.join(key,name,a);
          if(Array.isArray(who)) this.meet(key,who);
        }
        if(Number.isFinite(talk?.reach)){
          this.reach=talk.reach;
          this.land=String(talk.land??'');
          this.onHello?.();
        }
      } else if(type==='joined'){ this.join(id,num); this.onJoined?.(id); }
      else if(type==='who' && Array.isArray(num)) this.meet(id,num);
      else if(type==='said' && typeof num==='string') this.onSaid?.(id,num);
      else if(type==='left') this.peers.delete(id);
      else if(type==='batch' && Array.isArray(id)) for(const [key,a] of id) this.push(key,a);
    };
  }
  private join(id:number,name:number,a?:unknown){
    if(!Number.isInteger(id)||!Number.isInteger(name)||id===this.id) return;
    this.peers.set(id,{id,name,row:[1,0,0,0,0,0,0,0,0,-1],queue:[]});
    // A burst of joins must still respect the same outbound pacing.
    if(a) this.push(id,a);
  }
  private meet(id:number,[title,land,key]:unknown[]){
    const p=this.peers.get(id);
    if(p) Object.assign(p,{title:String(title??''),land:String(land??''),key:String(key??'')});
  }
  post(msg:unknown[]){
    if(this.id===undefined || this.socket?.readyState!==1) return false;
    this.socket.send(JSON.stringify(msg));
    return true;
  }
  private push(id:number,a:unknown){
    const p=this.peers.get(id);
    if(!p || !Array.isArray(a) || a.length!==10 || !a.every(Number.isFinite)) return;
    const row=a as Row;
    row[1]-=dx; row[2]-=dz;
    const old=p.row;
    if(old[0]!==row[0] || old[9]!==row[9] || Math.hypot(row[1]-old[1],row[2]-old[2])>40) p.queue.length=0;
    p.row=row;
    p.queue.push({at:performance.now(),row});
    if(p.queue.length>5) p.queue.shift();
  }
  send(row:Row,now:number){
    this.own=row;
    const ws=this.socket;
    if(this.id===undefined || ws?.readyState!==1 || ws.bufferedAmount>1024 ||
      now-this.last<(this.peers.size?200:5000)) return;
    const a=[...row]; a[1]+=dx; a[2]+=dz;
    if(Math.abs(a[1])>50000 || Math.abs(a[2])>50000 || !a.every(Number.isFinite)) return;
    ws.send(JSON.stringify(a.map(v=>Math.trunc(v*10000)/10000)));
    this.last=now;
  }
}

