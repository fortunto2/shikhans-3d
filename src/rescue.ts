// The browser may end the graphics process under a page (an iPhone does, for memory or for a frame that took too long). Nothing
// is drawn from then on and nothing says so: the page stood still for good, and its owner thought the campfire had hung the phone (26 Dec 2026).
// So the page loads itself again, at the same place, lighter; after the second time within ten minutes it says so instead.
import { say } from './counter/say.ts';
import { ended } from './counter/start.ts';
import { fell, recoveryPrefix } from './phone-guard.ts';

const KEY = recoveryPrefix + 'rescued', AGAIN = 600000, MOST = 2;
let keep: () => void = () => {}, gone = false;
/** What puts the visitor's place aside for the next start (src/page.ts). */
export const onRescue = (save: () => void): void => void (keep = save);

function times(): number[] | undefined {
  try {
    return (JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as number[]).filter((t) => Date.now() - t < AGAIN);
  } catch {
    return undefined;
  }
}

/** The graphics process is gone: `why` goes to the counter. `giveUp` shows the way out when loading again has not helped. */
export function rescue(why: string, giveUp: () => void): void {
  if (gone) return;
  gone = true;
  ended();
  const before = times();
  say('forest_gpu_lost', { placement: why, again: String(before?.length ?? 0) });
  // Hold saves locally even if the session counter is unavailable or exhausted.
  keep();
  if (!before || before.length >= MOST) return giveUp();
  try {
    const record = JSON.stringify([...before, Date.now()]);
    sessionStorage.setItem(KEY, record);
    if (sessionStorage.getItem(KEY) !== record) throw Error('Retry not saved');
  } catch { return giveUp(); }
  fell('gpu');
  setTimeout(() => location.reload(), 300); // (the counter's message first)
}

/** Whether the graphics process is really gone: Safari calls a killed one "destroyed", goes on taking orders, and hands out memory of 0 bytes. */
function dead(device: GPUDevice): boolean {
  try {
    const probe = device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST, mappedAtCreation: true });
    const given = probe.getMappedRange().byteLength;
    probe.destroy();
    return given !== 16;
  } catch {
    return true;
  }
}

/**
 * Tells of a device that goes while the world is still being built, when no frame asks for it: Safari ended the graphics process eight
 * seconds into a start on an iPhone (26 Dec 2026) and the page stood at its loading bar (forest/losttest.py <address> 1.4).
 * Returns what ends the asking.
 */
export function watchDevice(device: GPUDevice, lost: (why: string) => void): () => void {
  void device.lost.then((i) => { if (i.reason !== 'destroyed' || dead(device)) lost('device'); });
  const asking = setInterval(() => {
    if (!dead(device)) return;
    clearInterval(asking);
    lost('start');
  }, 1000);
  return () => clearInterval(asking);
}
