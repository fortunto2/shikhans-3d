// Which graphics card the browser gave the page, how long its frames take, and the guide for a visitor whose picture stutters
// (./slow/slow.js, one for this page and the flight). The WebGL name of the card, since WebGPU's adapter info calls
// an integrated Radeon and a separate one the same. ?gpu= pretends.
import { SLOW } from './slow/slow.js';
import { T } from './text.ts';

let known: string | undefined;
const nameOf = (): string => (known ??= new URLSearchParams(location.search).get('gpu') ?? askName());
const askName = (): string => {
  const g = document.createElement('canvas').getContext('webgl'), e = g?.getExtension('WEBGL_debug_renderer_info');
  const name = g ? String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)) : '';
  g?.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
};
const kept = (name?: string): string | null => {
  try {
    if (name) localStorage.setItem('card', name);
    return localStorage.getItem('card');
  } catch {
    return null; // (no storage in a private window: the guide comes at every visit)
  }
};
/** A desktop's own graphics card or an Apple chip: auto quality starts near the top instead of climbing up from the last tier. */
export const strongCard = (): boolean => /apple|nvidia|geforce|radeon|\barc\b/i.test(nameOf()) && !SLOW.builtIn(nameOf());

/** Slower than this many ms a frame for three looks of 5 s in a row, the first 15 s apart: the guide opens by itself. */
const SLOW_MS = 50, LOOK = 5000;

export interface Card { maker: string; guide: () => void; frameMs: () => number }

/** The card's maker for the counter ('intel_built_in', 'nvidia', ...), the guide, and the mean frame since the last question (ms). */
export function createCard(touch: boolean, english: boolean): Card {
  const name = nameOf(), weak = !touch && SLOW.builtIn(name), box = document.getElementById('card')!;
  const guide = (): void => SLOW.show(box, { card: name, weak, touch, english, tip: T.slowTip, done: () => kept(name) });
  if (weak && SLOW.windows() && kept() !== name) guide();
  let frames = 0, since = performance.now(), look = since + 15000, seen = 0, slow = 0;
  const count = (now: number): void => {
    frames++;
    seen++;
    if (document.hidden) (look = now), (seen = 0);
    else if (now - look > LOOK) {
      slow = (now - look) / seen > SLOW_MS ? slow + 1 : 0;
      if (slow === 3 && box.hidden && kept() !== name) guide();
      (look = now), (seen = 0);
    } else if (now < look) seen = 0;
    requestAnimationFrame(count);
  };
  requestAnimationFrame(count);
  return {
    maker: (/nvidia|amd|radeon|intel|apple|adreno|mali/i.exec(name)?.[0] ?? 'other').toLowerCase() + (weak ? '_built_in' : ''),
    guide,
    frameMs: () => {
      const now = performance.now(), ms = (now - since) / Math.max(1, frames);
      (since = now), (frames = 0);
      return +ms.toFixed(1);
    },
  };
}
