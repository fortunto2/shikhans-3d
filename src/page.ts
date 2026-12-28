import { context, type Call } from './agent/bridge.ts';
import { ancient, reef, ice, selectedYear } from './years/index.ts';
import { board, flooding } from './sea/pilot.ts';
import { trackFloor } from './years/rail.ts';
import { bindYears } from './years/index.ts';
import { bindRoom, company } from './room/main.ts';
import { say } from './counter/say.ts';
import { onRescue } from './rescue.ts';
import { savePose, takePose } from './stood.ts';
import { falls } from './phone-guard.ts';
import { startMarks } from './marks.ts';
import type { Theme } from './theme.ts';
import { flightProbe } from './valley-flight.ts';
// The page over the picture: ways to move, places to go, the hour, settings (src/menu.ts); and our own counter (no cookies, no names).
import * as THREE from 'three/webgpu';
import type { FlyControls } from './controls.ts';
import type { Music } from './music.ts';
import { createCard } from './card.ts';
import { createClock, createYears } from './clock.ts';
import { button, createMenu, put } from './menu.ts';
import { sights } from './years/sights.ts';
import { createSettings, type Look } from './settings.ts';
import { EN, T } from './text.ts';
import { modes } from './ride/controller.ts';
import { SEED } from './seed.ts';
import { HILL_KEY, HILLS, type HillKey } from './hill.ts';
import { heightAt } from './valley.ts';
import { jump } from './jump.ts';

/** Places: x, z, metres over the ground, yaw (0 north, + west), pitch. */
type Spots = Partial<Record<keyof typeof T.spots, [number, number, number, number, number]>>;
const ON: Record<HillKey, Spots> = { toratau: {
  meadow: [HILLS.toratau.spawn.x, HILLS.toratau.spawn.z, 1.7, HILLS.toratau.spawn.yaw, 5], foot: [-330, 170, 1.7, -60, 10], ribs: [-60, 330, 25, 10, 8], top: [-60, 60, 1.7, -150, -8],
  edge: [1450, 1180, 1.7, 55, 5], wood: [1550, 1750, 1.7, 300, 5], river: [-3500, -150, 40, -95, -6], air: [-3300, 1700, 170, -62, -5],
}, kushtau: {
  shore: [HILLS.kushtau.spawn.x, HILLS.kushtau.spawn.z, 1.7, HILLS.kushtau.spawn.yaw, 5], slope: [-500, 1000, 20, -40, 2], top: [-78, 2, 1.7, 90, -4], air: [-2600, 1500, 350, -60, -12],
}, shakhtau: {
  lake: sights.lake[1], pit: [300, 300, 60, 25, -14], field: [-596, -1204, 1.7, -139, 2], air: [-1500, 1300, 350, -50, -16],
}, yuraktau: {
  meadow: [HILLS.yuraktau.spawn.x, HILLS.yuraktau.spawn.z, 1.7, HILLS.yuraktau.spawn.yaw, 5], top: [-2, -12, 1.7, 90, -6], air: [-1200, 900, 220, -50, -14],
} };

type Numbers = Record<string, number>;

