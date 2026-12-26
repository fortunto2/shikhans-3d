import { SALT } from '../seed.ts';
import { bike } from './bike.ts';
import { ufo } from './ufo.ts';
import { sup } from './sup.ts';
import { glider } from './glider.ts';
import { horse } from './horse.ts';
import * as THREE from 'three/webgpu';
import type { Vec4 } from '../types.ts';
import type { FlyControls } from '../controls.ts';
import { bank, course } from '../river/course.ts';
import { coverAt, heightAt, kindAt, roadDistance } from '../valley.ts';
import { Motion, clamp, dismount, ease, type Land, type Mode, type Point } from './rules.ts';
import { illuminate } from './light.ts';

export interface Vehicle {
  body: THREE.Group;
  extras?: THREE.Object3D[];
  back: number;
  focus: number;
  pose(dt: number): void;
  reset?(): void;
  shoot?(camera: THREE.Camera, x: number, y: number): void;
}
export type Factory = (state: Motion, phone: boolean, salt?: number) => Vehicle;
const factories: Record<Mode, Factory> = { bike, horse, glider, sup, ufo };
export const modes = Object.keys(factories) as Mode[];

export function wet(x: number, z: number) {
  const b = bank(x,z);
  return b ? b.d <= 0 : kindAt(x,z) === 4 || coverAt(x,z,3) > 127;
}

interface Rig { state: Motion; vehicle: Vehicle; root: THREE.Group; before: () => void }

export class Rides {
  onChange?: () => void;
  onShot?: () => void;
  private c: FlyControls;
  private scene: THREE.Scene;
  private land: Land;
  readonly cover: Vec4;
  // Keep one rig per visited mode. Rebuilding on each switch would leave more attributes
  // in the renderer upload tracker and compile materials again on a phone.
  private built = new Map<Mode,Rig>();
  private current?: Rig;
  private frozen = false;
  private follow = false;
  private rolling = false;
  private parked?: Point;
  private cameraY = 0;

  constructor(c: FlyControls, scene: THREE.Scene, cover: Vec4) {
    this.cover = cover;
    this.c = c;
    this.scene = scene;
    this.land = {
      floor: c.groundAt ?? heightAt, road: roadDistance, wet, river: course,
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
    if (!this.current) return false;
    const { state, root } = this.current, c = this.c;
    const p = dismount(state,this.land,walk);
    root.removeFromParent();
    this.current = undefined;
    this.frozen = this.rolling = false;
    c.camera.position.set(p.x,p.y,p.z);
    c.yaw = p.yaw;
    c.walking = walk;
    c.velocity.set(0,0,0);
    c.vy = c.held = c.lift = 0;
    c.jumped = false;
    this.onChange?.();
    return true;
  }

  select(mode: Mode, start?: Point) {
    const c = this.c, make = factories[mode];
    if (this.parked && start) return;
    if (!make || (mode === 'sup' && !course.length)) return;
    if (!start && this.state?.mode === mode) return;
    this.parked = undefined;
    this.leave(false);
    const { x,y,z } = c.camera.position;
    const state = new Motion(mode,start ?? {x,y:y-c.eye,z,yaw:c.yaw},this.land);
    let rig = this.built.get(mode);
    if (!rig) {
      const vehicle = make(state,c.touchMode,SALT);
      const root = new THREE.Group();
      root.userData.airborne = mode === 'glider' || mode === 'ufo';
      root.add(vehicle.body,...(vehicle.extras ?? []));
      rig = { state, vehicle, root, before: illuminate(root,this.cover) };
      this.built.set(mode,rig);
    } else {
      Object.assign(rig.state,state);
      rig.vehicle.reset?.();
    }
    this.current = rig;
    rig.root.visible = true;
    this.scene.add(rig.root);
    rig.vehicle.pose(0);
    rig.before();
    c.walking = false;
    c.velocity.set(0,0,0);
    c.yaw = state.yaw;
    c.pitch = -.19;
    this.chase(0);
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
    const input = {
      drive: preview || this.rolling ? 1 : clamp(key('KeyW')-key('KeyS')+c.analog.z),
      turn: clamp(key('KeyD')-key('KeyA')+c.analog.x),
      lift: clamp(key('Space')-key('ControlLeft')-key('ControlRight')+c.analog.y),
      fast: c.run || c.keys.has('ShiftLeft') || c.keys.has('ShiftRight'),
    };
    before();
    const yaw = s.yaw;
    const n = Math.max(1,Math.ceil(dt*60));
    for (let i=0; i<n; ++i) {
      s.step(dt/n,input);
      if (s.landed) { this.leave(true); return true; }
    }
    if (this.rolling) { c.yaw=s.yaw; c.pitch=-.19; }
    else c.yaw += s.yaw-yaw;
    c.pitch = clamp(c.pitch,-1.2,.55);
    vehicle.pose(dt);
    this.chase(dt);
    return true;
  }

  private chase(dt: number) {
    if (!this.current) return;
    const {state:s,vehicle:v} = this.current, c = this.c;
    // Keep the wings and saucer rim inside a portrait viewport.
    const span = s.mode === 'glider' ? 5.8 : s.mode === 'ufo' ? 3.8 : 0;
    const back = Math.max(v.back,span/(Math.max(.3,c.camera.aspect)*Math.tan(c.baseFov*Math.PI/360)));
    const distance = back*Math.cos(c.pitch);
    const x = s.x+Math.sin(c.yaw)*distance, z = s.z+Math.cos(c.yaw)*distance;
    const floor = this.land.floor(x,z)+.75;
    const y = s.y+v.focus-Math.sin(c.pitch)*back;
    this.cameraY += (Math.max(floor,y)-this.cameraY)*(dt ? ease(8,dt) : 1);
    c.camera.position.set(x,Math.max(floor,this.cameraY),z);
  }
}
