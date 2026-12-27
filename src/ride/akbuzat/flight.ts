import { clamp, ease, type Input, type Motion } from '../rules.ts';

// How Akbuzat flies: a leap from the ground, wingbeats, and a landing at a gallop. On the ground he is a horse (rules.ts).
const AHEAD = [.4,.8,1.2,1.8,2.6,4]; // s along his line
const ROOM = 1.5; // m kept over the ground he only passes
const to = (v: number, target: number, step: number) => v+clamp(target-v,-step,step);

/** One step in the air, or the leap into it. False: he stands or runs on the ground, and the rules of a horse move him. */
export function fly(s: Motion, dt: number, { drive, lift, fast }: Input): boolean {
  if (!s.aloft && lift > 0) { s.aloft = true; s.rise = 0; }
  s.spread = to(s.spread,Number(s.aloft),dt*(s.aloft ? 1.5 : .8));
  if (!s.aloft) {
    s.air = to(s.air,0,dt*1.2);
    s.rise = 0;
    return false;
  }
  const { land, x, z } = s, u = -Math.sin(s.yaw), v = -Math.cos(s.yaw);
  const gap = s.y-land.floor(x,z), over = s.least(x,z), down = lift < 0;
  // The legs come out for the last metres, and stay tucked over a wood or a river where he will not land.
  s.air = to(s.air,down && gap < 5 && over === undefined ? .35 : 1,dt*.9);
  s.speed += (Math.max(0,drive)*(fast ? 38 : 17)-s.speed)*ease(drive > 0 ? .9 : drive < 0 ? 1.6 : .35,dt);

  let want = lift*(fast ? 14 : 7);
  if (down && over === undefined) want = Math.max(want,-.5-.9*Math.max(0,gap));
  if (over !== undefined && s.y < over) want = Math.max(want,Math.min(6,1+(over-s.y)*1.5));
  let need = -Infinity;
  for (const t of AHEAD) {
    const d = s.speed*t, px = x+u*d, pz = z+v*d;
    const soar = s.least(px,pz), least = soar ?? land.floor(px,pz)+(down ? 0 : ROOM*Math.min(1,s.speed/6));
    // (over open ground a descent is stopped only by what rises above him: he means to land)
    if (soar !== undefined || d > 1 && !(down && least <= s.y)) need = Math.max(need,(least-s.y)/t);
  }
  // A slope steeper than he climbs slows him: he goes up along it, never into it.
  if (need > 12) s.speed -= s.speed*ease(2*Math.min(2,need/12-1)+.5,dt);
  want = Math.max(want,Math.min(18,need));
  s.rise += (want-s.rise)*ease(down && gap < 5 ? 6 : 2.6,dt);
  s.x += u*s.speed*dt; s.z += v*s.speed*dt; s.y += s.rise*dt;
  s.travel += s.speed*dt;
  s.pitch += (Math.atan2(s.rise,Math.max(8,s.speed))*.55-s.pitch)*ease(3,dt);

  const floor = land.floor(s.x,s.z);
  if (s.y > floor) return true;
  s.y = floor;
  if (down && s.least(s.x,s.z) === undefined && s.firm()) {
    s.aloft = false;
    s.speed = Math.min(s.speed,12);
  } else s.rise = Math.max(s.rise,down ? .6 : 0);
  return true;
}
