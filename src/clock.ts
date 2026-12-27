// The hour of the day: the door that shows it, and behind it a slider, the day's good hours and a day that runs by itself
// (src/sky/hours.ts moves the sun, the moon and the sky).
import { setYear, yearNow, timeline, today } from './years/index.ts';
import { button, put } from './menu.ts';
import { evening } from './sky/solar.ts';
import { setHour } from './sky/hours.ts';
import { T } from './text.ts';
import { seen, type Sight } from './years/sights.ts';

const text = (h: number): string => `${Math.floor(h) % 24}:${String(Math.floor((h % 1) * 60 + 1e-6)).padStart(2, '0')}`;
/** A mid-July day here (local time). */
export const HOURS: Record<keyof typeof T.hours, number> = { night: 1, dawn: 5.5, noon: 13.3, gold: evening.hour, sunset: 21.2, dusk: 21.9 };
/** Hours of the running day in a second. */
const PACE = 0.4;

/** `line`: the panel's own strip, where the slider stands in sight (Rustam, 26 Dec 2026); `box`: behind the door, the named hours. */
export function createClock(line: HTMLElement, box: HTMLElement, door: HTMLElement, chosen: (hour: number) => void) {
  put(box, 'h2', T.hour);
  const now = put(line, 'output');
  const slider = put(line, 'input'), start = Number(new URLSearchParams(location.search).get('hour') ?? NaN);
  Object.assign(slider, { type: 'range', min: '0', max: '24', step: '0.05', value: String(Number.isFinite(start) ? start : evening.hour) });
  slider.setAttribute('aria-label', T.hour);
  door.textContent = now.textContent = text(Number(slider.value));
  door.title = T.hour;
  let hour = Number(slider.value), running = false, last = 0;
  const lay = (h: number): void => {
    hour = h;
    setHour(h);
    slider.value = String(h);
    door.textContent = now.textContent = text(h);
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
  return (h: number) => { run(false); lay(h); keep(); };
}

// A notch per reconstruction. Keep the slider responsive while a first
// request is in flight, including a drag back to the untouched landscape.
export function createYears(line:HTMLElement,box:HTMLElement,on:{open():void;year(year:number):void;see(name:Sight):()=>void}) {
  // (one width for every year: a label that grows pushes the track from under the finger, and the next move chose the reef)
  const label=put(line,'output');
  Object.assign(label.style,{minWidth:'7ch',fontVariantNumeric:'tabular-nums'});
  const slider=put(line,'input'),last=timeline.length-3, at=(i:number)=>timeline[i+2];
  Object.assign(slider,{type:'range',min:'-2',max:String(last),step:'1'});
  slider.setAttribute('aria-label',T.year);
  const reset=button(line,T.today,()=>choose(last));
  const fact=put(box,'small');
  fact.setAttribute('aria-live','polite');
  const ways=put(box,'div','','row');
  ways.setAttribute('role','group');
  ways.setAttribute('aria-label',T.look);
  ways.style.marginTop='10px';
  let index=last, coming:Promise<unknown>=Promise.resolve();
  function display(i:number) {
    index=i;
    const now=at(i)===today;
    slider.value=String(i);
    const title=i<0?T.ages[i+2]:String(at(i));
    slider.setAttribute('aria-valuetext',now?T.today:title);
    label.textContent=now?T.year:i<0?T.agesShort[i+2]:title;
    reset.setAttribute('aria-pressed',String(now));
    fact.textContent=(i<0?title+'. ':'')+T.years[i+2];
    ways.replaceChildren();
    // (the ground of that year first, then the way there: on a slow line one stood on today's relief)
    for(const name of seen[at(i)]??[])button(ways,T.sights[name][0],()=>{
      const go=on.see(name);
      void coming.then(()=>index===i && go());
    });
  }
  function keep(i:number) {
    const url=new URL(location.href);
    if(i===last)url.searchParams.delete('year');
    else url.searchParams.set('year',String(at(i)));
    history.replaceState(history.state,'',url);
  }
  function choose(i:number) {
    display(i);
    keep(i);
    coming=setYear(at(i)).catch(error=>{
      if(i!==index)return;
      display(timeline.indexOf(yearNow)-2);
      keep(index);
      fact.textContent=T.yearsError;
      console.warn('Historical survey',error);
    });
  }
  slider.addEventListener('input',()=>{on.open();choose(Number(slider.value));}); // (what is known of the year, and its places, stand above the strip)
  slider.addEventListener('change',()=>(slider.blur(),on.year(at(index))));
  const start=timeline.indexOf(Number(new URLSearchParams(location.search).get('year')))-2;
  if(start< -2 || start===last)display(last);
  else choose(start);
  const key = (code:string)=>choose(Math.min(last,Math.max(-2,index+(code==='BracketLeft'?-1:1))));
  return Object.assign(key, { async year(y: number) {
    choose(timeline.indexOf(y)-2);
    await coming;
    if (yearNow !== y) throw Error('Year change failed or was superseded.');
  }});
}
