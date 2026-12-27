import { FRUIT } from '../colonies.ts';
import { addCost, probe } from './bugs-perf.ts';
import { DataUtils, Vector2, Vector3, type StorageBufferAttribute, type WebGPURenderer } from 'three/webgpu';
import { SALT } from '../seed.ts';
import { mulberry32 } from '../noise.ts';
import { stemAt } from '../meadow/wind.ts';
import { weatherAt } from '../wind/field.ts';
import type { createGrass } from '../grass.ts';

export const mode = new URLSearchParams(location.search).get('bugs') ?? '';
export const only = (name: string) => !mode || mode === '1' || mode === name;
export const random = (key: number) => mulberry32(key ^ SALT)();
/** Wind in m/s at the menu's middle setting: the callers scale it themselves. */
const breeze = new Vector2();
export function windAt(x:number,z:number,t:number): Vector2 {
  const w = weatherAt(x,z,t);
  return breeze.set(w.x,w.y).multiplyScalar(w.speed*5.8);
}
export function strength(x:number,z:number,t:number) {
  return windAt(x,z,t).length()/7;
}

let source: { list: StorageBufferAttribute; ring: number } | undefined;
export function rememberFlowers(list: StorageBufferAttribute, ring: number) {
  source = { list, ring };
}

export class Stem {
  readonly root: Vector3;
  readonly lean: Vector3;
  readonly seed: number;
  readonly flutter: number;
  readonly species: number;
  readonly id: number;
  readonly visitor: number;
  constructor(f: Float32Array, h: Uint16Array, i: number) {
    this.root = new Vector3(f[i], f[i+1], f[i+2]);
    const half = (n: number) => DataUtils.fromHalfFloat(h[2*i+n]);
    const height = half(6);
    this.lean = new Vector3(.28*half(8)*height, height, .28*half(9)*height);
    this.seed = half(11);
    this.flutter = half(12);
    this.species = Math.floor(half(10));
    this.id = Math.imul(Math.floor(f[i]*5), 73856093) ^ Math.imul(Math.floor(f[i+2]*5), 19349663);
    this.visitor = random(this.id+18);
  }
  point(p: Vector3, t: number, wind: number, u = 1) {
    const { x, y, z } = this.root, v = this.lean;
    // (as the flower's own shader bends it, src/flowers.ts: with a wind of their own the bees sat beside the heads)
    const [a,b,c] = stemAt(x,z,t,this.flutter%1,.82,wind*(this.seed*.52+.7),v.y,true), k = u*u*v.y;
    return p.set(x + u*u*v.x + k*a, y + u*v.y + k*b, z + u*u*v.z + k*c);
  }
}

// Snapshot the compacted list, never wait for the GPU in the frame.
// Atomic append order changes, so pair and choose by world cell.
const GONE = 12; // m
export class Flowers {
  stems: Stem[] = [];
  bees: Route[] = [];
  flies: Route[] = [];
  private yaw = Infinity;
  private pending = false;
  private last = -1;
  private at = new Vector3(Infinity,0,0);
  async sample(renderer: WebGPURenderer, grass: ReturnType<typeof createGrass>, eye: Vector3, t: number, yaw: number) {
    // (he was put somewhere else: the flowers these visited are gone)
    if (this.stems.length && this.at.distanceTo(eye) > GONE) this.stems = this.bees = this.flies = [];
    if (!source || !grass.sampleable(source.ring) || this.pending || t-this.last < .25 ||
      (this.at.distanceToSquared(eye)<.36 && Math.abs(yaw-this.yaw)<.48 && t-this.last<3)) return;
    this.pending = true;
    this.at.copy(eye);
    this.yaw = yaw;
    this.last = t;
    try {
      const { list, ring } = source;
      const [data, stats] = await Promise.all([renderer.getArrayBufferAsync(list), grass.stats()]);
      if (this.at.distanceTo(eye) > GONE) return; // (read where he no longer is)
      const start = probe ? performance.now() : 0;
      const f = new Float32Array(data), h = new Uint16Array(data);
      const stems: Stem[] = [];
      for (let i=0; i<stats[ring].kept*8; i+=8) {
        if (h[2*i+7] < 0x3800) continue; // half-float size < 0.5, including leafy herbs
        const stem = new Stem(f,h,i); if (stem.species !== FRUIT) stems.push(stem);
      }
      this.stems = stems.sort((a,b)=>a.id-b.id);
      if (only('bee')) this.bees = routes(stems,mode==='bee');
      if (only('butterfly')) this.flies = routes(stems,mode==='butterfly',true);
      if (probe) addCost(start);
    } catch (error) {
      this.last = t+2; // (walking they ask again in two seconds, standing in five)
      console.warn('The flowers could not be read, the insects try again soon',error);
    } finally {
      this.pending = false;
    }
  }
}

