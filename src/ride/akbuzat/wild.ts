import { clamp, nearest, type Input, type Land, type Motion, type Point } from '../rules.ts';

// Akbuzat belongs to nobody (Rustam, 2026-12-28): he walks the valley loose, lets near one who walks, runs from one who runs, and tires of
// it. Caught, he carries for five minutes; then he makes for the water he came from in the tale, and leaves his rider in it.
export const PATIENCE = 300, WARNING = 30; // s
const REACH = 2.9; // m: a hand on the mane
const still: Input = { drive: 0, turn: 0, lift: 0, fast: false };
const bend = (a: number) => Math.atan2(Math.sin(a),Math.cos(a));

/** Steers `s` towards a bearing. */
const steer = (s: Motion, yaw: number, strength = 1.6) => clamp(bend(s.yaw-yaw)*strength);
const bearing = (s: Point, x: number, z: number) => Math.atan2(s.x-x,s.z-z);

/** Open dry level ground: he can stand there and be seen. */
export function meadow(land: Land, x: number, z: number) {
  for (const [a,b] of [[0,0],[5,0],[-5,0],[0,5],[0,-5]])
    if (land.wet(x+a,z+b) || (land.tops?.(x+a,z+b) ?? 0) > 2 || Math.abs(land.floor(x+a,z+b)-land.floor(x,z)) > 2.2) return false;
  return true;
}

/** Where he waits for one who looks along `yaw`: ahead if he can, `far` metres off. */
export function haunt(land: Land, p: Point, far: number): Point | undefined {
  for (const r of [1,.75,1.4,.5,2,3]) for (let i=0; i<24; i++) {
    const a = p.yaw+(i%2 ? 1 : -1)*Math.ceil(i/2)*Math.PI/12, x = p.x-Math.sin(a)*far*r, z = p.z-Math.cos(a)*far*r;
    if (meadow(land,x,z)) return { x, z, y: land.floor(x,z), yaw: a+Math.PI/2 };
  }
}

export interface Seeker { x: number; y: number; z: number; speed: number }

export class Wild {
  /** How many times he will still run. */
  nerve = 2;
  private bolt = 0; private wing = 0; private walk = 0; private pause = 4; private away = 0; private rest = 0;
  private random: () => number;
  constructor(random: () => number = Math.random) { this.random = random; }

  /** He has thrown one off or been let go: away from here first. */
  escape(s: Motion, from: { x: number; z: number }, nerve = 2) {
    this.nerve = nerve;
    this.away = Math.hypot(s.x-from.x,s.z-from.z) > .5 ? bearing(from as Point,s.x,s.z) : s.yaw;
    this.bolt = 9; this.wing = 6;
  }

  /** What he does this frame, and whether he lets himself be taken. */
  frame(s: Motion, who: Seeker | undefined, dt: number): { input: Input; caught: boolean; bolted: boolean } {
    const d = who ? Math.hypot(who.x-s.x,who.y-s.y,who.z-s.z) : Infinity;
    let bolted = false;
    s.graze = 0;
    if (d < REACH && !s.aloft && !(this.wing > 0)) return { input: still, caught: true, bolted };
    if (this.rest > 0) this.rest -= dt;
    if (this.bolt > 0) {
      this.bolt -= dt; this.wing -= dt;
      // (up for the first part of it, then down again somewhere he can stand)
      const lift = this.wing > 3 ? 1 : 0;
      if (this.bolt <= 0) this.rest = 1.5;
      return { input: { drive: 1, turn: steer(s,this.away), lift, fast: !s.aloft }, caught: false, bolted };
    }
    if (s.aloft) { // (over a wood or a river he goes on until there is a meadow)
      const ahead = s.y-s.land.floor(s.x,s.z) < 6 && !meadow(s.land,s.x,s.z);
      return { input: { drive: ahead ? .8 : .45, turn: 0, lift: -.55, fast: false }, caught: false, bolted };
    }
    if (who && this.nerve > 0 && this.rest <= 0) {
      const heard = clamp((who.speed-4.6)/3,0,1); // (a walk is 4.2 m/s, a run 9)
      if (heard && d < 9+16*heard) {
        this.nerve--;
        this.away = bearing(who as unknown as Point,s.x,s.z)+(this.random()-.5)*.9;
        this.bolt = 8; bolted = true;
        // The last time he takes to the air: after that he is tired of it.
        this.wing = this.nerve ? 0 : 5.5;
        return { input: { ...still, drive: 1, fast: true }, caught: false, bolted };
      }
    }
    if (d < 22) { // He has heard: he stands and looks at him.
      this.walk = 0; this.pause = 2;
      return { input: still, caught: false, bolted };
    }
    // Grazes, walks a little, grazes.
    if (this.walk > 0) {
      this.walk -= dt;
      const x = s.x-Math.sin(s.yaw)*8, z = s.z-Math.cos(s.yaw)*8;
      if (!meadow(s.land,x,z)) this.away += dt*1.2;
      return { input: { drive: .3, turn: steer(s,this.away,1), lift: 0, fast: false }, caught: false, bolted };
    }
    s.graze = s.speed < .3 ? 1 : 0;
    if ((this.pause -= dt) < 0) {
      this.walk = 3+5*this.random();
      this.pause = 6+9*this.random();
      this.away = s.yaw+(this.random()-.5)*2;
    }
    return { input: still, caught: false, bolted };
  }
}

/** His own way to the water with a rider on him, and the moment he throws him: `off` is true over the river, low and slow. */
export function homeward(s: Motion): { input: Input; off: boolean } {
  const q = nearest(s,s.land.river), d = Math.hypot(q.x-s.x,q.z-s.z), level = s.land.water(s.x,s.z);
  const over = Number.isFinite(level), high = s.y-(over ? level : s.land.floor(s.x,s.z));
  if (over && high < 3.4 && s.speed < 9) return { input: still, off: true };
  if (!s.aloft) return { input: { drive: 1, turn: 0, lift: 1, fast: true }, off: false };
  const near = d < Math.max(6,q.radius*.5);
  return { off: false, input: near ? { drive: -1, turn: 0, lift: -1, fast: false } :
    { drive: d > 60 ? 1 : .35, turn: steer(s,bearing(s,q.x,q.z),2), lift: d > 250 && high < 45 ? .8 : d < 90 && high > 9 ? -.5 : 0, fast: d > 250 } };
}
