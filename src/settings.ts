// The settings: what of the picture a visitor turns by hand, kept in this browser, and the panel that shows it (src/menu.ts).
// "Auto" is the controller (src/auto-quality.ts); every other choice of the picture or its sharpness takes the wheel from it.
import type { AutoQuality } from './hud.ts';
import { button, choice, put } from './menu.ts';
import { AUTUMN, setSeason } from './autumn.ts';
import { T } from './text.ts';

type Picture = 'auto' | 'fine' | 'fast' | 'own';
type Grass = 'auto' | 'full' | 'less';
type Edges = 'soft' | 'usual' | 'crisp';
const SWITCHES = ['shadows', 'rays', 'clouds', 'wind'] as const;
type Switch = (typeof SWITCHES)[number];
export interface Chosen extends Record<Switch, boolean> { picture: Picture; sharp: number; grass: Grass; edges: Edges }
const USUAL: Chosen = { picture: 'auto', sharp: 1, grass: 'auto', edges: 'usual', shadows: true, rays: true, clouds: true, wind: true };
const STORE = 'toratau.look';
/** The output's unsharp mask. */
const EDGES: Record<Edges, number> = { soft: 0, usual: 0.25, crisp: 0.6 };

/** The grass and the light shafts have two masters, a quality tier and the visitor: each keeps its own word. */
export function shared(grass: { thin(density: number): void }, rays: () => { enabled: boolean }): { grass: { thin(density: number): void }; rays: { enabled: boolean }; own(g: Grass, shafts: boolean): void } {
  let density = Infinity, g: Grass = 'auto', tier = true, mine = true;
  const lay = (): void => grass.thin(g === 'full' ? Infinity : g === 'less' ? Math.min(density, 1) : density);
  return {
    grass: { thin: (d) => ((density = d), lay()) },
    rays: { get enabled() { return tier; }, set enabled(v) { tier = v; rays().enabled = v && mine; } },
    own: (to, shafts) => ((g = to), (mine = shafts), lay(), (rays().enabled = tier && mine)),
  };
}

export interface Parts {
  auto: AutoQuality;
  tau: { value: number };
  wind: { value: number };
  edges: { sharpen: number };
  clouds: { visible: boolean };
  own(g: Grass, shafts: boolean): void;
  hold(tier: number): void;
  setScale(s: number): void;
  maxScale(): number;
  setShadows(on: boolean): void;
}
export interface Look { readonly chosen: Chosen; set(part: Partial<Chosen>): void; maxScale(): number; now(): { scale: number; tier: number; pictures: number } }

export function createLook(p: Parts, keep: boolean): Look {
  const { auto } = p, chosen = { ...USUAL }, gust = p.wind.value;
  const lay = (part: Partial<Chosen>): void => {
    Object.assign(chosen, part);
    if (part.picture === 'auto') (auto.holding = false), (auto.on = true);
    else if (part.picture) {
      const fine = part.picture === 'fine';
      auto.on = false;
      p.hold(part.picture === 'own' ? auto.tier ?? 0 : fine ? (auto.strong ? -1 : 0) : 3);
      if (part.picture !== 'own') p.tau.value = fine ? (auto.strong ? 0.7 : 1) : 8;
      p.setScale(part.picture === 'own' ? Math.min(p.maxScale(), chosen.sharp) : fine ? 1 : auto.phone ? 0.5 : 0.6);
    }
    if (part.grass || part.rays !== undefined) p.own(chosen.grass, chosen.rays);
    if (part.edges) p.edges.sharpen = EDGES[part.edges];
    if (part.shadows !== undefined) p.setShadows(part.shadows);
    if (part.clouds !== undefined) p.clouds.visible = part.clouds;
    if (part.wind !== undefined) p.wind.value = part.wind ? gust : 0;
  };
  if (keep) try {
    const was = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<Chosen>;
    lay(Object.fromEntries(Object.entries(was).filter(([k, v]) => k in USUAL && typeof v === typeof USUAL[k as keyof Chosen] && v !== USUAL[k as keyof Chosen])));
  } catch { /* a private window: the choice lasts for this visit */ }
  return {
    chosen,
    set(part) {
      lay(part);
      if (keep) try { localStorage.setItem(STORE, JSON.stringify(chosen)); } catch { /* as above */ }
    },
    maxScale: p.maxScale,
    now: () => ({ scale: auto.scale, tier: auto.tier ?? 0, pictures: auto.queueCount ?? 0 }),
  };
}

/** The panel's part about the picture. */
export function createSettings(into: HTMLElement, look: Look, say: (what: string) => void) {
  const turn = (part: Partial<Chosen>): void => {
    look.set(part);
    show();
    say(Object.entries(part).map(([k, v]) => `${k} ${v}`).join(' '));
  };
  const chooseSeason = (v: 'summer' | 'autumn') => {
    setSeason(v === 'autumn' ? 1 : 0);
    showSeason(v);
  };
  const showSeason = choice(into, T.season, [['summer', T.summer], ['autumn', T.autumn]] as const, (v) => {
    chooseSeason(v);
    say('season ' + v);
  });
  showSeason(AUTUMN >= 0.5 ? 'autumn' : 'summer');
  const picture = choice(into, T.picture, [['auto', T.auto], ['fine', T.finer], ['fast', T.faster]] as const, (v) => turn({ picture: v }));
  const now = put(into, 'small');
  put(into, 'h2', T.sharpness);
  const sharp = put(into, 'input');
  Object.assign(sharp, { type: 'range', min: '0.5', max: String(Math.max(1, look.maxScale())), step: '0.05' });
  sharp.setAttribute('aria-label', T.sharpness);
  sharp.addEventListener('input', () => (look.set({ picture: 'own', sharp: Number(sharp.value) }), show()));
  sharp.addEventListener('change', () => sharp.blur());
  const edges = choice(into, T.edges, [['soft', T.softer], ['usual', T.usual], ['crisp', T.crisper]] as const, (v) => turn({ edges: v }));
  const grass = choice(into, T.grass, [['less', T.less], ['auto', T.auto], ['full', T.denser]] as const, (v) => turn({ grass: v }));
  put(into, 'h2', T.shown);
  const row = put(into, 'div', '', 'row'), on = SWITCHES.map((k) => [k, button(row, T.switches[k], () => turn({ [k]: !look.chosen[k] }))] as const);
  const show = (): void => {
    const c = look.chosen;
    picture(c.picture === 'own' ? null : c.picture);
    edges(c.edges);
    grass(c.grass);
    for (const [k, b] of on) b.setAttribute('aria-pressed', String(c[k]));
  };
  show();
  let last = look.now().pictures, at = performance.now();
  setInterval(() => {
    const n = look.now(), t = performance.now(), fps = Math.round(((n.pictures - last) * 1000) / (t - at));
    (last = n.pictures), (at = t);
    if (into.closest('[hidden]')) return;
    if (document.activeElement !== sharp) sharp.value = String(n.scale);
    now.textContent = `${T.now} ${Math.round(n.scale * 100)} %, ${T.fps} ${fps}.`;
  }, 700);
  return (autumn: boolean) => chooseSeason(autumn ? 'autumn' : 'summer');
}
