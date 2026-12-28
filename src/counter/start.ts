// A start that shows no valley was silence: on 27 Dec 2026 the page was opened on 14 phones and shown on 4, and nothing said why.
import { startMarks } from '../marks.ts';
import { browserOf } from './browser.ts';
import { sayOnce } from './say.ts';
import { russianClock } from '../slow/clock.ts';

const here = () => ({ seconds: Math.round(performance.now() / 100) / 10 });
let over = false;
/** The start has ended by itself and is told of elsewhere: the page's own reload is nobody's leaving. */
export const ended = (): void => void (over = true);
/** In what the page was opened, before anything is loaded: whether WebGPU is there (`absent`: the browser has none; `no_adapter`: it has, and gives no card). */
export function opened(adapter: Promise<GPUAdapter | null> | undefined): void {
  const tell = (webgpu: 'on' | 'absent' | 'no_adapter'): void =>
    sayOnce('forest_opened', { placement: webgpu, browser: browserOf(navigator.userAgent), clock: russianClock() ? 'russia' : 'other', site: location.hostname }, { cores: navigator.hardwareConcurrency || 0, pixel_ratio: devicePixelRatio });
  if (!adapter) return tell('absent');
  adapter.then((a) => tell(a ? 'on' : 'no_adapter'), () => tell('no_adapter'));
}
/** The page said that it cannot show the valley: `why` is one of a few words, never the error's text. */
export function refused(why: 'no_webgpu' | 'too_heavy' | 'failed'): void {
  ended();
  sayOnce('forest_refused', { placement: why }, here());
}
/** Whoever looks away before the first picture has left at that stage (he may come back: then forest_loaded follows). */
export function watchStart(ready: () => boolean): void {
  const left = (): void => {
    if (over || ready()) return;
    sayOnce('forest_left', { placement: Object.keys(startMarks).at(-1) ?? 'script' }, here());
  };
  // (in the capture phase of the window: the counter sends what it has at the same event, and this has to be in it)
  addEventListener('visibilitychange', () => { if (document.hidden) left(); }, true);
  addEventListener('pagehide', left, true);
}
