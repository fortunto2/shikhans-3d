import test from 'node:test';
import assert from 'node:assert/strict';
import { land, controls } from '../../moves-real.mjs';
import { PATIENCE } from './wild.ts';

// The whole acquaintance on the real land: called, walked up to, ridden, thrown into the river, out on the bank, loose again.
test('Akbuzat is caught, carries, throws his rider into the river and is loose again', () => {
  const dt = 1/60, c = controls(300,900,0), r = c.rides, notes = [];
  r.onNote = n => notes.push(n);
  const step = () => { c.update(dt); c.follow(dt); };
  step();
  assert.ok(!r.loose.sought && r.loose.call());
  const horse = r.loose.rig.state;
  assert.equal(r.loose.sought,horse,'no beam over him');
  assert.ok(Math.hypot(horse.x-300,horse.z-900) < 280);
  assert.ok(horse.loose && !land.wet(horse.x,horse.z));
  c.keys.add('KeyW');
  let t = 0;
  for (; t < 120 && !r.state; t += dt) { const p = c.camera.position; c.yaw = Math.atan2(p.x-horse.x,p.z-horse.z); step(); }
  assert.equal(r.state,horse,'not caught in two minutes of walking');
  assert.ok(!r.loose.sought,'the beam stays over one who is ridden');
  assert.ok(!horse.loose && notes.at(-1) === 'caught');
  c.keys.clear(); c.keys.add('KeyW');
  for (t = 0; t < 20; t += dt) step();
  assert.equal(r.state,horse);
  r.loose.ridden = PATIENCE-31;
  for (t = 0; t < 200 && r.state; t += dt) step();
  assert.ok(!r.state && notes.join() === 'caught,restless,homeward,thrown',notes.join()+' '+t);
  assert.ok(land.wet(c.camera.position.x,c.camera.position.z));
  c.keys.clear();
  let jump = 0; const last = c.camera.position.clone();
  for (t = 0; t < 14; t += dt) { step(); jump = Math.max(jump,last.distanceTo(c.camera.position)); last.copy(c.camera.position); }
  const p = c.camera.position;
  assert.ok(c.walking && !land.wet(p.x,p.z) && Math.abs(p.y-land.floor(p.x,p.z)-c.eye) < .3,'not on the bank');
  assert.ok(jump < .4,'the eye jumped '+jump);
  assert.ok(horse.loose && Math.hypot(horse.x-p.x,horse.z-p.z) > 30);
});

test('let go he stays by and lets himself be taken again; another ride leaves him alone', () => {
  const dt = 1/60, c = controls(300,900,0), r = c.rides;
  c.update(dt); r.loose.call();
  const s = r.loose.rig.state;
  c.camera.position.set(s.x+1,land.floor(s.x+1,s.z)+c.eye,s.z);
  c.update(dt); c.update(dt);
  assert.equal(r.state,s);
  r.leave(true);
  assert.ok(s.loose && r.loose.rig.root.parent);
  r.select('bike');
  assert.equal(r.state.mode,'bike');
  assert.ok(r.loose.rig.root.parent);
});
