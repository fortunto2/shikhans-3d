import { Euler, Quaternion, Vector3 as V } from 'three/webgpu';
export type Ground = (x: number, z: number) => number;
const { abs, min, max, sin, cos, sqrt, PI } = Math;
export const turn = (a: number) => Math.atan2(sin(a), cos(a));
export const ease = (v: number) => {
  v = max(0, min(1, v));
  return v * v * (3 - 2 * v);
};
function placement(x: number, z: number, yaw: number, side: number, k: number, h: Ground) {
  x += side * .094 * k * cos(yaw);
  z -= side * .094 * k * sin(yaw);
  const ground = (a: number, b: number) => h(x + k * (sin(yaw) * a + cos(yaw) * b), z + k * (cos(yaw) * a - sin(yaw) * b));
  const pitch = -Math.atan2(ground(.18, 0) - ground(-.06, 0), .24 * k);
  const roll = Math.atan2(ground(0, .05) - ground(0, -.05), .1 * k);
  const q = new Quaternion().setFromEuler(new Euler(pitch, yaw, roll, 'YXZ'));
  const p = new V(0, .09 * k, 0).applyQuaternion(q).add(new V(x, ground(0, 0), z));
  return { p, q };
}
// Rotate about the posterior edge of the outsole, in bind coordinates.
function heelRoll(p: V, q: Quaternion, k: number, pitch: number) {
  const heel = new V(0, -.086 * k, -.069 * k);
  p.add(heel.clone().applyQuaternion(q));
  q.multiply(new Quaternion().setFromAxisAngle(new V(1, 0, 0), pitch));
  p.sub(heel.applyQuaternion(q));
}
export class Gait {
  x: number;
  z: number;
  yaw: number;
  k: number;
  h: Ground;
  speed = 0;
  phase = 0;
  moving = false;
  goal?: { x: number; z: number; speed: number };
  facing: number;
  feet: ReturnType<Gait['foot']>[];
  constructor(x: number, z: number, yaw: number, k: number, h: Ground) {
    Object.assign(this, { x, z, yaw, k, h });
    this.x = x;
    this.z = z;
    this.yaw = this.facing = yaw;
    this.k = k;
    this.h = h;
    this.feet = [this.foot(-1), this.foot(1)];
  }
  foot(s: number) {
    const at = placement(this.x, this.z, this.yaw, s, this.k, this.h);
    return {
      s,
      ...at,
      start: at.p.clone(),
      rotation: at.q.clone(),
      end: at,
      swing: false,
      locked: true,
      release: 0,
      landing: false,
    };
  }
  advance(dt: number) {
    const { goal, h, k, x, z } = this;
    const dist = goal ? Math.hypot(goal.x - x, goal.z - z) : 0;
    if (goal && dist > .02) this.facing = Math.atan2(goal.x - x, goal.z - z);
    const da = turn(this.facing - this.yaw);
    this.yaw = abs(da) <= dt * 2.65 ? this.facing : this.yaw + Math.sign(da) * dt * 2.65;
    const dx = sin(this.yaw), dz = cos(this.yaw), grade = h(x + dx, z + dz) - h(x, z);
    const desired = goal ? min(goal.speed / (1 + max(0, -grade) * 1.6), sqrt(6 * dist)) * max(0, cos(da)) : 0;
    this.speed += max(-4 * dt, min(3 * dt, desired - this.speed));
    const v = this.speed;
    const travel = min(v * dt, dist);
    this.x += dx * travel;
    this.z += dz * travel;
    if (dist <= .02) this.goal = undefined;
    const run = ease((v / k - 1.75) / .75);
    // Walk ratio 6.5 mm per step/min (PMID 21629125), shortened on climbs.
    const step = min(k * (.75 + run * .41), sqrt(.39 * k * v)) / (1 + max(0, grade));
    const hz = max(.89, v / max(.01, 2 * step)), duty = .6 - .21 * run;
    if (v > .01 || abs(da) > .015) this.moving = true;
    if (!this.moving) return;
    this.phase += dt * hz;
    let settled = true;
    for (const [i, f] of this.feet.entries()) {
      const u = (this.phase + i * .5) % 1;
      const rest = placement(this.x, this.z, this.yaw, f.s, k, h);
      if (f.p.distanceTo(rest.p) > .003 || f.q.angleTo(rest.q) > .02) settled = false;
      const trailing = (this.x - f.p.x) * dx + (this.z - f.p.z) * dz;
      if (f.swing && u < f.release) {
        f.p.copy(f.end.p);
        f.q.copy(f.end.q);
        f.swing = false;
        f.landing = true;
      }
      if (f.landing) {
        f.p.copy(f.end.p);
        f.q.copy(f.end.q);
        f.landing = u < .08;
        if (f.landing) {
          heelRoll(f.p, f.q, k, -.17 * (1 - ease(u / .08)));
          f.locked = false;
          continue;
        }
      }
      if (!f.swing && u < duty && trailing < .41 * k) {
        f.locked = true;
        continue;
      }
      if (!f.swing) {
        f.start.copy(f.p);
        f.rotation.copy(f.q);
        f.swing = true;
        f.release = u;
      }
      f.locked = false;
      const t = (u - f.release) / (1 - f.release), a = ease(t);
      const ahead = min(dist - travel, (1 - u + duty * .5) * v / hz);
      f.end = placement(this.x + dx * ahead, this.z + dz * ahead, this.yaw, f.s, k, h);
      f.p.lerpVectors(f.start, f.end.p, a);
      f.p.y += k * (.085 + .19 * run) * sin(PI * t) ** 2;
      // Roll the shoe about the rear of the sole on final approach.
      f.q.slerpQuaternions(f.rotation, f.end.q, a);
      const pitch = -.17 * ease((t - .74) / .26);
      heelRoll(f.p, f.q, k, .37 * sin(2 * PI * t) + pitch);
    }
    if (settled && v < .01 && abs(da) < .015) {
      this.moving = false;
      this.phase = 0;
      for (const f of this.feet) {
        f.swing = false;
        f.landing = false;
        f.locked = true;
      }
    }
  }
}
