import { fieldSpeed } from '../fields/riding.ts';
import { fly } from './akbuzat/flight.ts';
export type Mode = 'bike' | 'horse' | 'akbuzat' | 'glider' | 'sup' | 'ufo';
export interface Point { x: number; y: number; z: number; yaw: number }
export interface Input { drive: number; turn: number; lift: number; fast: boolean }
export interface Reach { x: number; z: number; radius: number; level: number; dx: number; dz: number }
type Sample = (x: number, z: number) => number;
export interface Land {
  floor: Sample;
  wet(x: number, z: number): boolean;
  road: Sample;
  river: Reach[];
  water: Sample;
  /** How high the crowns stand over the ground, 0 in the open. */
  tops?: Sample;
}
export const clamp = (v: number, a = -1, b = 1) => Math.max(a, Math.min(b, v));
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

// Nearest point on a segment, so the current turns continuously between survey stations.
export function nearest(p: Point, course: Reach[]) {
  let best = Infinity, q = course[0];
  for (let i = 1; i < course.length; ++i) {
    const a = course[i - 1], b = course[i], u = b.x - a.x, v = b.z - a.z;
    const t = clamp(((p.x - a.x) * u + (p.z - a.z) * v) / (u*u + v*v || 1), 0, 1);
    const x = a.x + u*t, z = a.z + v*t, d = (p.x-x)**2 + (p.z-z)**2;
    if (d >= best) continue;
    best = d;
    const mix = (k: keyof Reach) => a[k] + (b[k] - a[k]) * t;
    q = { x, z, dx: mix('dx'), dz: mix('dz'), radius: mix('radius'), level: mix('level') };
  }
  return q;
}

// The anchor is always the vehicle, never the trailing camera.
export function dismount(p: Point & {mode?:Mode}, land: Land, walk: boolean): Point {
  // The bed can be deeper than the walker's eyes. Step onto the nearest
  // firm bank, as when exchanging the board for a bicycle.
  if (walk && p.mode==='sup') p = {...p,...shore(p,land,(x,z)=>!land.wet(x,z))};
  const floor = land.floor(p.x, p.z) + 1.7;
  return { x:p.x, z:p.z, yaw:p.yaw, y: walk ? floor : Math.max(floor, p.y + 1.7) };
}

const FALL = 1.1; // (48 degrees: an edge, no longer a slope)
/** No wall within `r` metres. */
const level = ({ floor }: Land, x: number, z: number, r = .5) =>
  Math.hypot(floor(x+r,z)-floor(x-r,z),floor(x,z+r)-floor(x,z-r)) < 2*r*FALL;
const AHEAD = [0,10,20,35,50,70,90,115,140]; // m
const firm = (land: Land, x: number, z: number) => level(land,x,z) && level(land,x,z,1);

function shore(p: Point,land:Land,dry:(x:number,z:number)=>boolean) {
  if (dry(p.x,p.z) && firm(land,p.x,p.z)) return p;
  for (let r=1;r<=1024;r+=1+Math.floor(r/32)) {
    for (let j=0;j<48;j++) {
      const x=p.x+r*Math.cos(j*Math.PI/24), z=p.z+r*Math.sin(j*Math.PI/24);
      if (dry(x,z) && firm(land,x,z)) return {x,z};
    }
  }
  return p;
}

