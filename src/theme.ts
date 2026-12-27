// The theme (Rustam's own, kubyz; the same as on the flight page): it plays once, then leaves the place to its own sounds for a while and comes back.
// A quest brings a piece of its own: theme.play('name') takes public/audio/<name>.m4a, fades the old one out, and theme.play() returns to the valley's.
// Fetched when it first plays, after the first touch or key; its own switch beside the sounds', remembered in this browser.
import { versioned } from './grab.ts';
import type { Music } from './music.ts';

const STORE = 'toratau.theme', LEVEL = 0.42, FADE = 2.5, REST = 150; // (volume, s, s of the valley alone between two rounds)
export interface Theme {
  on: boolean;
  play(name?: string): void;
}

export function createTheme(params: URLSearchParams, harness: boolean, sounds: Music): Theme {
  const keep = (v?: string): string | null => {
    try {
      if (v !== undefined) localStorage.setItem(STORE, v);
      return localStorage.getItem(STORE);
    } catch {
      return null; // (a private window: not remembered)
    }
  };
  let on = harness ? params.get('theme') === '1' : params.get('theme') !== '0' && keep() !== '0';
  if (sounds.valley) {
    const valley = sounds.valley;
    let name = 'theme';
    const sync = () => valley.theme(on ? name : '');
    sync();
    return {
      get on() { return on; },
      set on(v) { on = v; keep(v ? '1' : '0'); sync(); },
      play(piece = 'theme') { name = piece; sync(); },
    };
  }
  let piece = 'theme', audio: HTMLAudioElement | null = null, level = 0, begun = false, rest = 0, timer = 0;
  const wanted = () => (on && sounds.on && begun && !document.hidden ? LEVEL : 0);
  /** `a` is done; the next round waits `s` seconds. (Not a piece that another has taken the place of: it cut that one off.) */
  const over = (a: HTMLAudioElement, s: number): void => {
    if (audio === a) (audio = null), (rest = performance.now() + s * 1000);
  };
  const step = (): void => {
    // (the piece itself stops dead on a held note: its last seconds go down by hand)
    let ending = audio !== null && audio.duration - audio.currentTime < FADE + 0.5;
    if (audio && ending && (audio.paused || wanted() === 0)) { // (put away in those seconds it never says it has ended)
      audio.pause();
      over(audio, REST);
      ending = false;
    }
    const want = ending ? 0 : wanted(), d = (LEVEL * 0.1) / FADE;
    if (want > 0 && !audio && performance.now() > rest) {
      const a = (audio = new Audio(versioned(`audio/${piece}.m4a`)));
      a.volume = level = 0;
      a.onended = () => over(a, REST);
      a.play().catch(() => over(a, 5));
    }
    if (audio) {
      if (want > 0 && audio.paused && audio.currentTime > 0) audio.play().catch(() => {});
      level = want > level ? Math.min(want, level + d) : Math.max(want, level - d);
      audio.volume = level;
      if (level === 0 && want === 0 && !ending) audio.pause();
    }
    if (audio || want > 0) return;
    clearInterval(timer); // (nothing to do until a switch, a touch or the tab calls again)
    timer = 0;
  };
  const wake = (): void => {
    timer ||= window.setInterval(step, 100);
  };
  const first = (): void => {
    begun = true;
    for (const g of ['pointerdown', 'keydown', 'touchend']) window.removeEventListener(g, first, true);
    wake();
  };
  for (const g of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(g, first, true);
  document.addEventListener('visibilitychange', wake);
  const heard = sounds.onChange;
  sounds.onChange = () => (heard?.(), wake());
  return {
    get on() {
      return on;
    },
    set on(v) {
      on = v;
      keep(v ? '1' : '0');
      rest = 0;
      wake();
    },
    play(name = 'theme') {
      if (name === piece) return;
      piece = name;
      const old = audio;
      audio = null;
      rest = 0;
      if (old) {
        // (by the clock: an iPhone's volume cannot be set, and one that waits for silence plays on for good)
        const loud = old.volume, from = performance.now();
        const t = window.setInterval(() => {
          const left = 1 - (performance.now() - from) / (FADE * 1000);
          if (left > 0) return void (old.volume = loud * left);
          clearInterval(t);
          old.pause();
        }, 100);
      }
      wake();
    },
  };
}
