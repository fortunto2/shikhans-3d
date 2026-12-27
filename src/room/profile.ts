import type { FlyControls } from '../controls.ts';
import { button, put, type Menu } from '../menu.ts';
import { T } from '../text.ts';
import { field } from './field.ts';
import { face, flag } from './flag.ts';
import { names } from './names.ts';
import { longestName, type Talk } from './talk.ts';
import type { Valley } from './wire.ts';

/** The name and the country one shows: a part of the panel People. */
export function profile(box:HTMLElement, c:FlyControls, menu:Menu, net:Valley, talk:Talk) {
  box.style.fontFamily = face;
  put(box, 'h2', T.myName);
  const name = field(box, T.myName, longestName, c, () => { name.blur(); menu.open(null); });
  name.value = talk.me.name;
  name.addEventListener('change', () => { talk.rename({ ...talk.me, name:name.value }); name.value = talk.me.name; });
  const land = button(box, '', () => talk.rename({ ...talk.me, flag:!talk.me.flag }));
  return () => {
    const own = flag(net.land);
    name.placeholder = net.self===undefined ? '' : names[net.self];
    land.hidden = !own;
    land.textContent = T.myLand+own;
    land.setAttribute('aria-pressed', String(talk.me.flag));
  };
}
