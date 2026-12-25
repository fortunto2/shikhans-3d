export type Mode = 'bike' | 'horse' | 'glider' | 'sup' | 'ufo';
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
export function dismount(p: Point, land: Land, walk: boolean): Point {
  const floor = land.floor(p.x, p.z) + 1.7;
  return { x:p.x, z:p.z, yaw:p.yaw, y: walk ? floor : Math.max(floor, p.y + 1.7) };
}

export class Motion implements Point {
  x: number; y: number; z: number; yaw: number;
  mode: Mode;
  land: Land;
  speed = 0; turn = 0; roll = 0; pitch = 0; time = 0; travel = 0; phase = 0; power = 0;
  landed = false;
  constructor(mode: Mode, start: Point, land: Land) {
    this.mode = mode;
    this.land = land;
    this.x = start.x; this.z = start.z; this.yaw = start.yaw;
    const ground = land.floor(this.x, this.z);
    this.y = ground;
    if (mode === 'glider') {
      this.y = Math.max(start.y, ground + 24);
      this.speed = 13;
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
      if (!this.dry(this.x,this.z)) {
        search: for (let r = 1; r <= 1024; r += 1 + Math.floor(r/32)) {
          for (let j = 0; j < 48; ++j) {
            const x = this.x + r*Math.cos(j*Math.PI/24), z = this.z + r*Math.sin(j*Math.PI/24);
            if (this.dry(x,z)) { this.x = x; this.z = z; break search; }
          }
        }
      }
      this.ground();
    }
  }

  private dry(x: number, z: number) {
    const reach = this.mode === 'bike' ? .93 : .85;
    const u = Math.sin(this.yaw)*reach, v = Math.cos(this.yaw)*reach;
    return !this.land.wet(x,z) && !this.land.wet(x-u,z-v) && !this.land.wet(x+u,z+v);
  }

  private ground() {
    const h = this.land.floor, u = Math.sin(this.yaw), v = Math.cos(this.yaw);
    let r = .56, a = 0, b = 0;
    for (let i=0; i<3; ++i) {
      a = h(this.x+u*r,this.z+v*r); b = h(this.x-u*r,this.z-v*r);
      this.pitch = Math.atan2(b-a,2*r);
      r = .56*Math.cos(this.pitch);
    }
    this.y = (a+b)/2;
  }

  step(dt: number, input: Input) {
    const { drive, turn, fast, lift } = input, { mode, land, x, z } = this;
    this.time += dt;
    this.turn += (turn - this.turn)*ease(6,dt);
    const rate = mode === 'glider' ? .54 : mode === 'sup' ? 1 : 1.8/(1+.066*Math.abs(this.speed));
    const oldYaw = this.yaw;
    this.yaw -= this.turn*rate*dt;
    const u = -Math.sin(this.yaw), v = -Math.cos(this.yaw);
    const speed = (target: number, k: number) => this.speed += (target-this.speed)*ease(k,dt);
    const bank = mode === 'glider' ? .63 : mode === 'ufo' ? .22 : mode === 'bike' ? Math.min(.42,this.speed*.055) : .04;
    this.roll += (-this.turn*bank-this.roll)*ease(4,dt);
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
    if (mode === 'bike' || mode === 'horse') {
      const grade = (land.floor(x+u*2,z+v*2)-land.floor(x-u,z-v))/3;
      const top = mode === 'horse' ? fast ? 12 : lift > 0 ? 5 : 2 : (fast ? 13 : 8)*(land.road(x,z)<=0 ? 1 : .74);
      const target = Math.max(0,drive)*Math.max(.48,top/(1+Math.max(0,grade)*8));
      speed(target,drive<0 ? 6 : drive ? 1.3 : .95);
      const nx=x+u*this.speed*dt, nz=z+v*this.speed*dt;
      if (this.dry(nx,nz)) { this.x=nx; this.z=nz; }
      else {
        this.speed=0;
        if (!this.dry(x,z)) this.yaw=oldYaw;
      }
      this.travel += this.speed*dt;
      if (drive>0 && this.speed>.01) this.phase += dt*clamp(this.speed*1.1,2,10);
      this.ground();
      return;
    }
    if (mode === 'glider') {
      speed(13 + 4*drive + (fast ? 4 : 0),1);
      // A westerly wind forced uphill. Sink grows on either side of best glide and in banked turns.
      const rise = (land.floor(x+10,z)-land.floor(x-10,z))/20;
      const thermal = clamp(7*rise,0,4)*Math.exp(-(this.y-land.floor(x,z))/85);
      const sink = 1.08+.048*(this.speed-13)**2+this.roll**2*2+Math.max(0,-lift)*4;
      this.y += (thermal-sink)*dt;
      this.pitch += (Math.atan2(thermal-sink,this.speed)-this.pitch)*ease(3,dt);
    } else {
      speed(drive*(fast ? 93 : 34),4);
      this.y += lift*dt*(fast ? 40 : 12);
      this.pitch = -this.speed*.002;
    }
    this.x += u*this.speed*dt; this.z += v*this.speed*dt;
    const floor = land.floor(this.x,this.z);
    if (mode === 'glider') this.landed = this.y <= floor+.5;
    else this.y = Math.max(this.y,floor+2);
  }
}

