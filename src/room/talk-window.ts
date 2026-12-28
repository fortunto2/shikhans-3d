import type { FlyControls } from '../controls.ts';
import { button, put, type Menu } from '../menu.ts';
import { T } from '../text.ts';
import { sayOnce } from '../counter/say.ts';
import { field } from './field.ts';
import { longest, type Line, type Talk } from './talk.ts';
import { called } from './names.ts';
import { today, type Peer, type Valley } from './wire.ts';

const stay = 7000;

/** The talk under the map: folded into a button, with notes that come and go by themselves, or a window beside which one walks on. */
export function talkWindow(side:HTMLElement, c:FlyControls, menu:Menu, net:Valley, talk:Talk, visit:(id:number)=>void) {
  const dock = put(side, 'div', '', 'talk');
  dock.hidden = true;
  const most = c.touchMode ? 1 : 3; // (on a phone the notes come down to the buttons)
  const door = button(dock, '', () => keep(true));
  const box = put(dock, 'section');
  box.setAttribute('aria-label', T.chat);
  const top = put(box, 'header'), heading = put(top, 'b');
  const shut = button(top, '–', () => keep(false));
  shut.title = T.foldChat;
  shut.setAttribute('aria-label', T.foldChat);
  const log = put(box, 'div', '', 'said');
  log.setAttribute('role', 'log');
  const join = button(box, '', () => { if (nearest) visit(nearest.id); });
  const form = put(box, 'form'), words = field(form, T.say, longest, c, () => words.blur());
  words.placeholder = T.say;
  words.enterKeyHint = 'send';
  const send = put(form, 'button', T.send), note = put(box, 'small');
  const notes = put(dock, 'div', '', 'notes');
  notes.setAttribute('role', 'status');
  const live:{ e:HTMLElement; until:number }[] = [];
  let drawn:Line[] | null = null, slow = 0, nearest:Peer | undefined;

  function show(on:boolean) {
    box.hidden = !on;
    door.hidden = on;
    if (!on) return;
    menu.open(null);
    draw();
    for (const n of live.splice(0)) n.e.remove();
  }
  /** Folded or open: as he left it. */
  function keep(on:boolean) {
    if (on) sayOnce('chat_opened', { placement:'pressed' });
    show(on);
    try { localStorage.setItem('chat', on ? '1' : '0'); } catch { /* session only */ }
  }
  let open = false;
  try { open = !c.touchMode && localStorage.getItem('chat')==='1'; } catch { /* private browser */ }
  show(open);
  if (open) sayOnce('chat_opened', { placement:'kept' }); // (left open at the last visit)
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = words.value;
    if (!text.trim()) return words.blur(); // (Enter opens the talk, an empty Enter gives the keys back to the walk)
    void talk.say(text).then((sent) => {
      if (sent && words.value===text) words.value = '';
      if (!sent && talk.near().length) slow = performance.now()+4000;
    });
  });
  /** One line, said or told, with what one can do about it. */
  function line(into:HTMLElement, l:Line) {
    const e = put(into, 'div', '', l.came ? 'came' : '');
    put(e, 'b', l.who || T.you);
    put(e, 'span', l.came ? T.came : l.text);
    if (l.came) button(e, T.visit, () => visit(l.from));
    return e;
  }
  function draw() {
    if (drawn===talk.lines) return;
    drawn = talk.lines;
    log.replaceChildren();
    for (const l of drawn) {
      const e = line(log, l);
      if (!l.who || l.came) continue;
      const x = button(e, '×', () => talk.mute(l.from));
      x.title = T.mute;
      x.setAttribute('aria-label', T.mute+': '+l.who);
    }
    log.scrollTop = log.scrollHeight;
  }
  return {
    /** Enter in the open valley: straight to the words. */
    start() {
      if (dock.hidden) return false;
      document.exitPointerLock?.();
      keep(true);
      words.focus();
      return true;
    },
    step(now:number) {
      talk.forget(now);
      dock.hidden = !talk.ready;
      for (const l of talk.news.splice(0)) if (box.hidden && !dock.hidden) {
        const e = line(notes, l);
        e.addEventListener('click', (k) => { if (!(k.target instanceof HTMLButtonElement)) keep(true); });
        live.push({ e, until:now+stay });
      }
      while (live.length && (live.length>most || live[0].until<now)) live.shift()!.e.remove();
      if (dock.hidden) return;
      const near = talk.near().length;
      door.textContent = T.chat+(talk.unread ? ' · '+T.fresh+talk.unread : near ? ' · '+T.beside+near : '');
      if (box.hidden) return;
      if (!document.hidden) talk.see(now);
      draw();
      const own = net.own, far = (p:Peer) => own ? Math.hypot(p.row[1]-own[1], p.row[2]-own[2]) : 0;
      nearest = near ? undefined : [...net.peers.values()].filter((p) => p.row[9]===today).sort((a, b) => far(a)-far(b))[0];
      heading.textContent = near ? T.hear+near : nearest ? T.nobody : T.nobodyAtAll;
      join.hidden = !nearest;
      if (nearest) join.textContent = T.visit+': '+called(nearest);
      form.hidden = !near && !words.value;
      send.disabled = !near;
      note.textContent = now<slow ? T.slower : T.sealed(net.reach);
    },
  };
}
