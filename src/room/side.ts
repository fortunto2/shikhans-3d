import type { FlyControls } from '../controls.ts';
import { put, type Menu } from '../menu.ts';
import { face } from './flag.ts';
import { map } from './map.ts';
import type { Talk } from './talk.ts';
import { talkWindow } from './talk-window.ts';
import type { Valley } from './wire.ts';

/** One column on the right: the map of the valley, the talk under it. */
export function side(c:FlyControls, menu:Menu, net:Valley, talk:Talk, visit:(id:number)=>void) {
  const column = put(document.body, 'aside');
  column.id = 'side';
  column.style.fontFamily = face;
  if (new URLSearchParams(location.search).has('harness')) column.style.display = 'none';
  const chart = map(column, c, net, visit), chat = talkWindow(column, c, menu, net, talk, visit);
  let next = 0;
  return {
    start:chat.start,
    hide() { column.hidden = true; },
    step(now:number) {
      column.hidden = false;
      if (now<next) return;
      next = now+80;
      chart.step();
      chat.step(now);
    },
  };
}
