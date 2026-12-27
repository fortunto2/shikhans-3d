import test from 'node:test';
import assert from 'node:assert/strict';
import { land } from '../moves-real.mjs';
const { follow, place, passable } = await import('./follow.ts');
const { residents } = await import('./habitat.ts');

const dt = 1/60, nobody = { x: 1e5, z: 1e5, loud: 1 };
const herd = () => residents().filter(a => a.kind === 'horse' && !a.drink);
const run = (all, lead, seconds, eye = nobody, each) => {
  for (let t = 0; t < seconds; t += dt) { all.forEach((a,i) => follow(a,i,lead,eye,dt)); each?.(t); }
};
const off = (a, p) => Math.hypot(a.x-p.x,a.z-p.z);

test('the herd comes to him, stands around him and does not stand in one another', () => {
  const all = herd(), lead = { x: -1330, z: 700, yaw: 0, speed: 0, rider: false };
  assert.ok(all.length >= 4);
  run(all,lead,60);
  for (const [i,a] of all.entries()) {
    assert.ok(off(a,lead) < 16,`${i}: ${off(a,lead)} m from him`);
    assert.ok(a.herd.pace === 0 && !land.wet(a.x,a.z));
    for (const b of all) if (a !== b) assert.ok(off(a,b) > 2.5,'two in one place');
  }
});

test('they gallop after him, smoothly, and stay where he left them', () => {
  const all = herd(), lead = { x: -1400, z: 640, yaw: -1.2, speed: 8, rider: true };
  let jump = 0, spin = 0;
  const last = all.map(a => ({ ...a }));
  run(all,lead,30,{ x: lead.x, z: lead.z, loud: 1 },() => {
    lead.x -= 8*dt*Math.sin(lead.yaw); lead.z -= 8*dt*Math.cos(lead.yaw);
    all.forEach((a,i) => { jump = Math.max(jump,off(a,last[i])); const d = a.yaw-last[i].yaw; spin = Math.max(spin,Math.abs(Math.atan2(Math.sin(d),Math.cos(d)))); last[i] = { ...a }; });
  });
  for (const a of all) assert.ok(off(a,lead) < 45,`${off(a,lead)} m behind`);
  assert.ok(jump < 17*dt && spin < .2,`${jump} ${spin}`);
  const at = all.map(a => ({ x: a.x, z: a.z }));
  run(all,undefined,5);
  all.forEach((a,i) => assert.ok(off(a,at[i]) < .01 && a.hx === a.x && !a.herd.on));
});

test('one on foot may come near them while he is there; too near, or without him, they are wild again', () => {
  const all = herd(), lead = { x: -1410, z: 610, yaw: 0, speed: 0, rider: false }, a = all[0];
  const at = m => ({ x: a.x+m, z: a.z, loud: 1 });
  assert.ok(follow(a,0,lead,at(10),dt));
  assert.ok(!follow(a,0,lead,at(4),dt));
  assert.ok(follow(a,0,{ ...lead, rider: true },at(4),dt));
  assert.ok(!follow(a,0,{ ...lead, x: 900 },at(10),dt));
});

test('they do not go into the river after him', () => {
  const all = herd(), far = { x: -2900, z: -150, yaw: 1.5, speed: 0, rider: true };
  all.forEach((a,i) => { a.x = -2380; a.z = -300+4*i; });
  const from = all.filter(a => passable(a.x,a.z));
  assert.ok(from.length > 2);
  run(from,far,60,nobody,() => from.forEach(a => assert.ok(!land.wet(a.x,a.z))));
  assert.ok(place(0,far).x < -2850);
});
