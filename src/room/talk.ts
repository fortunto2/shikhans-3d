import { say as count, sayOnce } from '../counter/say.ts';
import { seal, type Seal } from './seal.ts';
import { today, type Peer, type Valley } from './wire.ts';

export interface Profile { name:string; flag:boolean }
/** Something said, or that someone `came` into the valley; `ends` are the others who took part in it. */
export interface Line { from:number; ends:number[]; who:string; text:string; at:number; read?:number; came?:true }

export const longest = 200, longestName = 24;
const kept = 30, shown = 9000, hour = 3600000, minute = 60000;
/** Those who walked apart lose what they said: past the hearing by a quarter, so that a step back and forth does not cut it, and with time to read a goodbye. */
const apart = 1.25, goodbye = 10000;
/** A newcomer is told of once his name has come after him, which a busy computer sends late (looked for six times); who came back within ten minutes is no news. */
const greet = 1500, again = 600000;
/** At most five in ten seconds; the server counts the same. */
const often = 5, span = 10000;

/** One line, without marks that turn the writing around or pile up over it; nothing, when nothing in it can be seen. The server tidies names the same way (room.js). */
export const tidy = (s:string, most:number) => !/[\p{L}\p{N}\p{P}\p{S}]/u.test(s) ? '' : Array.from(s.normalize('NFC').replace(/[\p{Cc}\p{Bidi_Control}]+/gu, ' ')
  .replace(/(\p{M}{2})\p{M}+/gu, '$1').replace(/\s+/g, ' ').trim()).slice(0, most).join('');

export function remembered():Profile {
  try {
    const p = JSON.parse(localStorage.getItem('me') ?? '{}');
    return { name:tidy(String(p.name ?? ''), longestName), flag:p.flag!==false };
  } catch { return { name:'', flag:true }; }
}

/** Who one is for the others, and the talk of those who stand near. Nothing said outlives the page. */
export class Talk {
  me = remembered();
  lines:Line[] = [];
  unread = 0;
  /** What the window has not shown yet. */
  news:Line[] = [];
  private seal?:Seal;
  private muted = new Set<number>();
  private times:number[] = [];
  private met = new Map<string, number>();
  /** Someone has spoken to him: what he says next is an answer. */
  private spoken = false;
  private net:Valley;
  private called:(p:Peer)=>string;
  constructor(net:Valley, called:(p:Peer)=>string) {
    this.net = net;
    this.called = called;
    net.onHello = () => {
      for (const p of net.peers.values()) if (p.title) this.met.set(p.title, performance.now());
      this.introduce();
    };
    net.onJoined = (id) => this.expect(id, 6);
    net.onSaid = (from, sealed) => void this.hear(from, sealed);
    if (globalThis.crypto?.subtle) seal().then((s) => { this.seal = s; this.introduce(); }, () => { /* no talk, the rest works */ });
  }
  get ready() { return !!this.seal && this.net.reach>0; }
  introduce() {
    if (this.ready) this.net.post(['me', this.me.name, this.me.flag, this.seal!.key]);
  }
  rename(p:Profile) {
    const next = { name:tidy(p.name, longestName), flag:p.flag };
    if (next.name===this.me.name && next.flag===this.me.flag) return;
    if (next.name && next.name!==this.me.name) sayOnce('name_chosen');
    this.me = next;
    try { localStorage.setItem('me', JSON.stringify(this.me)); } catch { /* session only */ }
    this.introduce();
  }
  /** The whole group around: everybody who would hear. */
  near():Peer[] {
    const own = this.net.own;
    if (!this.ready || own?.[9]!==today) return [];
    const far = (p:Peer) => Math.hypot(p.row[1]-own[1], p.row[2]-own[2], p.row[3]-own[3]);
    return [...this.net.peers.values()].filter((p) => p.key && p.row[9]===today && !this.muted.has(p.id) && far(p)<=this.net.reach);
  }
  /** False when nobody is near or it is too often: the words stay in the field. */
  async say(raw:string, now = performance.now()):Promise<boolean> {
    const text = tidy(raw, longest), to = this.near(), from = this.net.id;
    this.times = this.times.filter((t) => now-t<span);
    if (!text || !to.length || from===undefined || this.times.length>=often) return false;
    this.times.push(now);
    const letters = await Promise.all(to.map(async (p) => [p.id, await this.seal!.close(p.key!, from, p.id, text)]));
    if (this.net.id!==from || !this.net.post(['say', letters])) return false; // (the connection was made anew meanwhile)
    count('chat_sent', { placement:this.spoken ? 'answer' : 'opening' }, { listeners:to.length }); // (that a line was said, never the line)
    this.keep({ from, ends:to.map((p) => p.id), who:'', text, at:now, read:now });
    return true;
  }
  private expect(id:number, looks:number) {
    setTimeout(() => {
      if (looks>1 && this.net.peers.get(id)?.key===undefined && this.net.peers.has(id)) this.expect(id, looks-1);
      else this.greet(id);
    }, greet);
  }
  private greet(id:number, now = performance.now()) {
    const p = this.net.peers.get(id);
    if (!p) return;
    const last = p.title ? this.met.get(p.title) : undefined;
    if (p.title) this.met.set(p.title, now);
    if (last===undefined || now-last>again) this.keep({ from:id, ends:[id], who:this.called(p), text:'', at:now, came:true });
  }
  /** The window is open before him: what is in it counts as read. */
  see(now:number) {
    this.unread = 0;
    for (const l of this.lines) l.read ??= now;
  }
  private still(l:Line) {
    const own = this.net.own;
    return l.ends.some((id) => {
      const p = this.net.peers.get(id);
      if (!p || l.came) return !!p;
      return !!own && p.row[9]===own[9] && Math.hypot(p.row[1]-own[1], p.row[2]-own[2], p.row[3]-own[3])<=this.net.reach*apart;
    });
  }
  /** A read line goes after a minute, or once those who shared it have parted; unread ones wait an hour at most. */
  forget(now:number) {
    const stays = (l:Line) => now-l.at<=hour && (l.read===undefined || now-l.read<=goodbye || (now-l.read<=minute && this.still(l)));
    if (!this.lines.every(stays)) this.lines = this.lines.filter(stays);
  }
  mute(id:number) {
    count('person_muted');
    this.muted.add(id);
    this.lines = this.lines.filter((l) => l.from!==id);
    const p = this.net.peers.get(id);
    if (p) p.said = undefined;
  }
  private async hear(from:number, sealed:string) {
    const p = this.net.peers.get(from), own = this.net.id;
    if (!p?.key || !this.seal || own===undefined || this.muted.has(from)) return;
    let text:string;
    try { text = tidy(await this.seal.open(p.key, from, own, sealed), longest); } catch { return; }
    if (!text || this.muted.has(from)) return;
    this.spoken = true;
    sayOnce('chat_heard');
    p.said = { text, until:performance.now()+shown };
    this.keep({ from, ends:[from], who:this.called(p), text, at:performance.now() });
    this.unread++;
  }
  private keep(l:Line) {
    this.lines = [...this.lines, l].slice(-kept);
    if (l.who) this.news = [...this.news, l].slice(-kept);
  }
}
