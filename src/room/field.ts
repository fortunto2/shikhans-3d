import type { FlyControls } from '../controls.ts';
import { put } from '../menu.ts';

/** A field to write in: what is typed never walks, waves or builds. */
export function field(into:HTMLElement, name:string, most:number, c:FlyControls, escape:()=>void) {
  const e = put(into, 'input');
  e.type = 'text';
  e.maxLength = most;
  e.autocomplete = 'off';
  e.setAttribute('aria-label', name);
  e.addEventListener('focus', () => c.keys.clear()); // (a key held on the way here is let go inside the field, and nobody else hears it)
  for (const kind of ['keydown', 'keyup'] as const) e.addEventListener(kind, (k) => {
    k.stopPropagation();
    if (kind==='keydown' && k.code==='Escape') escape();
  });
  return e;
}
