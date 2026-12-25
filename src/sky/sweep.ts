import { setHour } from './hours.ts';

/** Wall time between consecutive rendered frames. The helper drives frames
 * synchronously through renderFrame (including GPU completion). */
export function daySweep(seconds: number, note: (text: string) => void) {
  let start = -1, last = 0, worst = 0, at = 0, count = 0, over = 0;
  return () => {
    if (!(seconds > 0 && Number.isFinite(seconds))) return false;
    const now = performance.now();
    if (start < 0) start = now;
    else {
      const ms = now - last;
      if (ms > 40) over++;
      if (ms > worst) { worst = ms; at = last - start; }
      count++;
    }
    last = now;
    const fraction = Math.min(1, (now - start) / (seconds * 1000));
    setHour(24 * fraction);
    if (fraction < 1) return true;
    const report = `runday ${seconds}s worst ${worst.toFixed(1)} ms at ${Math.round(at)} ms, ${over}/${count} over 40 ms`;
    note(report);
    console.warn(report);
    seconds = 0;
    return false;
  };
}
