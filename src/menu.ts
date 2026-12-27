// The panel under the picture, laid out as on the flight page (/fly/): a row of ways to move, and three doors of which one is open
// at a time: where to, what hour, settings. The cross (or H) folds it all away for a clean picture.
import { T } from './text.ts';

const $ = (id: string): HTMLElement => document.getElementById(id)!;

export function button(into: HTMLElement, text: string, on: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.addEventListener('click', () => (on(), b.blur())); // (or Space would press it again)
  into.append(b);
  return b;
}
export function put<K extends keyof HTMLElementTagNameMap>(into: HTMLElement, tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = cls;
  into.append(e);
  return e;
}
/** One of several, side by side. Returns what marks the chosen one. */
export function choice<V extends string>(into: HTMLElement, name: string, items: readonly (readonly [V, string])[], on: (v: V) => void): (v: V | null) => void {
  put(into, 'h2', name);
  const row = put(into, 'div', '', 'seg');
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', name);
  const all = items.map(([v, text]) => [v, button(row, text, () => on(v))] as const);
  return (v) => { for (const [k, b] of all) b.setAttribute('aria-pressed', String(k === v)); };
}

const DOORS = { p_room: 'b_room', p_go: 'b_places', p_hour: 'b_hour', p_set: 'b_set' } as const;
export type Door = keyof typeof DOORS;
export interface Menu { open(door: Door | null): void; fold(on?: boolean): void; readonly folded: boolean }

export function createMenu(): Menu {
  const room = put($('ui'),'div','','pop');
  room.id = 'p_room';
  $('line').before(room);
  const people = put($('top'),'button',T.people);
  people.id = 'b_room';
  people.type = 'button';
  const open = (door: Door | null): void => {
    for (const k of Object.keys(DOORS) as Door[]) {
      $(k).hidden = k !== door;
      $(DOORS[k]).setAttribute('aria-expanded', String(k === door));
    }
    document.body.classList.toggle('choosing', door !== null);
  };
  const fold = (on = !document.body.classList.contains('folded')): void => {
    open(null);
    document.body.classList.toggle('folded', on);
  };
  for (const k of Object.keys(DOORS) as Door[]) {
    const b = $(DOORS[k]);
    b.addEventListener('click', () => (open($(k).hidden ? k : null), b.blur()));
  }
  open(null);
  const build=()=>{ open(null); window.dispatchEvent(new Event('hill-build')); };
  button($('p_go'), T.buildHill,build);
  addEventListener('keydown',e=>{
    if(e.code==='KeyB' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey &&
      !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) build();
  });
  $('b_set').textContent = T.settings;
  $('b_hide').title = T.hide;
  $('b_hide').setAttribute('aria-label', T.hide);
  $('b_hide').addEventListener('click', () => fold(true));
  $('b_menu').textContent = T.menu;
  $('b_menu').addEventListener('click', () => fold(false));
  document.querySelector('canvas')?.addEventListener('pointerdown', () => open(null));
  addEventListener('keydown', (e) => { if (e.code === 'Escape') open(null); });
  return { open, fold, get folded() { return document.body.classList.contains('folded'); } };
}
