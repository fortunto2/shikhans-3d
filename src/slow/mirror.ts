// The way to the copy on a Russian hosting, 3dstr.ru: offered while the valley loads, since foreign networks are slowed down in Russia.
import { ended } from '../counter/start.ts';
import { sayOnce } from '../counter/say.ts';
import { russianClock } from './clock.ts';

export const MIRROR = 'https://3dstr.ru';

/** Shows the line with the link; `false` takes it away, where another server would change nothing (no WebGPU, too little memory). */
export function offerMirror(on: boolean): void {
  const line = document.querySelector<HTMLElement>('[data-mirror]');
  if (!line) return; // (the game starts the same engine on a page of its own, without the line)
  line.hidden = !on || !russianClock() || location.origin === MIRROR || location.hostname === '127.0.0.1'; // (127.0.0.1: the program for a computer, nothing to wait for)
  if (line.hidden) return;
  const link = line.querySelector('a')!;
  link.href = MIRROR+'/next/'+location.search;
  link.onclick = () => { ended(); sayOnce('mirror_opened', { placement:'valley' }); };
  sayOnce('mirror_offered', { placement:'valley' });
}
