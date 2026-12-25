// The hour of the day: the door that shows it, and behind it a slider, the day's good hours and a day that runs by itself
// (src/sky/hours.ts moves the sun, the moon and the sky).
import { button, put } from './menu.ts';
import { evening } from './sky/solar.ts';
import { setHour } from './sky/hours.ts';
import { T } from './text.ts';

const text = (h: number): string => `${Math.floor(h) % 24}:${String(Math.floor((h % 1) * 60 + 1e-6)).padStart(2, '0')}`;
/** A mid-July day here (local time). */
const HOURS: Record<keyof typeof T.hours, number> = { night: 1, dawn: 5.5, noon: 13.3, gold: evening.hour, sunset: 21.2, dusk: 21.9 };
/** Hours of the running day in a second. */
const PACE = 0.4;

export function createClock(box: HTMLElement, door: HTMLElement, chosen: (hour: number) => void): void {
  put(box, 'h2', T.hour);
  const slider = put(box, 'input'), start = Number(new URLSearchParams(location.search).get('hour') ?? NaN);
  Object.assign(slider, { type: 'range', min: '0', max: '24', step: '0.05', value: String(Number.isFinite(start) ? start : evening.hour) });
  slider.setAttribute('aria-label', T.hour);
  door.textContent = text(Number(slider.value));
  door.title = T.hour;
  let hour = Number(slider.value), running = false, last = 0;
  const lay = (h: number): void => {
    hour = h;
    setHour(h);
    slider.value = String(h);
    door.textContent = text(h);
    slider.setAttribute('aria-valuetext', text(h));
  };
  const keep = (): void => {
    const url = new URL(location.href);
    url.searchParams.set('hour', String(+hour.toFixed(2)));
    history.replaceState(null, '', url); // (a link shows the hour its sender saw)
    chosen(hour);
  };
  const row = put(box, 'div', '', 'row');
  const tick = (now: number): void => {
    if (!running) return;
    lay((hour + Math.min(0.1, (now - last) / 1000) * PACE) % 24);
    last = now;
    requestAnimationFrame(tick);
  };
  const run = (on: boolean): void => {
    if (on === running) return;
    running = on;
    day.textContent = on ? T.pause : T.day;
    day.setAttribute('aria-pressed', String(on));
    last = performance.now();
    if (on) requestAnimationFrame(tick);
    else keep();
  };
  const day = button(row, T.day, () => run(!running));
  day.setAttribute('aria-pressed', 'false');
  for (const [k, h] of Object.entries(HOURS)) button(row, T.hours[k as keyof typeof HOURS], () => (run(false), lay(h), keep()));
  slider.addEventListener('input', () => (run(false), lay(Number(slider.value))));
  slider.addEventListener('change', () => (slider.blur(), keep())); // (the arrows walk again)
  put(box, 'small', T.hourNote);
}
