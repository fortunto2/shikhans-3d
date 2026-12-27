// A phone that runs out of memory kills the page without a word, and Safari loads it again, to die at the same place. So a start leaves a
// trace with the stage it has reached; a trace found by the next start is a fall: the counter learns the stage, and the start gets lighter.
// Imported first by main.ts: the modules after it read the lighter numbers from the address.
import { touch } from './crew.ts';
import { onMark } from './marks.ts';

// A failed game start must not lower the next walk's graphics.
export const recoveryPrefix = globalThis.document?.documentElement?.dataset?.chapter === 'hold' ? 'toratau.hold.' : 'toratau.';
const KEY = recoveryPrefix + 'start', BUILD = import.meta.url.replace(/.*\//, '').replace(/\?.*/, ''); // (a new build starts anew)
/** What a start asks for after 1 and 2 falls (an address that names a number keeps it). After the third the ordinary page is offered. */
const LIGHTER: Record<string, string>[] = [{ trees: '250000', grass: '0.3', outpr: '1.5' }, { trees: '120000', grass: '0', outpr: '1', rays: '0' }];
/** `stage`: empty once a start has got through. */
type Trace = { stage: string; falls: number; build: string };

let held = false;
function lastTrace(): Trace | null {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Trace | null;
    return t?.build === BUILD ? t : null;
  } catch {
    return null;
  }
}
function leave(stage: string): void {
  if (held) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ stage, falls: Math.min(falls, LIGHTER.length), build: BUILD } satisfies Trace));
  } catch { /* (a private window keeps nothing: every start is the first) */ }
}

const trace = touch ? lastTrace() : null;
/** Starts that died in a row on this phone (0 on a desktop). */
export const falls = (trace?.falls ?? 0) + (trace?.stage ? 1 : 0);
/** The stage the last start died at, or empty. */
export const fellAt = trace?.stage ?? '';
export const tooHeavy = falls > LIGHTER.length;

/** Ends this start as a fall at `stage`, whatever the page's own end says after it (src/rescue.ts). */
export function fell(stage: string): void {
  if (!touch) return;
  leave(stage);
  held = true;
}

if (fellAt) (window as unknown as { sda?: (...a: unknown[]) => void }).sda?.('forest_crashed', { placement: fellAt, falls: String(falls) });
if (touch && tooHeavy) leave(''); // (asked again, the lightest start tries once more)
else if (touch) {
  const asked = location.search, light = LIGHTER[falls - 1];
  if (light) {
    const q = new URLSearchParams(asked);
    for (const [k, v] of Object.entries(light)) if (!q.has(k)) q.set(k, v);
    history.replaceState(history.state, '', `?${q}${location.hash}`);
  }
  let stage = 'script', over = false;
  const write = (): void => { if (!over) leave(document.hidden ? '' : stage); };
  write();
  onMark((name) => { stage = name; write(); });
  addEventListener('visibilitychange', write); // (a page in the background may be closed by the phone: no fall)
  addEventListener('pagehide', () => leave(''));
  const ready = setInterval(() => {
    if (!document.body.classList.contains('is-ready')) return;
    clearInterval(ready);
    stage = 'played';
    write();
    if (light) history.replaceState(history.state, '', `${location.pathname}${asked}${location.hash}`); // (a shared address asks for the whole valley)
    setTimeout(() => { leave(''); over = true; }, 60000);
  }, 500);
}