export class Motion implements Point {
  x: number; y: number; z: number; yaw: number;
  mode: Mode;
  land: Land;
  speed = 0; turn = 0; roll = 0; pitch = 0; time = 0; travel = 0; phase = 0; power = 0;
  landed = false;
  runout = 0;
  /** Akbuzat (flight.ts): off the ground, climbing m/s, legs tucked 0..1, wings open 0..1, wings half closed in a stoop 0..1. */
  aloft = false; rise = 0; air = 0; spread = 0; stoop = 0;
  /** Akbuzat without a rider; how low he holds his head, 0..1 (akbuzat/wild.ts). */
  loose = false; graze = 0;
  /** What he moves, collides and sounds like now: Akbuzat is a horse on the ground and a wing above it. */
  get manner(): Exclude<Mode,'akbuzat'> { return this.mode !== 'akbuzat' ? this.mode : this.aloft ? 'glider' : 'horse'; }
  /** Down and run out: he may step off. */
  get stopped() { return this.runout >= 1.25; }
  constructor(mode: Mode, start: Point, land: Land) {
    this.mode = mode;
    this.land = land;
    this.x = start.x; this.z = start.z; this.yaw = start.yaw;
    const ground = land.floor(this.x, this.z);
    this.y = ground;
    if (mode === 'glider') {
      this.y = Math.max(start.y, ground + 24);
      this.speed = 13;
    } else if (mode === 'akbuzat' && start.y > ground + 6) { // (called by one who flies: he comes under him in the air)
      this.y = start.y;
      this.aloft = true;
      this.air = this.spread = 1;
      this.speed = 9;
    } else if (mode === 'ufo') this.y = Math.max(start.y, ground + 3);
    else if (mode === 'sup') {
      const q = nearest(this, land.river);
      const r = Math.hypot(this.x-q.x, this.z-q.z);
      const k = Math.min(1, (q.radius - 4) / (r || 1));
      this.x = q.x + (this.x-q.x)*k;
      this.z = q.z + (this.z-q.z)*k;
      if (!Number.isFinite(land.water(this.x,this.z))) { this.x = q.x; this.z = q.z; }
      this.y = land.water(this.x, this.z);
      this.yaw = Math.atan2(-q.dx,-q.dz);
    } else {
      // Switching from a board: find the nearest dry patch in expanding rings.
      const dry=shore(this,land,(x,z)=>this.dry(x,z));
      this.x=dry.x; this.z=dry.z;
      this.ground();
    }
  }

  dry(x: number, z: number) {
    const reach = this.mode === 'bike' ? .93 : .85;
    const u = Math.sin(this.yaw)*reach, v = Math.cos(this.yaw)*reach;
    return !this.land.wet(x,z) && !this.land.wet(x-u,z-v) && !this.land.wet(x+u,z+v);
  }

  /** How free a glider is of the ground, 0..1: near it he only lands, higher he trades speed for height and turns tighter. */
  private free() { return clamp((this.y-Math.max(this.land.floor(this.x,this.z),this.least(this.x,this.z) ?? -Infinity)-12)/18,0,1); }
  private heave = 0; private fall = 1.08;
  /** The lowest a wing may pass here; nothing where he may land. */
  least(x: number, z: number): number | undefined {
    const { floor, tops, water } = this.land, crown = tops?.(x,z) ?? 0, level = water(x,z);
    return crown > 2 ? floor(x,z)+crown*1.2+2 : Number.isFinite(level) ? level+1.5 : undefined;
  }
  /** What carries a glider that would come down in a wood or a river, m/s: he looks along his line until it meets open ground. */
  private hold() {
    const u = -Math.sin(this.yaw), v = -Math.cos(this.yaw), rate = Math.max(4.5,this.speed);
    let want = 0;
    for (const d of AHEAD) {
      // Once committed he needs only the remaining run, even if the ground falls away.
      if (d>10 && rate<6 && this.y-this.land.floor(this.x,this.z)<2.5 && this.heave<.1) break;
      const x = this.x+u*d, z = this.z+v*d, t = d/rate, line = this.y-this.fall*t, least = this.least(x,z);
      if (least === undefined) { if (line <= this.land.floor(x,z)+.5) break; }
      else if (line < least) want = Math.max(want,(least-this.y)/Math.max(t,.5)+this.fall);
    }
    return Math.min(6,want);
  }

  /** Dry level ground under him: he can stand here. */
  firm() { return this.dry(this.x,this.z) && firm(this.land,this.x,this.z); }

  private veer = 0;
  /** How far the ground falls a metre ahead on the bearing `yaw`. */
  private drop(yaw: number) {
    const h = this.land.floor;
    return h(this.x,this.z)-h(this.x-Math.sin(yaw),this.z-Math.cos(yaw));
  }

  private ground() {
    const h = this.land.floor, u = Math.sin(this.yaw), v = Math.cos(this.yaw);
    let r = .56, a = 0, b = 0;
    for (let i=0; i<3; ++i) {
      a = h(this.x+u*r,this.z+v*r); b = h(this.x-u*r,this.z-v*r);
      this.pitch = clamp(Math.atan2(b-a,2*r),-.8,.8);
      r = .56*Math.cos(this.pitch);
    }
    this.y = (a+b)/2;
  }

