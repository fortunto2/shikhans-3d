// Touch controls for phones and tablets: everything a keyboard does is on the screen, visible from the start. At the left a
// pad that is arrows and stick in one: press an arrow and you go, slide the finger and the direction and the speed follow.
// At the right buttons: up, down (held), run and binoculars (switched). A finger anywhere else looks around. They drive
// FlyControls (src/controls.ts) through its `analog` input, `run` and yaw/pitch, so walking and flight are the keyboard's.
import * as THREE from 'three/webgpu';
import type { FlyControls } from './controls.ts';
import { T } from './text.ts';

const STICK_PX = 56; // full speed from this far off the pad's middle (CSS pixels)
const LOOK = 0.0045; // radians per pixel dragged (divided by the zoom: finer aim through the zoom)

/** True on a device whose main pointer is a finger (or `?touch=1`; `?touch=0` turns the controls off). */
export function isTouchDevice(params: URLSearchParams): boolean {
  if (params.has('touch')) return params.get('touch') === '1';
  return matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches;
}

export class TouchControls {
  readonly controls: FlyControls;
  stick: number | null = null; // (the finger on the pad)
  look: { id: number; x: number; y: number } | null = null;
  vertical = 0; // held up / down buttons
  stickX = 0;
  stickY = 0;
  readonly base: HTMLElement;
  readonly knob: HTMLElement;

  constructor(controls: FlyControls, dom: HTMLElement) {
    this.controls = controls;
    document.body.classList.add('touch');
    dom.style.touchAction = 'none';

    this.base = el('div', 'touch-stick');
    this.base.setAttribute('role', 'group');
    this.base.setAttribute('aria-label', T.touch.move);
    for (const [k, mark] of [['n', '▲'], ['w', '◀'], ['e', '▶'], ['s', '▼']]) this.base.append(el('i', k, mark));
    this.knob = el('div', 'touch-knob');
    this.base.append(this.knob);
    const steer = (e: PointerEvent): void => {
      const r = this.base.getBoundingClientRect();
      this._setKnob(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
    };
    this.base.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      capture(this.base, e);
      this.stick = e.pointerId;
      this.base.classList.add('on');
      steer(e);
    });
    this.base.addEventListener('pointermove', (e) => void (this.stick === e.pointerId && steer(e)));
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) this.base.addEventListener(t, (e) => {
      if (this.stick !== e.pointerId) return;
      this.stick = null;
      this.base.classList.remove('on');
      this._setKnob(0, 0);
    });
    document.body.append(this.base);

    dom.addEventListener('pointerdown', (e) => this._down(e));
    dom.addEventListener('pointermove', (e) => this._move(e));
    for (const t of ['pointerup', 'pointercancel'] as const) dom.addEventListener(t, (e) => this._up(e));

    const pad = el('div', 'touch-pad');
    const button = (label: string, title: string): HTMLButtonElement => {
      const b = el('button', 'touch-btn', label);
      b.type = 'button';
      b.setAttribute('aria-label', title);
      pad.append(b);
      return b;
    };
    const hold = (label: string, title: string, way: 1 | -1): void => {
      const b = button(label, title);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        capture(b, e);
        b.classList.add('on');
        if (way > 0 && controls.walking) (controls.walking = false), (controls.held = 0), (controls.velocity.y = 8); // (up from the ground: into flight)
        this.vertical = way;
      });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => {
        if (!b.classList.contains('on')) return;
        b.classList.remove('on');
        if (this.vertical === way) this.vertical = 0;
      });
    };
    const toggle = (label: string, title: string, set: (on: boolean) => void): void => {
      const b = button(label, title);
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const on = b.classList.toggle('on');
        b.setAttribute('aria-pressed', String(on));
        set(on);
      });
    };
    hold('▲', T.touch.up, 1);
    hold('▼', T.touch.down, -1);
    toggle(T.touch.run, T.touch.run, (on) => (controls.run = on));
    toggle('5×', T.touch.zoom, (on) => (controls.zoomTarget = on ? controls.zoomMax : 1));
    document.body.append(pad);
    // (no pinch zoom / double-tap zoom / pull-to-refresh on the page; one finger still scrolls the settings menu)
    document.addEventListener('touchmove', (e) => {
      if (e.touches.length === 1 && e.target instanceof Element && e.target.closest('.pop, #modes, [data-loading]')) return;
      e.preventDefault();
    }, { passive: false });
    document.addEventListener('dblclick', (e) => e.preventDefault());
  }

  _down(e: PointerEvent): void {
    if (e.pointerType === 'mouse') return;
    e.preventDefault();
    capture(e.currentTarget as Element, e);
    document.getElementById('tip')?.classList.add('gone'); // (the hint has done its job)
    this.look ??= { id: e.pointerId, x: e.clientX, y: e.clientY };
  }

  _move(e: PointerEvent): void {
    const c = this.controls;
    if (this.look?.id !== e.pointerId) return;
    const sens = LOOK / c.zoom;
    c.yaw -= (e.clientX - this.look.x) * sens;
    c.pitch = THREE.MathUtils.clamp(c.pitch - (e.clientY - this.look.y) * sens, -1.55, 1.55);
    this.look.x = e.clientX;
    this.look.y = e.clientY;
  }

  _up(e: PointerEvent): void {
    if (this.look?.id === e.pointerId) this.look = null;
  }

  /** The finger, off the pad's middle: past a small dead zone the speed grows evenly, full at the arrows. */
  _setKnob(dx: number, dy: number): void {
    const len = Math.hypot(dx, dy), k = len > STICK_PX ? STICK_PX / len : 1;
    this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    const speed = Math.min(1, Math.max(0, len / STICK_PX - 0.18) / 0.5);
    this.stickX = len > 0 ? (dx / len) * speed : 0;
    this.stickY = len > 0 ? (dy / len) * speed : 0;
  }

  /** Per frame, before FlyControls.update(). */
  update(): void {
    this.controls.analog.set(this.stickX, this.vertical, -this.stickY);
  }
}

/** Keeps a finger's events coming to `target` when it slides off (fails for synthetic events: the harness probe). */
function capture(target: Element, e: PointerEvent): void {
  try {
    target.setPointerCapture(e.pointerId);
  } catch {
    /* not a live pointer */
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}
