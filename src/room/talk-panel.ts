import type { FlyControls } from '../controls.ts';
import { button, put, type Menu } from '../menu.ts';
import { T } from '../text.ts';
import { face, flag } from './flag.ts';
import { names } from './names.ts';
import { longest, longestName, type Line, type Talk } from './talk.ts';
import type { Valley } from './wire.ts';

/** A field to write in: what is typed never walks, waves or builds. */
function field(into:HTMLElement, name:string, most:number, c:FlyControls, menu:Menu) {
  const e = put(into, 'input');
  e.type = 'text';
  e.maxLength = most;
  e.autocomplete = 'off';
  e.setAttribute('aria-label', name);
  e.addEventListener('focus', () => c.keys.clear()); // (a key held on the way here is let go inside the field, and nobody else hears it)
  for (const kind of ['keydown', 'keyup'] as const) e.addEventListener(kind, (k) => {
    k.stopPropagation();
    if (kind==='keydown' && k.code==='Escape') { e.blur(); menu.open(null); }
  });
  return e;
}

/** The name and the country one shows, and the talk of those near: two parts of the panel People. */
export function talkPanel(box:HTMLElement, c:FlyControls, menu:Menu, net:Valley, talk:Talk) {
  box.style.fontFamily = face;
  put(box, 'h2', T.myName);
  const name = field(box, T.myName, longestName, c, menu);
  name.value = talk.me.name;
  name.addEventListener('change', () => { talk.rename({ ...talk.me, name:name.value }); name.value = talk.me.name; });
  const land = button(box, '', () => talk.rename({ ...talk.me, flag:!talk.me.flag }));
  const part = put(box, 'div');
  const heading = put(part, 'h2'), log = put(part, 'div', '', 'said');
  log.setAttribute('role', 'log');
  const form = put(part, 'form', '', 'row'), words = field(form, T.say, longest, c, menu);
  words.placeholder = T.say;
  words.enterKeyHint = 'send';
  const send = put(form, 'button', T.send);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = words.value;
    void talk.say(text).then((sent) => {
      if (sent && words.value===text) words.value = '';
      if (!sent && text.trim() && talk.near().length) slow = performance.now()+4000;
    });
  });
  const note = put(part, 'p');
  let drawn:Line[] | null = null, slow = 0;
  function draw() {
    if (drawn===talk.lines) return;
    drawn = talk.lines;
    log.replaceChildren(...drawn.map((l) => {
      const line = document.createElement('div');
      put(line, 'b', l.who || T.you);
      put(line, 'span', l.text);
      if (l.who) {
        const x = button(line, '×', () => talk.mute(l.from));
        x.title = T.mute;
        x.setAttribute('aria-label', T.mute+': '+l.who);
      }
      return line;
    }));
    log.scrollTop = log.scrollHeight;
  }
  return {
    /** Enter in the open valley: straight to the words, when there is someone to hear them. */
    start() {
      if (!talk.near().length) return false;
      menu.open('p_room');
      words.focus();
      return true;
    },
    step() {
      const open = !box.hidden, near = open ? talk.near().length : 0;
      if (open) talk.unread = 0;
      name.placeholder = net.self===undefined ? '' : names[net.self];
      const own = flag(net.land);
      land.hidden = !own;
      land.textContent = T.myLand+own;
      land.setAttribute('aria-pressed', String(talk.me.flag));
      part.hidden = !talk.ready;
      if (!open || part.hidden) return;
      draw();
      heading.textContent = near ? T.hear+near : T.nobody;
      send.disabled = words.disabled = !near;
      note.textContent = performance.now()<slow ? T.slower : T.sealed(net.reach);
    },
  };
}