  // Below the bar commit to a dry strip. Close against the moving ground even
  // on a lee slope. Leave room for the last toe-down in the vertical speed budget.
  private approach(dt:number,u:number,v:number,above:number,flare:number) {
    const {land,x,z}=this, base=this.y-above;
    if (above < 4 && this.heave < .1 && this.least(x,z) === undefined) {
      const gap = above-.5;
      const target = (land.floor(x+u,z+v)-base);
      this.speed += (Math.min(4.5,1/Math.abs(target))-this.speed)*ease(6*flare,dt);
      let nx=x+u*this.speed*dt, nz=z+v*this.speed*dt;
      let ground = land.floor(nx,nz);
      if (gap < .35) {
        // Bound the actual step on a crease, where the metre-ahead grade can be wrong.
        for (let i=0; Math.abs(ground-base)>1.1*dt && i<6; i++) {
          this.speed *= .95*dt/Math.abs(ground-base);
          nx=x+u*this.speed*dt; nz=z+v*this.speed*dt;
          ground=land.floor(nx,nz);
        }
      }
      if (this.least(nx,nz) === undefined && !land.wet(nx,nz)) {
        const close = Math.min(1.1, .18+gap*6);
        this.x=nx; this.z=nz;
        const sink = this.fall-this.heave;
        this.y = Math.max(ground+.5,this.y-sink*dt+flare*(ground-base+(sink-close)*dt));
        this.landed = this.y <= ground+.5;
        this.pitch += (.17-this.pitch)*ease(3,dt);
        return true;
      }
    }
    return false;
  }

