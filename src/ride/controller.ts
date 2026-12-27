import { buildShow } from '../built/show.ts';
import { sites, westGate } from '../built/index.ts';
import { villages } from '../village/scene.ts';
import { clearRolls } from '../fields/bales.ts';
import { clearSettlement as clearWalls } from '../built/collide.ts';
import { clearRails, staircase } from '../stair/index.ts';
import { BERTH } from '../stair/course.ts';
import { clearance, clearStems, walkStems } from '../forest/stems.ts';
import { SALT } from '../seed.ts';
import { bike } from './bike.ts';
import { ufo } from './ufo.ts';
import { sup } from './sup.ts';
import { glider } from './glider.ts';
import { horse } from './horse.ts';
import { winged } from './akbuzat/ride.ts';
import { Loose, type Note } from './akbuzat/loose.ts';
import * as THREE from 'three/webgpu';
import type { Vec4 } from '../types.ts';
import type { FlyControls } from '../controls.ts';
import { bank, course } from '../river/course.ts';
import { coverAt, heightAt, kindAt, roadDistance } from '../valley.ts';
import { Motion, clamp, dismount, ease, type Input, type Land, type Mode, type Point } from './rules.ts';
import { illuminate } from './light.ts';

export interface Vehicle {
  body: THREE.Group;
  extras?: THREE.Object3D[];
  back: number;
  focus: number;
  /** Metres the camera rides to the right of it: straight behind, a cloak hid the whole horse. */
  side?: number;
  /** Where it is on that way now (chase). */
  beside?: number;
  pose(dt: number): void;
  reset?(): void;
  shoot?(camera: THREE.Camera, x: number, y: number): void;
}
export type Factory = (state: Motion, phone: boolean, salt?: number) => Vehicle;
const factories: Record<Mode, Factory> = { bike, horse, akbuzat: winged, glider, sup, ufo };
export const modes = Object.keys(factories) as Mode[];

export function wet(x: number, z: number) {
  const b = bank(x,z);
  return b ? b.d <= 0 : kindAt(x,z) === 4 || coverAt(x,z,3) > 127;
}

export interface Rig { state: Motion; vehicle: Vehicle; root: THREE.Group; before: () => void }

/** Which way to turn from a wall that pushes along (nx,nz): 1 or -1, the nearer way along it. */
const aside = (yaw: number, nx: number, nz: number) => Math.cos(yaw)*nx-Math.sin(yaw)*nz > 0 ? -1 : 1;

const flank = { x: 0, z: 0 };

export class Rides {
  onChange?: () => void;
  onShot?: () => void;
  /** A voice or a splash at a place, for the sound. */
  onCry?: (what: string, x: number, z: number) => void;
  /** What Akbuzat has just done, for the line on the page. */
  onNote?: (note: Note) => void;
  readonly loose = new Loose(this);
  readonly c: FlyControls;
  private clearSite?:ReturnType<typeof sites>['clear'];
  private show?:ReturnType<typeof buildShow>;
  private updateVillage: () => void;
  readonly scene: THREE.Scene;
  readonly land: Land;
  readonly cover: Vec4;
  // Keep one rig per visited mode. Rebuilding on each switch would leave more attributes
  // in the renderer upload tracker and compile materials again on a phone.
  private built = new Map<Mode,Rig>();
  current?: Rig;
  private frozen = false;
  private follow = false;
  private rolling = false;
  private parked?: Point;
  private cameraY = 0;
  private seatY = 0;

