import { ancient } from '../../years/index.ts';
import type { Rides, Rig } from '../controller.ts';
import { Motion, clamp, dismount, ease, type Input, type Mode, type Point } from '../rules.ts';
import { PATIENCE, WARNING, Wild, haunt, homeward } from './wild.ts';

/** caught: one sits on him. bolted: he ran from one who ran. restless: half a minute left. thrown: into the water. */
export type Note = 'caught' | 'bolted' | 'restless' | 'homeward' | 'thrown';
const FLOAT = 3.2; // s in the current
const HOME = 150, LOST = 700; // m: how far off he keeps, and from where he is no longer the same place's horse

/** The one Akbuzat of the valley between his riders: he uses the ride's own rig, moved by his own will (wild.ts). */
export class Loose {
  private r: Rides;
  private wild?: Wild;
  private rig?: Rig;
  private ridden = 0; private told = 0;
  private seek = { x: NaN, z: NaN, speed: 0 }; private look = 0;
  private swim?: { t: number; from: Point; level: number; bank?: Point; at?: { x: number; y: number; z: number } };
  constructor(r: Rides) { this.r = r; }

  private get mine() { return !!this.rig && this.r.current === this.rig; }
  private here(): Point {
    const { c, state: s } = this.r, p = c.camera.position;
    return s ?? { x: p.x, y: p.y-c.eye, z: p.z, yaw: c.yaw };
  }

  /** Whom the valley's horses follow (life/follow.ts): the loose one, or the one ridden here. */
  get leader() {
    const { state } = this.r, rider = state?.mode === 'akbuzat', s = rider ? state : this.rig?.state;
    return s && !ancient() ? { x: s.x, z: s.z, yaw: s.yaw, speed: Math.abs(s.speed), rider } : undefined;
  }

  /** Puts him `far` metres from here, if there is a meadow for him. */
  free(far = HOME): boolean {
    if (this.mine || this.r.state?.mode === 'akbuzat' || ancient()) return false;
    const p = this.here(), at = haunt(this.r.land,p,far);
    if (!at) return false;
    const state = new Motion('akbuzat',at,this.r.land);
    state.loose = true;
    this.rig = this.r.ready('akbuzat',state);
    this.wild = new Wild();
    this.r.scene.add(this.rig.root);
    this.rig.root.visible = true;
    this.rig.vehicle.pose(0);
    this.rig.before();
    return true;
  }

  /** How many times he has been called. */
  calls = 0;
  private wanted = false;
  /** Where he is, for one who has called him and has not caught him yet (sign.ts). */
  get sought(): Motion | undefined { return this.wanted && !this.mine && !ancient() ? this.rig?.state : undefined; }

  /** One calls him. False: there is no place for him here. */
  call(): boolean {
    const p = this.here(), off = () => Math.hypot(this.rig!.state.x-p.x,this.rig!.state.z-p.z);
    if ((!this.rig || off() > 1.2*HOME) && !this.free(90)) return false;
    this.wanted = true;
    this.calls++;
    this.r.onCry?.('whistle',p.x,p.z);
    return true;
  }

  /** Someone takes the rig without asking him (a preview, an agent's tool): the loose one is gone. */
  forget(mode: Mode) {
    if (mode !== 'akbuzat') return;
    this.rig = this.wild = undefined;
  }

  /** His rider has stepped off. True: he stays in the valley. */
  left(rig: Rig, at: Point): boolean {
    if (!this.wild || rig !== this.rig) return false;
    rig.state.loose = true;
    // (let go on the ground he stays by, and is used to him; from the air he goes his way)
    if (rig.state.aloft) this.wild.escape(rig.state,at,1);
    else this.wild.nerve = 0;
    return true;
  }

  /** Each frame, whoever rides what. True: the eye is his this frame (one is in the water). */
  frame(dt: number): boolean {
    this.live(dt);
    return !!this.swim && this.float(dt);
  }