// Each patch keeps its foragers when another tile enters the view.
// Cycle through a short neighbourhood instead of crossing the meadow in one hop.
export type Route = { stops: Stem[]; phase: number; big: boolean };
export function routes(stems: Stem[], dense: boolean, butterfly=false) {
  const jobs: Route[] = [];
  for (const a of stems) {
    if (random(a.id+(butterfly?71:0)) > (dense ? .33 : butterfly?.023:.055)) continue;
    const stops = [a];
    for (const b of stems) {
      const d = a.root.distanceToSquared(b.root);
      if (d>.05 && d<1.65) stops.push(b);
      if (stops.length===4) break;
    }
    if (stops.length>1) jobs.push({ stops, phase: random(a.id+7), big: a.seed<.43 });
  }
  return jobs;
}

export function visit(route: Route, p: Vector3, q: Vector3, t: number, wind: number, butterfly=false, companion=0) {
  const { stops, phase } = route;
  const nominal = 2.55+2.9*phase, period = nominal+(butterfly?3.4:1.45)+.78;
  const time = t+phase*31+companion*.67, i = Math.floor(time/period)+companion, s = time%period;
  const a = stops[i%stops.length], b = stops[(i+1)%stops.length];
  const flow = windAt(a.root.x,a.root.z,t);
  const dx = flow.x*wind/7, dz = flow.y*wind/7;
  // Sample the scheduled departure, not the current flutter. Delay launch
  // through the crest without restarting a flight midway to the next head.
  const peak = strength(a.root.x,a.root.z,t-s+nominal)*wind;
  const rest = nominal+(peak>.83?.55:peak<.3?-.55:0);
  const travel = period-rest-.78;
  const u = Math.max(0, Math.min(1,(s-rest)/travel));
  const height = Math.sin(Math.PI*u);
  const hover = Math.min(1, Math.max(0,(s-rest)*6), (period-s)/.28);
  const angle = 10*phase+1.4*time+2*companion;
  a.point(p,t,wind);
  b.point(q,t,wind);
  const heading = Math.atan2(q.x-p.x,q.z-p.z);
  p.lerp(q,u*u*(3-2*u));
  const weave = butterfly?.21:.052;
  p.x += .005*Math.sin(angle) + height*(weave*Math.sin(5*time)+dx*.13)+.009*hover*Math.cos(17*time);
  p.z += .005*Math.cos(angle) + height*(weave*Math.cos(4*time)+dz*.145)+.009*hover*Math.sin(13*time);
  // High clumps of crown vetch stand above the terminal fork.
  const lift = (a: Stem) => a.species===8?.028:a.species===1?.026:.012;
  p.y += (1-u)*lift(a)+u*lift(b) + hover*(.074+.008*Math.sin(16*time)) + height*(butterfly?.46+.105*Math.sin(9*time):.185);
  const crawl = angle+Math.PI;
  const delta = heading+.36*Math.sin(5*time)-crawl;
  const yaw = crawl + hover*Math.atan2(Math.sin(delta),Math.cos(delta));
  return { flying:hover>.15, yaw, a, load: (1-hover)*Math.min(1,s*7) };
}