  constructor(c: FlyControls, scene: THREE.Scene, cover: Vec4) {
    this.cover = cover;
    this.c = c;
    const built=sites(scene,c.camera,c.groundAt ?? heightAt);
    c.groundAt=built.floor;
    this.clearSite=built.clear;
    c.solid = p => { clearRolls(p,p.y-c.eye); walkStems(p,c.camera.near,c.baseFov,c.camera.aspect); clearWalls(p,.35); built.clear(p,.35); clearRails(p,BERTH,p.y-c.eye); };
    this.scene = scene;
    this.show=buildShow(c,scene);
    const village = westGate(()=>villages(scene,c.camera)), stairs = staircase(scene,c.camera);
    this.updateVillage = () => { village(); stairs(); built.update(); };
    this.land = {
      floor: c.groundAt ?? heightAt, road: roadDistance, wet, river: course, tops: (x,z) => coverAt(x,z,0),
      water(x,z) {
        const b = bank(x,z);
        return b && b.d < -2 ? b.level : NaN;
      },
    };
    let down: PointerEvent | undefined;
    c.dom.addEventListener('pointerdown', e => { if (!e.button) down = e; });
    c.dom.addEventListener('pointerup', e => {
      if (!down || down.pointerId !== e.pointerId || e.button) return;
      const tap = c.locked || Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)<9;
      down = undefined;
      if (!tap || !this.current?.vehicle.shoot) return;
      this.onShot?.();
      const b = c.dom.getBoundingClientRect();
      this.current.vehicle.shoot(c.camera,c.locked ? 0 : 2*(e.clientX-b.left)/b.width-1,
        c.locked ? 0 : 1-2*(e.clientY-b.top)/b.height);
    });
  }

  showPreview(on: boolean) {
    const root = this.current?.vehicle.body.parent;
    if (root && this.frozen) root.visible = on;
  }

  get state() { return this.current?.state; }

  leave(walk: boolean) {
    this.show?.cancel(); // (first back to where he stood, then away)
    if (!this.current) return false;
    const { state, root } = this.current, c = this.c;
    c.settle();
    c.sight.set(0,0,0);
    const p = dismount(state,this.land,walk);
    if (!this.loose.left(this.current,p)) root.removeFromParent();
    this.current = undefined;
    this.frozen = this.rolling = false;
    // The eye comes from behind the vehicle to the walker's head over most of a second; it was one cut (WALK1-MOMENTS, 26 Dec 2026).
    if (walk) c.trailFrom(p);
    c.camera.position.set(p.x,p.y,p.z);
    c.walking = walk; // (he goes on looking where the eye looked: the hill jumped aside at every landing)
    c.velocity.set(0,0,0);
    c.vy = c.held = c.lift = 0;
    c.jumped = false;
    this.onChange?.();
    return true;
  }

  /** The one of his kind that is built, or a new one, put into the state given. */
  ready(mode: Mode, state: Motion): Rig {
    const rig = this.built.get(mode);
    if (!rig) return this.rig(mode,state);
    Object.assign(rig.state,state);
    rig.vehicle.reset?.();
    return rig;
  }

  private rig(mode: Mode, state: Motion): Rig {
    const vehicle = factories[mode](state,this.c.touchMode,SALT);
    const root = new THREE.Group();
    root.userData.airborne = mode === 'glider' || mode === 'ufo' || mode === 'akbuzat';
    root.add(vehicle.body,...(vehicle.extras ?? []));
    const rig = { state, vehicle, root, before: illuminate(root,this.cover) };
    this.built.set(mode,rig);
    return rig;
  }

  /** Builds every vehicle and its shaders ahead, one at a time: built at the first press, the page stood still for half a second. */
  async warm(prepare: (o: THREE.Object3D) => Promise<void>) {
    for (const mode of modes) {
      if (this.built.has(mode) || (mode === 'sup' && !course.length)) continue;
      const { x,y,z } = this.c.camera.position;
      const { vehicle, root } = this.rig(mode,new Motion(mode,{x,y:y-this.c.eye,z,yaw:this.c.yaw},this.land));
      vehicle.pose(0);
      root.updateMatrixWorld(true);
      const culled: THREE.Object3D[] = []; // (it stands wherever he looks: a compile skips what is out of view)
      root.traverse(o => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
      try { await prepare(root); } finally { for (const o of culled) o.frustumCulled = true; }
    }
  }

  select(mode: Mode, start?: Point) {
    const c = this.c, make = factories[mode];
    if (this.parked && start) return;
    if (!make || (mode === 'sup' && !course.length)) return;
    if (!start && this.state?.mode === mode) return;
    this.parked = undefined;
    this.leave(false);
    c.settle();
    const { x,y,z } = c.camera.position;
    const state = new Motion(mode,start ?? {x,y:y-c.eye,z,yaw:c.yaw},this.land);
    this.loose.forget(mode);
    this.mount(this.ready(mode,state),x,z,!!start);
  }

  /** He sits on it now; the eye comes from (x,z), or jumps with him. */
  mount(rig: Rig, x: number, z: number, jump = false) {
    const c = this.c, state = rig.state;
    this.current = rig;
    rig.root.visible = true;
    this.scene.add(rig.root);
    rig.vehicle.pose(0);
    rig.before();
    c.walking = false;
    c.velocity.set(0,0,0);
    const {x:pitch,y:yaw}=c.camera.rotation; // (what is on the screen: he may still be turning from the last change)
    c.yaw = state.yaw;
    c.pitch = -.19;
    this.chase(0);
    // A preview or a trip to a distant river is a change of place. A local mount is continuous.
    if (jump || Math.hypot(x-state.x,z-state.z)>40) c.leap();
    else c.mount(yaw,pitch);
    this.onChange?.();
  }

  // Advance the same input path as live play, then stop both simulation and articulation.
  preview(mode: Mode, start: Point, seconds: number, follow: boolean, rolling: boolean) {
    this.select(mode,start);
    if (!this.current) return;
    for (let i=0; i<Math.round(seconds*60) && this.current; ++i) this.update(1/60,true);
    this.frozen = true;
    this.follow = follow;
    this.rolling = rolling;
    this.current?.before();
    if (!this.current) {
      const {x,y,z} = this.c.camera.position;
      this.parked = {x,y,z,yaw:this.c.yaw};
    }
  }

  update(dt: number, preview = false) {
    this.updateVillage();
    if (this.show?.frame()) return true;
    if (this.loose.frame(dt)) return true;
    if (this.parked) {
      if (this.follow) {
        const {x,y,z,yaw}=this.parked;
        this.c.camera.position.set(x,y,z);
        this.c.yaw=yaw;
        this.c.pitch=-.19;
      }
      return true;
    }
    if (!this.current) return false;
    if (this.frozen && !this.rolling) {
      if (this.follow) {
        this.c.yaw = this.current.state.yaw;
        this.c.pitch = -.19;
        this.chase(0);
      }
      return true;
    }
    const { state:s, vehicle, before } = this.current, c = this.c;
    const key = (code: string) => Number(c.keys.has(code));
    const input = (!preview && this.loose.lead(dt)) || {
      drive: preview || this.rolling ? 1 : clamp(key('KeyW')-key('KeyS')+c.analog.z),
      turn: clamp(key('KeyD')-key('KeyA')+c.analog.x),
      lift: clamp(key('Space')-key('ControlLeft')-key('ControlRight')+c.analog.y),
      fast: c.run || c.keys.has('ShiftLeft') || c.keys.has('ShiftRight'),
    };
    if (!this.current) return true; // (Akbuzat has just thrown him)
    before();
    const yaw = s.yaw;
    if (this.move(s,input,dt)) { this.leave(true); return true; }
    if (this.rolling) { c.yaw=s.yaw; c.pitch=-.19; }
    else c.yaw += s.yaw-yaw;
    c.pitch = clamp(c.pitch,-1.2,.55);
    vehicle.pose(dt);
    this.chase(dt);
    return true;
  }

  /** One frame of a vehicle over the land, round trunks, walls and rolls. True: it has come to rest and he may step off. */
  move(s: Motion, input: Input, dt: number) {
    const n = Math.max(1,Math.ceil(dt*60));
    for (let i=0; i<n; ++i) {
      const { x, z } = s;
      s.step(dt/n,input);
      if (s.manner==='bike' || s.manner==='horse') {
        // (he brushes past a trunk and loses a little pace; a wall stops him)
        if (clearStems(s,.45,0)) s.speed*=.97;
        if (clearWalls(s,.75) || this.clearSite?.(s,.75)) s.speed=0;
        clearRolls(s,s.y,.6); // (a straw roll is ridden round, not stopped at)
        const [px,pz]=[s.x,s.z];
        if (clearRails(s,.75)) { // (along the rails at a walk; square into them he turns aside, a bicycle never stands still)
          s.speed=Math.min(s.speed,2.5);
          if (Math.hypot(s.x-x,s.z-z)<.4*s.speed*dt/n) s.yaw+=aside(s.yaw,s.x-px,s.z-pz)*1.6*dt/n;
        }
      }
      if (s.stopped) return true;
    }
    return false;
  }

  private chase(dt: number) {
    if (!this.current) return;
    const {state:s,vehicle:v} = this.current, c = this.c;
    // Keep the wings and saucer rim inside a portrait viewport.
    const span = s.mode === 'glider' ? 5.8 : s.mode === 'ufo' ? 3.8 : 3.6*s.spread;
    const back = Math.max(v.back,span/(Math.max(.3,c.camera.aspect)*Math.tan(c.baseFov*Math.PI/360)));
    const distance = back*Math.cos(c.pitch);
    // (less beside a tall window's middle: there the rider would leave the picture)
    let want = (v.side ?? 0)*Math.min(1,c.camera.aspect);
    // (nor along a house: one step to the side and the lens would be in its wall)
    if (want) for (const d of [0,.5,1]) {
      [flank.x,flank.z] = [s.x+Math.sin(c.yaw)*distance*d+Math.cos(c.yaw)*want,s.z+Math.cos(c.yaw)*distance*d-Math.sin(c.yaw)*want];
      if (clearWalls(flank,.4)) { want = 0; break; }
    }
    const side = v.beside = dt && v.beside !== undefined ? v.beside+(want-v.beside)*ease(4,dt) : want;
    const x = s.x+Math.sin(c.yaw)*distance+Math.cos(c.yaw)*side, z = s.z+Math.cos(c.yaw)*distance-Math.sin(c.yaw)*side;
    const floor = this.land.floor(x,z)+.8;
    const y = s.y+v.focus-Math.sin(c.pitch)*back;
    // (in the air it falls and climbs with him: in a stoop he left the picture)
    if (dt && s.manner === 'glider') this.cameraY += (s.y-this.seatY)*.85;
    this.seatY = s.y;
    this.cameraY += (Math.max(floor,y)-this.cameraY)*(dt ? ease(8,dt) : 1);
    const eye = c.camera.position.set(x,Math.max(floor,this.cameraY),z);
    if (s.manner==='bike' || s.manner==='horse') {
      clearStems(eye,clearance(c.camera.near,c.baseFov,c.camera.aspect),0);
      c.sight.set(s.x,s.y+v.focus,s.z).sub(eye).multiplyScalar(.85);
    } else c.sight.set(0,0,0);
  }
}
