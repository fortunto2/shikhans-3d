import { DataTexture, LinearFilter, RepeatWrapping, Vector2 } from 'three/webgpu';
import { float, sin, texture, uniform, vec2 } from 'three/tsl';
import { terrainWind, shelterAt } from './shelter.ts';
import { SEED } from '../seed.ts';
import type { Float, Vec2 } from '../types.ts';

const phase = ((SEED - 1) * .618033989 % 1) * Math.PI * 2;
export const windClock = uniform(0), strength = uniform(1);
const heat = uniform(1);
const strong = 1.48;
export function setWind(control: { value: number }, level: 0 | 1 | 2) {
  control.value = level === 2 ? strong : level;
}
const setting = new URLSearchParams(location.search).get('wind');
export const initialWind = setting === '2' ? strong : setting === '0' ? 0 : 1;
export const drift = new Vector2();

export function updateWind(t: number, hour: number, scale: number) {
  // Integrate the turning mean for clouds and wavelets. A menu change
  // should stop the weather in place without resetting the cloud bank.
  const turn = Math.sin(t*.067 + phase)*.23;
  const travel = (t - windClock.value)*advection*scale;
  drift.x += travel*(dx-dz*turn);
  drift.y += travel*(dz+dx*turn);
  windClock.value = t;
  strength.value = scale;
  heat.value = .58 + .42 * Math.cos((hour - 15) * Math.PI / 12);
}

// Taylor's frozen turbulence. Advect four bowed fronts, with finer
// streaks and eddies baked in their moving frame. Whole periods at the seam.
const n = 384, dx = -.922, dz = -.388, tau = 2*Math.PI;
const length = 182, advection = 5, fronts = 4;
const data = new Uint8Array(n*n*4);
for (let j = 0, k = 0; j < n; j++) {
  const b = tau * j/n, bow = Math.sin(3*b + phase)*.61, twist = Math.sin(24*b)*.42;
  for (let i = 0; i < n; i++, k += 4) {
    const a = tau*i/n;
    const lane = Math.sin(19*b + 2*a + Math.sin(6*b-a));
    const wave = fronts*a + 2.2 + bow + lane*.22 + .39*Math.sin(a+2*b);
    // Phase decreases as the front passes, with a faster rise on the
    // leading edge and a broader tail as the pressure falls away.
    const width = .85 + .17*Math.cos(wave);
    const front = Math.min(1, Math.max(0, .5 + (Math.sin(wave)-.24)/width));
    const shear = Math.sin(11*a - twist);
    const ripple = .13*Math.sin(22*a + 5*b + 1.7*lane);
    const speed = .38 + .14*Math.sin(a+b) + ripple*(1-front) + front*front*(3-2*front)*(.63+.26*lane+.29*shear);
    data[k] = Math.round(speed*150);
    data[k+1] = Math.round(128 + 53*Math.sin(31*a+31*b+lane) + 33*Math.cos(23*a-45*b) + 40*Math.sin(8*a+15*b));

    // Age since the trailing edge. Store a continuous decay envelope
    // instead of interpolating a sawtooth across that edge.
    const age = ((-wave/tau + 6) % 1) * length/(fronts*advection);
    data[k+3] = Math.round(255 * Math.min(1,age*2) * Math.exp(-age*.46));
  }
}
// At a stationary root time runs towards decreasing columns. Filter the
// moving pressure once, not per blade. One warmup lap gives a periodic
// spring, without ever re-triggering neighbouring plants at a phase wrap.
const step = length / (advection*n), omega = 2*Math.PI*1.05, damping = .36*omega;
const frequency = Math.sqrt(omega*omega-damping*damping);
const decay = Math.exp(-step*damping);
const c = decay*Math.cos(step*frequency), s = decay*Math.sin(step*frequency)/frequency;
for (let j = 0; j < n; j++) {
  let angle = 0, velocity = 0;
  for (let i = n*2-1; i >= 0; i--) {
    const k = 4*(j*n + i%n);
    const load = (data[k]/150)**2, error = angle-load;
    // Exact step of the damped oscillator with load held for one texel.
    angle = load + (c+damping*s)*error + s*velocity;
    velocity = (c-damping*s)*velocity - omega*omega*s*error;
    if (i<n) data[k+2] = Math.round(Math.min(255, Math.max(0, angle*96)));
  }
}
const tile = new DataTexture(data,n,n);
tile.magFilter = tile.minFilter = LinearFilter;
tile.wrapS = tile.wrapT = RepeatWrapping;
tile.needsUpdate = true;

// Cloud UVs run opposite to the air. Keep the mean basis fixed so a
// small turn cannot whip a front across a distant hillside.
export function weather(p: Vec2, t: Float) {
  const u = p.x.mul(dx).add(p.y.mul(dz)).sub(t.mul(advection)).add(phase*13).div(length);
  const v = p.y.mul(dx).sub(p.x.mul(dz)).div(128);
  const q = texture(tile, vec2(u,v).add(.5/n)).level(float(0));
  const terrain = terrainWind(p);
  const exposure = heat.mul(terrain.x.mul(1/180).add(1));
  const speed = q.x.mul(255/150).mul(exposure);
  const cross = sin(t.mul(.067).add(phase)).mul(.23).add(q.y.sub(128/255).mul(.32)).add(terrain.y.mul(1/230));
  const pressure = q.z.mul(255/96).mul(exposure).mul(exposure);
  return { speed, pressure, release: q.w.mul(heat), direction: vec2(float(dx).sub(cross.mul(dz)), cross.mul(dx).add(dz)) };
}

/** Horizontal velocity in m/s, world x,z. */
export function windNode(x: Float, z: Float, t: Float): Vec2 {
  const w = weather(vec2(x, z), t);
  return w.direction.mul(w.speed.mul(5.8).mul(strength));
}

/** `weather` on the processor, for what flies or sits in the meadow. x and y are the direction, in lengths of the mean one. */
export function weatherAt(x: number, z: number, t: number) {
  const u = (x*dx + z*dz - advection*t + phase*13)*n/length, v = (z*dx - x*dz)*n/128;
  const i = Math.floor(u), j = Math.floor(v), f = u-i, g = v-j;
  const at = (a: number, b: number) => (((b%n+n)%n)*n+(a%n+n)%n)*4;
  const a = at(i,j), b = at(i+1,j), c = at(i,j+1), d = at(i+1,j+1);
  const sample = (k: number) => (data[a+k]*(1-f)+data[b+k]*f)*(1-g)+(data[c+k]*(1-f)+data[d+k]*f)*g;
  const terrain = shelterAt(x,z), exposure = heat.value * (terrain.x/180+1);
  const cross = Math.sin(t*.067 + phase)*.23 + (sample(1)-128)*.32/255 + terrain.y/230;
  return { speed: sample(0)/150*exposure, pressure: sample(2)/96*exposure*exposure, x: dx - dz*cross, y: dz + dx*cross };
}

export function windAt(x: number, z: number, t: number): Vector2 {
  const w = weatherAt(x,z,t);
  return new Vector2(w.x, w.y).multiplyScalar(w.speed*5.8*strength.value);
}