export function createPage({ ready: isReady, count, summit, controls, music, theme, touch, harness, look, quality, steps }: { ready(): boolean; count: number; summit(key: HillKey): void; controls: FlyControls; music: Music; theme: Theme; touch: boolean; harness: boolean; look: Look; quality: () => Numbers; steps: () => Numbers }): void {
  const $ = (id: string): HTMLElement => document.getElementById(id)!;
  const modesRow = $('modes'), places = $('places'), set = $('p_set'), tip = $('tip'), menu = createMenu();
  const go = (fly: boolean): void => {
    if(flooding()){board.on=false;return;}
    controls.settle();
    if (controls.rides?.leave(!fly)) {
      if (fly && controls.camera.position.y <= heightAt(controls.camera.position.x,controls.camera.position.z)+controls.eye+.1) controls.lift = 1.6;
      return;
    }
    if (fly === !controls.walking) return;
    if (fly) {
      controls.walking = false;
      controls.held = 0;
      controls.velocity.set(0, 14, 0);
      controls.lift = 1.6;
    } else {
      controls.camera.position.y = heightAt(controls.camera.position.x, controls.camera.position.z) + controls.eye;
      controls.velocity.set(0, 0, 0);
      controls.vy = 0;
      controls.walking = true;
    }
  };
  const walk = button(modesRow, T.walk, () => go(false)), fly = button(modesRow, T.fly, () => go(true));
  const rides = controls.rides;
  const hint = (text: string, ms: number): void => {
    tip.textContent = text;
    tip.classList.remove('gone');
    clearTimeout(hide);
    hide = window.setTimeout(() => tip.classList.add('gone'), ms);
  };
  const buttons = rides ? modes.map(mode => button(modesRow,T.modes[mode],() => {
    menu.open(null);
    if(ancient()){
      board.on=flooding() && mode==='sup';
      if(flooding())hint((touch?T.guidanceTouch:T.guidance)[board.on?'sup':'swim'],4500);
      return;
    }
    if (mode === 'akbuzat') { // (he is nobody's: the button calls him, one has to come near)
      if (rides.state?.mode === mode) return;
      const found = rides.loose.call();
      say('akbuzat_called', { placement: found ? 'found' : 'none' });
      if (!found) hint(T.akbuzat.none,4500); // (the beam over him says where: sign.ts)
      return;
    }
    rides.select(mode);
    hint((touch ? T.guidanceTouch : T.guidance)[mode], 4500);
  })) : [];
  const ground=controls.groundAt;
  if(ground)controls.groundAt=(x,z)=>Math.max(ground(x,z),trackFloor(x,z));
  selectedYear.add(year=>music.valley?.story?.(year===reef?'warm':year===ice?'bare':'free',year));
  bindYears(controls);
  const yearKey=createYears($('l_year'), $('clock'), {
    open: () => { if ($('p_hour').hidden) menu.open('p_hour'); },
    year: (year) => say('year_chosen', { placement: String(year) }),
    see: (name) => {
      const trip = ++trips; // (its ground may come late: by then one may have gone elsewhere)
      return () => {
        if (trip === trips && travel(sights[name][0], 'year_' + name, sights[name][1])) hint(T.sights[name][1], 12000);
      };
    },
  });
  const hour = createClock($('l_hour'), $('clock'), $('b_hour'), (h) => say('hour_chosen', { placement: String(Math.round(h) % 24) }));
  bindRoom(controls,menu);
  const autumn = createSettings(set, look, (what) => say('setting_changed', { placement: what }));
  const card = createCard(touch, EN);
  put(set, 'h2', T.more);
  const row = put(set, 'div', '', 'row'), sound = button(row, T.sound, () => (music.on = !music.on));
  const tune = button(row, T.theme, () => (theme.on = !theme.on, tune.setAttribute('aria-pressed', String(theme.on))));
  tune.setAttribute('aria-pressed', String(theme.on));
  const stats = button(row, T.stats, () => stats.setAttribute('aria-pressed', String(document.body.classList.toggle('stats'))));
  stats.setAttribute('aria-pressed', 'false');
  if ('requestFullscreen' in document.documentElement) button(row, T.full, () => controls.toggleFullscreen()); // (iPhone has none)
  button(row, T.slow, () => (menu.open(null), card.guide()));
  put(set, 'h2', T.control);
  put(set, 'small', touch ? T.tipTouch : `${T.tip} ${T.keys}`);
  const from = put(set, 'details');
  put(from, 'summary', T.sources);
  put(from, 'small', T.data);
  let swum = false;
  const show = (): void => {
    // (however one came to the sea: by the slider, a key or a link; behind an open panel nobody would read it)
    if (!swum && flooding() && document.body.classList.contains('is-ready') && !document.body.classList.contains('choosing')) {
      swum = true; hint((touch ? T.guidanceTouch : T.guidance).swim, 9000);
    }
    walk.hidden=flooding();
    fly.textContent=flooding()?T.swim:T.fly;
    buttons.forEach((b,i)=>{b.hidden=ancient() && !(modes[i]==='sup' && flooding());});
    walk.setAttribute('aria-pressed', String(!rides?.state && controls.walking));
    fly.setAttribute('aria-pressed', String(!board.on && !rides?.state && !controls.walking));
    buttons.forEach((b,i) => b.setAttribute('aria-pressed',String(board.on?modes[i]==='sup':rides?.state?.mode === modes[i])));
    sound.setAttribute('aria-pressed', String(music.on));
  };
  if (rides) rides.onNote = (note) => hint(note === 'caught' ? `${T.akbuzat.caught} ${(touch ? T.guidanceTouch : T.guidance).akbuzat}` : T.akbuzat[note], note === 'caught' ? 9000 : 6000);
  if (rides) rides.onChange = () => {
    if (!rides.state) tip.classList.add('gone');
    show();
  };
  show();
  /** What he moves by. */
  const way = (): string => rides?.state?.mode ?? (board.on ? 'sup' : controls.walking ? 'walk' : flooding() ? 'swim' : 'fly');
  let ridden: string | undefined;
  /** A ride he has got on, however he came to it: the button, a key, Akbuzat caught. */
  const riding = (): void => {
    const mode = rides?.state?.mode;
    if (mode && mode !== ridden) say('mode_switched', { placement: mode });
    ridden = mode;
  };
  if (!harness) setInterval(() => { show(); riding(); }, 250);
  let selected = HILL_KEY, jumping = false, trips = 0;
  const tabs = new Map<HillKey, HTMLButtonElement>(), spots: HTMLButtonElement[] = [];
  function travel(key: HillKey, name: string, [x, z, up, yaw, pitch]: NonNullable<Spots['top']>): boolean {
    if (jumping) return false;
    jumping = true;
    trips++;
    clearTimeout(hide);
    tip.classList.add('gone'); // (the line about the last place)
    menu.open(null);
    rides?.leave(false);
    x += HILLS[key].at[0] - HILLS[HILL_KEY].at[0];
    z += HILLS[key].at[1] - HILLS[HILL_KEY].at[1];
    void jump(controls.dom as HTMLCanvasElement, () => {
      controls.leap();
      controls.camera.position.set(x, heightAt(x, z) + up, z);
      controls.yaw = THREE.MathUtils.degToRad(yaw);
      controls.pitch = THREE.MathUtils.degToRad(pitch);
      controls.velocity.set(0, 0, 0);
      controls.vy = controls.held = controls.lift = 0;
      controls.walking = up < 3;
      return { x, z };
    }).finally(() => (jumping = false));
    at(key);
    say('place_visited', { placement: name });
    return true;
  }
  /** ... and what is known, or told, about it. */
  function visit(key: HillKey, spot: string, pose: NonNullable<Spots['top']>, name = spot) {
    const tale = (T.tales[key] as Record<string, string>)[spot];
    if (travel(key, name, pose) && tale && !ancient()) hint(tale, 12000); // (the tales are of today's hills)
  }
  /** The hill one is at: its places in the list, its name on the button, in the title and in the address. */
  function at(key: HillKey) {
    selected = key;
    summit(key);
    const url = new URL(location.href);
    url.searchParams.set('hill', key);
    history.replaceState(history.state, '', url);
    document.title = T.title[key];
    refresh();
  }
  /** The nearest hill, and where one is from its middle. */
  const nearest = (): { key: HillKey; x: number; z: number } => {
    const p = controls.camera.position, from = (key: HillKey) => ({ key, x: p.x + HILLS[HILL_KEY].at[0] - HILLS[key].at[0], z: p.z + HILLS[HILL_KEY].at[1] - HILLS[key].at[1] });
    return [...tabs.keys()].map(from).reduce((a, b) => (Math.hypot(a.x, a.z) <= Math.hypot(b.x, b.z) ? a : b));
  };
  function refresh() {
    $('b_places').textContent = T.hills[selected];
    for (const [k, b] of tabs) {
      if (k === selected) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    for (const b of spots.splice(0)) b.remove();
    const key = selected;
    for (const [name, pose] of Object.entries(ON[key])) {
      const b = button(places, T.spots[name as keyof Spots], () => visit(key, name, pose));
      spots.push(b);
      tabs.get('yuraktau')!.after(...spots);
    }
  }
  for (const key of Object.keys(HILLS) as HillKey[]) {
    const b = button(places, T.hills[key], () => visit(key, ...Object.entries(ON[key])[0], key));
    b.className = 'hill';
    tabs.set(key, b);
  }
  refresh();
  if (!harness) {
    const ctx = context(document, navigator);
    const load = () => import('./agent/tools.ts').then(({createTools}) => createTools(controls, {
      ready: () => isReady() && !jumping, hill: () => nearest().key, year: yearKey.year, hour, autumn,
    }, count, ctx));
    let pending: ReturnType<typeof load> | undefined;
    const names = ['valley_state','valley_places','camera_set','camera_fly','film_record','world_set','ride_start','ride_stop'];
    const valley: Record<string,Call> = Object.fromEntries(names.map(name => [name, async (input?: unknown) =>
      (await (pending ??= load()))[name](input)]));
    Object.assign(window,{valley});
    if (ctx?.registerTool) void (pending = load()).catch(error => console.warn('Valley tools',error));
  }
  // the same place in another world: the seed goes into the address, so a link shows what its sender saw
  const world = $('world');
  put(world, 'h2', `${T.world} № ${SEED}`);
  const stay = (): void => {
    const c = controls, p = c.camera.position;
    c.settle();
    savePose([p.x + HILLS[HILL_KEY].at[0] - HILLS[selected].at[0], p.y, p.z + HILLS[HILL_KEY].at[1] - HILLS[selected].at[1], c.yaw, c.pitch, c.walking]);
  };
  onRescue(() => {
    stay();
    // (what took the graphics process down is not where the next start begins)
    const url = new URL(location.href);
    if (ancient()) url.searchParams.delete('year');
    history.replaceState(history.state, '', url);
  });
  button(world, T.anew, () => {
    const url = new URL(location.href);
    stay();
    url.searchParams.set('seed', String(1 + Math.floor(Math.random() * 9999)));
    say('world_grown', { placement: touch ? 'phone' : 'desktop' });
    location.assign(url);
  });
  const stood = takePose();
  if (stood && !harness) {
    const [x, y, z, yaw, pitch, walking] = stood;
    controls.camera.position.set(x, y, z);
    Object.assign(controls, { yaw, pitch, walking });
  }
  const note = put(world, 'p', `${T.note} ${SEED}. `), made = document.createElement('a');
  made.href = 'credits.txt';
  made.textContent = T.credits;
  note.append(made);
  tip.textContent = touch ? T.tipTouch : T.tip;
  let hide = 0;
  const gone = (): void => { if (rides?.state) return; clearTimeout(hide); hide = window.setTimeout(() => tip.classList.add('gone'), touch ? 2500 : 9000); };
  addEventListener('keydown', gone, { once: true });
  addEventListener('pointerdown', gone, { once: true });
  controls.onKey = (code, e) => {
    if (e.ctrlKey || e.metaKey) return;
    if (code === 'BracketLeft' || code === 'BracketRight') { e.preventDefault(); yearKey(code); }
    else if (code === 'Digit1') go(false);
    else if (code === 'Digit2') go(true);
    else if (/^Digit[3-7]$/.test(code)) buttons[Number(code.slice(-1))-3]?.click();
    else if (code === 'KeyM') music.on = !music.on;
    else if (code === 'KeyN') stats.click();
    else if (code === 'KeyH') menu.fold();
  };
  if (harness) {
    const end = Number(new URLSearchParams(location.search).get('valleyFlight'));
    if (end > 0) flightProbe(end);
    return;
  }
  // one event for every 30 seconds in which a hand moved something
  let seen = 0, last = 0;
  for (const e of ['keydown', 'pointerdown', 'pointermove']) addEventListener(e, () => (seen = performance.now()), { passive: true });
  setInterval(() => {
    const now = performance.now(), here = nearest();
    if (here.key !== selected && !jumping && $('p_go').hidden) at(here.key);
    if (document.hidden || !document.body.classList.contains('is-ready') || !seen || now - seen > 60000) return void ((last = now), card.frameMs());
    if (now - (last ||= now) < 30000) return;
    last = now;
    say('forest_played', { placement: way(), cell: `${Math.round(here.x / 500)},${Math.round(here.z / 500)}`, hill: here.key }, { seconds: 30, ...company(controls), frame_ms: card.frameMs(), ...(startMarks.grass_at ? { grass_at: startMarks.grass_at } : {}), ...quality() });
  }, 2000);
  const ready = setInterval(() => {
    if (!document.body.classList.contains('is-ready')) return;
    clearInterval(ready);
    say('forest_loaded', { placement: touch ? (falls ? 'phone_lite' : 'phone') : 'desktop', card: card.maker, hill: HILL_KEY, site: location.hostname }, { load_seconds: +(performance.now() / 1000).toFixed(1), ...steps() });
  }, 200);
}