  step(dt: number, input: Input) {
    const { drive, turn, fast, lift } = input, { mode, land, x, z } = this;
    this.time += dt;
    this.turn += (turn - this.turn)*ease(6,dt);
    const free = mode === 'glider' ? this.free() : 0;
    const rate = mode === 'glider' ? .54+.3*free : this.aloft ? 1.9/(1+.045*this.speed) : mode === 'sup' ? 1 : 1.8/(1+.066*Math.abs(this.speed));
    const oldYaw = this.yaw;
    const steering = mode === 'glider' ? clamp((this.y-land.floor(x,z)-.5)/3,0,1) : 1;
    this.yaw -= this.turn*rate*dt*steering;
    const u = -Math.sin(this.yaw), v = -Math.cos(this.yaw);
    const speed = (target: number, k: number) => this.speed += (target-this.speed)*ease(k,dt);
    const bank = mode === 'glider' ? .63 : mode === 'ufo' ? .22 : mode === 'bike' ? Math.min(.42,this.speed*.055) : .04+this.air*Math.min(.75,.3+.016*this.speed);
    this.roll += (-this.turn*bank*steering-this.roll)*ease(4,dt);
    this.power += (Math.abs(drive)-this.power)*ease(6,dt);
    if (mode === 'sup') {
      this.phase += dt * (.56 + this.power*.24);
      speed(drive*(fast ? 3.6 : 2.2)*(.85+.35*Math.sin(6.283*this.phase)),1.6);
      const q = nearest(this,land.river);
      const drift = Math.max(0, Math.hypot(x-q.x,z-q.z)/q.radius-.55)*.14;
      const nx = x + dt*(q.dx*1.35+u*this.speed+(q.x-x)*drift);
      const nz = z + dt*(q.dz*1.35+v*this.speed+(q.z-z)*drift);
      const level = land.water(nx,nz);
      if (Number.isFinite(level)) { this.x = nx; this.z = nz; this.y = level; }
      else {
        // A rejected stroke must not pin the board to the bank. Drift downstream and inward.
        this.speed = 0;
        const dx = x + dt*(q.dx*1.35+(q.x-x)*.12);
        const dz = z + dt*(q.dz*1.35+(q.z-z)*.12);
        const level = land.water(dx,dz);
        if (Number.isFinite(level)) { this.x=dx; this.z=dz; this.y=level; }
      }
      return;
    }
    if (mode === 'akbuzat' && fly(this,dt,input)) return;
    if (mode === 'bike' || mode === 'horse' || mode === 'akbuzat') {
      const horse = mode !== 'bike', slope = this.pitch;
      const grade = (land.floor(x+u*2,z+v*2)-land.floor(x-u,z-v))/3;
      const top = horse ? fast ? 12 : lift > 0 || mode === 'akbuzat' ? 5 : 2 : (fast ? 13 : 8)*(land.road(x,z)<=0 ? 1 : .74);
      const target = Math.max(0,drive)*Math.max(.48,top*fieldSpeed(this,horse,dt,drive)/(1+Math.max(0,grade)*8));
      speed(target,drive<0 ? 6 : drive ? 1.3 : .95);
      // Before an edge he slows and turns to the side that falls less. He went down the river's cut bank like a fly on a wall and
      // stood there on his head, held by the water (walk 2, 26 Dec 2026). Uphill nothing stops him: he creeps.
      const drop = this.drop(this.yaw), edge = drop > FALL || drop > .04 && !level(land,x+u*.8,z+v*.8);
      if (!edge) this.veer = 0;
      else {
        this.veer ||= this.drop(this.yaw+.9) <= this.drop(this.yaw-.9) ? 1 : -1;
        this.speed = Math.min(this.speed,1.5);
        if (drive>0) this.yaw += this.veer*2.4*dt;
      }
      const nx=x+u*this.speed*dt, nz=z+v*this.speed*dt;
      if (edge) { /* turning on the spot */ }
      else if (this.dry(nx,nz)) { this.x=nx; this.z=nz; }
      else {
        this.speed=0;
        if (!this.dry(x,z)) this.yaw=oldYaw;
      }
      this.travel += this.speed*dt;
      if (drive>0 && this.speed>.01) this.phase += dt*clamp(this.speed*1.1,2,10);
      this.ground();
      if (mode === 'akbuzat') this.pitch = slope+(this.pitch-slope)*ease(9,dt); // (from the air onto a slope)
      return;
    }
    if (mode === 'glider' && this.landed) {
      // He runs on a few steps under the wing and comes to rest. He was taken off it in the frame his feet touched (walk 3, 26 Dec 2026).
      this.runout += dt;
      this.speed *= Math.max(0,1-dt/Math.max(dt,.92-this.runout+dt));
      const nx = x+u*this.speed*dt, nz = z+v*this.speed*dt;
      if (this.dry(nx,nz)) { this.x = nx; this.z = nz; this.travel += this.speed*dt; }
      else this.speed = 0;
      this.y = land.floor(this.x,this.z)+.5;
      this.pitch *= Math.exp(-3*dt);

      return;
    }
    if (mode === 'glider') {
      // A westerly wind forced uphill. Sink grows on either side of best glide and in banked turns.
      const rise = (land.floor(x+10,z)-land.floor(x-10,z))/20, above = this.y-land.floor(x,z);
      const thermal = clamp(7*rise,0,4)*Math.exp(-above/(85+75*free))*(1+.4*free);
      // The last metres he pushes the bar out: the nose comes up, the speed bleeds off, the feet meet the grass at a run and not at 20 m/s.
      // (by how fast the slope ahead and he close in: the lift alone called it off, and flying uphill he met the grass at 21 m/s)
      const climb = (land.floor(x+8*u,z+8*v)-land.floor(x,z))/8*this.speed;
      const closing = 1.08-thermal+climb;
      this.heave += (this.hold()-this.heave)*ease(2.5,dt);
      const flare = Math.max(clamp((4-above)/1.5,0,1), (1-clamp(this.heave/.8,0,1))*clamp((7-above+.6*Math.max(0,closing))/6,0,1)*clamp(closing/.8,0,1));
      // Speed and height are one purse: nose down he gathers speed, let go or pull and most of the height comes back.
      const was = this.speed, full = 13+4*drive+(fast ? 4 : 0)+free*(lift < 0 ? -11*lift : -2.5*lift);
      speed(full*(1-flare)+4.5*flare,(1-.45*free)*(1+2*flare));
      const zoom = free*(1-flare)*clamp((was*was-this.speed**2)/(2*9.81*dt)*.85,-9,9);
      const sink = (1.08-.3*free+.048*Math.min(64,(this.speed-13)**2)*(1-.65*free)+this.roll**2*(2-free)+Math.max(0,-lift)*4*(1-free))*(1-flare)+1.1*flare;
      this.fall = sink-thermal;
      if (this.approach(dt,u,v,above,flare)) return;
      const up = this.heave-this.fall+zoom;
      this.y += up*dt;
      this.pitch += (Math.atan2(up,this.speed)+.3*flare-this.pitch)*ease(3,dt);
    } else {
      speed(drive*(fast ? 93 : 34),4);
      this.y += lift*dt*(fast ? 40 : 12);
      this.pitch = -this.speed*.002;
    }
    this.x += u*this.speed*dt; this.z += v*this.speed*dt;
    const floor = land.floor(this.x,this.z);
    if (mode === 'glider') {
      const level = land.water(this.x,this.z);
      if (Number.isFinite(level)) this.y = Math.max(this.y,level+.4);
      // No contact until there is a dry run and a controlled flare.
      this.y = Math.max(this.y,floor+.55);
    }
    else this.y = Math.max(this.y,floor+2);
  }
}