  private live(dt: number) {
    const { rig, wild, r } = this;
    if (!rig || !wild || this.mine || !dt) return;
    if (!(rig.root.visible = !ancient())) return;
    const p = this.here(), k = this.seek, moved = Math.hypot(p.x-k.x,p.z-k.z)/dt;
    k.speed += ((moved < 60 ? moved : 0)-k.speed)*ease(5,dt);
    k.x = p.x; k.z = p.z;
    const s = rig.state;
    if (Math.hypot(s.x-p.x,s.z-p.z) > LOST && (this.look -= dt) < 0) { this.look = 5; this.free(); return; }
    // (by nobody under a preview, and not again by one he has just thrown)
    const what = wild.frame(s,this.swim ? undefined : { ...p, speed: k.speed },dt);
    if (what.bolted) { r.onCry?.('snort',s.x,s.z); r.onNote?.('bolted'); }
    if (what.caught) { this.take(p); return; }
    rig.before();
    r.move(s,what.input,dt);
    rig.vehicle.pose(dt);
  }

  private take(from: Point) {
    const rig = this.rig!, r = this.r;
    r.leave(false);
    r.c.settle();
    rig.state.loose = false;
    rig.state.graze = 0;
    this.ridden = this.told = 0;
    r.mount(rig,from.x,from.z);
    r.onCry?.('snort',rig.state.x,rig.state.z);
    this.wanted = false;
    r.onNote?.('caught');
  }

  /** On his back: nothing while he obeys, then his own way. */
  lead(dt: number): Input | undefined {
    if (!this.mine || !this.wild) return;
    this.ridden += dt;
    const tell = (n: number, note: Note) => { if (this.told < n) { this.told = n; this.r.onNote?.(note); } };
    if (this.ridden > PATIENCE-WARNING) tell(1,'restless');
    if (this.ridden < PATIENCE || !this.r.land.river.length) return;
    tell(2,'homeward');
    const s = this.rig!.state, { input, off } = homeward(s);
    if (off) this.toss(s);
    return input;
  }

  private toss(s: Motion) {
    const { x, z, yaw, y } = s, r = this.r, wild = this.wild!;
    this.swim = { t: 0, from: { x, y: y+2.1, z, yaw }, level: r.land.water(x,z) };
    r.leave(false);
    r.c.camera.position.set(x,this.swim.from.y,z);
    r.c.walking = true;
    wild.escape(s,{ x: x+Math.sin(yaw), z: z+Math.cos(yaw) });
    r.onCry?.('water',x,z);
    r.onNote?.('thrown');
  }

  /** From the saddle into the river, a breath in the current, and out on the nearest bank. */
  private float(dt: number): boolean {
    const w = this.swim!, c = this.r.c, p = c.camera.position, t = w.t += dt, s = this.rig?.state;
    const drift = Math.min(t,FLOAT)*.5, fall = Math.min(1,t/.75), top = w.from.y, face = w.level+.32;
    const bob = Math.min(1,Math.max(0,t-.75)*2), wave = bob*(.07*Math.sin(3.1*t)-.2*Math.exp(-3*(t-.75))*Math.cos(6*(t-.75)));
    p.set(w.from.x+drift*Math.sin(w.from.yaw+2),top+(face-top)*fall*fall+wave,w.from.z+drift*Math.cos(w.from.yaw+2));
    if (s) { // He looks after him.
      const a = Math.atan2(p.x-s.x,p.z-s.z)-c.yaw;
      c.yaw += Math.atan2(Math.sin(a),Math.cos(a))*ease(2,dt);
      c.pitch += (clamp(Math.atan2(s.y+1.5-p.y,Math.hypot(s.x-p.x,s.z-p.z)),-.3,.5)-c.pitch)*ease(2,dt);
    }
    if (t < FLOAT) return true;
    // Then to the nearest bank, as long as it takes to swim there, and up it.
    const bank = w.bank ??= dismount({ x: p.x, y: w.level, z: p.z, yaw: c.yaw, mode: 'sup' },this.r.land,true);
    w.at ??= p.clone();
    const u = Math.min(1,(t-FLOAT)/Math.max(1.6,Math.hypot(bank.x-w.at.x,bank.z-w.at.z)/8)), k = u*u*(3-2*u);
    p.set(w.at.x+(bank.x-w.at.x)*k,0,w.at.z+(bank.z-w.at.z)*k);
    p.y = Math.max(face+(bank.y-face)*clamp((k-.6)/.4,0,1)**2,this.r.land.floor(p.x,p.z)+1.7*clamp((k-.6)/.4,0,1));
    if (u === 1) this.swim = undefined;
    return true;
  }
}
