import { heightAt, coverAt, kindAt } from '../valley.ts';
import { bank } from '../river/course.ts';
import { type Animal, abs, atan2, cos, hypot, max, min, sin } from './habitat.ts';

/** Akbuzat, for the valley's own horses: they are his herd (Rustam, 2026-12-28). `rider`: the visitor is on his back. */
export interface Leader { x: number; z: number; yaw: number; speed: number; rider: boolean }

const HEAR = 600; // m: from this far they come to him
const WALK = 1.3, GALLOP = 9.5, UNSEEN = 16; // m/s; the last is for one nobody can see, who has fallen behind
const FEAR = 6; // m: one on foot may come this near while he is with them
const STEP = 1.8; // m of the drawn trot: longer strides at a gallop, not faster legs

/** Ground a horse of the herd crosses: roads too, unlike a grazing one; no water, no thick wood. */
export const passable = (x: number, z: number) =>
  kindAt(x,z) !== 4 && coverAt(x,z,3) < .35 && coverAt(x,z,0) < 12 && (bank(x,z)?.d ?? 30) > 1;

/** Each has a place of his own around him, the same whichever way he turns; on the move they all fall in behind. */
export function place(i: number, lead: Leader) {
  const r = 6+1.4*i, a = 2.4*i+.7, back = 7*min(1,lead.speed/5);
  return { x: lead.x+r*sin(a)+back*sin(lead.yaw), z: lead.z+r*cos(a)+back*cos(lead.yaw) };
}

const bend = (a: number) => atan2(sin(a),cos(a));

/** One frame of horse number `i`. True: he goes with the herd now and has been moved; false: he lives as before. */
export function follow(a: Animal, i: number, lead: Leader | undefined, eye: { x: number; z: number; loud: number }, dt: number): boolean {
  const h = a.herd;
  const far = lead ? hypot(lead.x-a.x,lead.z-a.z) : Infinity, seen = hypot(eye.x-a.x,eye.z-a.z);
  if (!lead || far > HEAR || a.flight > 0 || (!lead.rider && seen < FEAR*eye.loud)) {
    h.pace = 0;
    return h.on = false;
  }
  h.on = true;
  const to = place(i,lead), gap = hypot(to.x-a.x,to.z-a.z);
  // (he has his place until the leader has gone some way off, and not all start at once)
  if (h.going ? gap < .8 : gap > 4+(i%3)) h.going = !h.going;
  h.rest = max(0,h.rest-dt);
  const want = !h.going || h.rest ? 0 : min(seen > 280 ? UNSEEN : GALLOP,max(WALK,.45*gap));
  h.pace += (want-h.pace)*min(1,dt*(want > h.pace ? 1.3 : 3));
  if (h.pace < .15) { h.pace = 0; return true; }
  // Around the leader, not through him.
  let yaw = atan2(a.x-to.x,a.z-to.z);
  const near = hypot(lead.x-a.x,lead.z-a.z), side = bend(atan2(a.x-lead.x,a.z-lead.z)-yaw);
  if (near < 5 && gap > near && abs(side) < 1) yaw += (side > 0 ? -1 : 1)*(1.1-abs(side)*.6);
  const turn = bend(yaw-a.yaw), step = h.pace*dt*max(.25,cos(turn));
  a.yaw += max(-1,min(1,turn*4))*dt*2.6;
  const ground = heightAt(a.x,a.z);
  let moved = false;
  for (const da of [0,.6,-.6,1.3,-1.3]) {
    const x = a.x-step*sin(a.yaw+da), z = a.z-step*cos(a.yaw+da);
    if (!passable(x,z) && passable(a.x,a.z) || abs(heightAt(x,z)-ground) > step*.8+.002) continue;
    a.yaw += da*min(1,dt*5);
    a.x = a.hx = x; a.z = a.hz = z; // (where he leaves them they stay)
    a.travel += step*STEP/max(STEP,h.pace/2.4);
    moved = true;
    break;
  }
  if (a.drink && passable(a.x,a.z)) a.drink = false;
  // At a river or a wood he cannot pass he stops and looks after him, and tries again later.
  h.clock += dt;
  if (!moved || h.clock > 3) {
    if (!moved || (h.gap-gap < .8 && lead.speed < 3)) h.rest = 2.5+i%3;
    h.clock = 0; h.gap = gap;
  }
  return true;
}
