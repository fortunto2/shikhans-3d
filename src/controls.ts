import { Eye } from './eye.ts';
import * as THREE from 'three/webgpu';

// Free-fly camera: click to capture the mouse, WASD move, Space up, Ctrl down, Shift faster. Holding the right mouse
// button zooms in 5x (binoculars).
// Fullscreen is the browser's (F11) or the settings menu's button, as in last-stand: a click only captures the mouse,
// and Esc releases it (the settings menu opens) and leaves fullscreen. It used to go fullscreen on every capture, take
// F11 over and lock the keyboard (Esc opened the menu inside fullscreen): leaving fullscreen took two presses (the
// menu's Resume went straight back in), and screenshots of the fullscreen window sometimes didn't work (the user).
// Ctrl+W can't be blocked by a page: a "leave site?" prompt guards it.

const ZOOM_SECONDS = Number(new URLSearchParams(location.search).get('zoomms') ?? 150) / 1000;

/** The arrows and Q (down) do what the letters do. */
const ARROWS: Record<string, string> = { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD', KeyQ: 'ControlLeft', KeyC: 'ControlLeft', KeyE: 'Space' };

export class FlyControls {
  flight?: { update(): void; drawn(): void; stop(): void };
  rides?: import('./ride/controller.ts').Rides;
  readonly camera: THREE.PerspectiveCamera;
  readonly dom: HTMLElement;
  yaw = 0;
  pitch = 0;
  speed = 12;
  fastMul = 4; // Shift
  run = false; // (the phone's run button: as Shift held)
  // holding a movement key builds speed: x(1 + (t/rampTime)^2), capped
  rampTime = 1.6;
  maxRamp = 40;
  maxSpeed = 900; // m/s
  held = 0;
  lift = 0; // s left of the climb after a take-off
  readonly keys = new Set<string>();
  readonly analog = new THREE.Vector3(); // touch input (src/touch.ts): x strafe, y up/down, z forward, each -1..1
  readonly velocity = new THREE.Vector3();
  /** How far the eye still is from the walker's head after he gets off a ride; only used for presentation. */
  readonly trail = new THREE.Vector3();
  /** What `follow` has added to the camera for the frame on the screen: whoever wants the walker's own place calls `settle` first. */
  private readonly shown = new THREE.Vector3();
  /** He was put somewhere else: the next frame drops the picture's history, however short the way (src/taa.ts sees only the long ones). */
  cut = false;
  /** From the eye to a rider seen from behind, 0 on foot: leaves in between give way. */
  readonly sight = new THREE.Vector3();
  /** Pushes a walker out of what is solid (trunks, walls), after every short piece of his way. */
  solid: ((p: THREE.Vector3) => void) | null = null;
  // Walking: on the ground you walk at eye height with gravity; Space jumps, Space again in the air takes off into
  // flight, and flying down onto the ground lands you walking again (the user). Off under the harness (its views
  // are placed in the air). `groundAt`: the terrain height at (x, z).
  groundAt: ((x: number, z: number) => number) | null = null;
  walkEnabled = true;
  walking = false;
  eye = 1.7; // m
  walkSpeed = 4.2; // m/s (Shift runs: x2.2)
  vy = 0; // vertical speed while walking (m/s)
  jumped = false; // in the air from a jump: Space again flies
  wasJump = false;
  locked = false;
  onKey: ((code: string, event: KeyboardEvent) => void) | null = null; // app shortcuts
  onUnlock: (() => void) | null = null; // the mouse was released (Esc): the settings menu opens
  readonly baseFov: number;
  zoom = 1;
  zoomTarget = 1;
  onZoom?: () => void; // (each update, with the zoom set, before anything is culled: src/auto-quality.ts moves tau with it)
  zoomMax = 5;
  private zoomFrom = 1;
  private zoomGoal = 1;
  private zoomT = 1; // (how far the ease is, 0..1)
  touchMode = false; // (src/touch.ts: no pointer lock on a tap)
  guardUnload: boolean;

  constructor(camera: THREE.PerspectiveCamera, dom: HTMLElement) {
    this.camera = camera;
    this.dom = dom;
    this.baseFov = camera.fov;
    dom.addEventListener('click', () => this.touchMode || this.capture());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === dom;
      if (!this.locked) {
        if (was) this.onUnlock?.();
        this.keys.clear();
        this.zoomTarget = 1;
      }
      document.body.classList.toggle('captured', this.locked);
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      const sens = 0.0022 / this.zoom; // finer aim while zoomed
      this.yaw -= e.movementX * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -1.55, 1.55);
    });
    document.addEventListener('mousedown', (e) => {
      if (e.button === 2 && this.locked) this.zoomTarget = this.zoomMax;
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 2) this.zoomTarget = 1;
    });
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      // swallow browser shortcuts (Ctrl+S/D/F...) while flying (not F11: the browser's fullscreen)
      if ((this.locked || e.ctrlKey) && e.code !== 'F11') e.preventDefault();
      if (!e.repeat) this.onKey?.(e.code, e);
      this.keys.add(ARROWS[e.code] ?? e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(ARROWS[e.code] ?? e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('beforeunload', (e) => {
      // guard for Ctrl+W (a page can't block it)
      if (this.guardUnload) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
    this.guardUnload = false;
  }

  async capture(): Promise<void> {
    try {
      await this.dom.requestPointerLock({ unadjustedMovement: true });
    } catch {
      try {
        await this.dom.requestPointerLock();
      } catch {
        /* ignore */
      }
    }
  }

  /** Gives the mouse back (the settings menu opens with Esc while flying). */
  release(): void {
    if (this.locked) document.exitPointerLock();
  }

  async toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      /* refused */
    }
  }

  /** The camera back in the walker's head, where everything but the picture looks for him: the room's others, the saved place, a ride's start. */
  settle(): void {
    this.camera.position.sub(this.shown);
    this.shown.set(0, 0, 0);
  }

  /** Call before he is put somewhere else: nothing trails him there. */
  leap(): void {
    this.settle();
    this.trail.set(0, 0, 0);
    this.picture.reset(this.camera.position);
    this.cut = true;
  }

  private readonly picture = new Eye();
  liftEye(dy: number): void {
    this.camera.position.y += dy;
    this.picture.lift(dy);
  }
  private readonly anchor = new THREE.Vector3();
  private swivel = 0;
  private dyaw = 0;
  private dpitch = 0;
  mount(yaw:number,pitch:number) {
    this.dyaw = Math.atan2(Math.sin(yaw-this.yaw),Math.cos(yaw-this.yaw));
    this.dpitch = pitch-this.pitch;
    this.swivel = Math.max(.55,Math.abs(this.dyaw)*.78);
  }

  private remaining = 0;
  private crest = 0;
  trailFrom(p: { x:number; y:number; z:number }) {
    this.trail.copy(this.camera.position).sub(p);
    this.remaining = 1;
    this.crest = 0;
    // Clear a convex bank in one arc. Clamping only after the eye hits it
    // makes the ground kick the camera up in the middle of the move.
    if (this.groundAt) for (let i=1;i<16;i++) {
      const t=i/16, {x,y,z}=this.trail;
      const need=this.groundAt(p.x+x*t,p.z+z*t)+.8-p.y-y*t;
      if (need>0) this.crest=Math.max(this.crest,need/(4*t*(1-t)));
    }
  }

  private seat: unknown = null;
  /** Last of a frame's movement: the eye trails the walker for the picture alone. */
  follow(dt: number): void {
    const p=this.camera.position, seat=this.rides?.state ?? this.walking;
    const moved=seat!==this.seat;
    this.seat=seat;
    this.anchor.copy(p);
    this.offset(dt);
    const riding=this.sight.lengthSq()>0;
    if (riding) this.sight.addScaledVector(p,.85);
    if (this.picture.track(p,dt,this.cut || !this.walkEnabled,moved,this.groundAt)) this.cut=true;
    if (riding) this.sight.addScaledVector(p,-.85);
    if (this.cut) this.swivel=0;
    if (this.swivel>0) {
      this.swivel=Math.max(0,this.swivel-dt);
      const t=THREE.MathUtils.smoothstep(this.swivel,0,Math.max(.55,Math.abs(this.dyaw)*.78));
      this.camera.rotation.set(this.pitch+t*this.dpitch,this.yaw+t*this.dyaw,0,'YXZ');
    }
    this.shown.subVectors(p,this.anchor);
  }

  private offset(dt:number) {
    if (this.trail.lengthSq() < 1e-4) return;
    if (this.rides?.state || !this.walking) return void this.trail.set(0, 0, 0); // (another ride, a flight: they set the eye themselves)
    // Arrive and leave at rest. Exponential decay threw the eye forward at 45 m/s.
    const long = this.trail.lengthSq()>14*14;
    const t = this.remaining = Math.max(0,(this.remaining || 1) - dt/(long ? 1.5 : 1.45));
    const u=long ? (t<.5 ? 2*t*t : 1-2*(1-t)**2) : t*t*(3-2*t);
    const p = this.camera.position, off = this.shown.copy(this.trail).multiplyScalar(u);
    off.y += this.crest*4*u*(1-u);
    if (!t) this.trail.set(0,0,0);
    if (this.groundAt) {
      const margin = p.y+off.y-this.groundAt(p.x+off.x,p.z+off.z)-.65;
      if (margin<.15) off.y += margin<-.15 ? -margin : (.15-margin)**2/.6;
    }
    p.add(off);
  }

  update(dt: number): void {
    this.settle();
    const k = this.keys;
    const jumpHeld = k.has('Space') || this.analog.y > 0.5;
    const jump = jumpHeld && !this.wasJump; // (pressed this frame)
    this.wasJump = jumpHeld;
    if (!this.rides?.update(dt)) {
      if (this.walking && this.groundAt) this.walk(dt, jump);
      else this.fly(dt);
    }
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    // zoom: narrow the field of view (the LOD reads camera.fov, so zoomed trees get their detail back)
    // Over a fixed time: an exponential ease looked done at 4.9x after 300 ms and crept on until 700, and while the view moves
    // TAA can't settle: thin wings stayed blurred away until it stopped (the user: wings coming in "~1sec after" the zoom;
    // at 300 ms "some still grow wings, but fewer", at 150 "better").
    if (this.zoomTarget !== this.zoomGoal) [this.zoomFrom, this.zoomGoal, this.zoomT] = [this.zoom, this.zoomTarget, 0];
    this.zoomT = Math.min(1, this.zoomT + dt / ZOOM_SECONDS);
    this.zoom = this.zoomT < 1 ? this.zoomFrom + (this.zoomGoal - this.zoomFrom) * (1 - (1 - this.zoomT) ** 3) : this.zoomGoal;
    this.applyZoom();
  }

  setFov(degrees: number): void {
    const half = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(degrees, 1, this.baseFov)) / 2;
    const zoom = Math.tan(THREE.MathUtils.degToRad(this.baseFov) / 2) / Math.tan(half);
    this.zoom = this.zoomGoal = this.zoomTarget = THREE.MathUtils.clamp(zoom, 1, this.zoomMax);
    this.zoomT = 1;
    this.applyZoom();
  }

  private applyZoom(): void {
    this.camera.userData.zoom = this.zoom;
    const fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(this.baseFov) / 2) / this.zoom));
    if (Math.abs(fov - this.camera.fov) > 1e-6) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.onZoom?.();
  }

  /** On foot: WASD over the ground, gravity, Space jumps; Space again in the air takes off. */
  walk(dt: number, jump: boolean): void {
    const k = this.keys, p = this.camera.position;
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = new THREE.Vector3();
    if (k.has('KeyW')) wish.add(fwd);
    if (k.has('KeyS')) wish.sub(fwd);
    if (k.has('KeyD')) wish.add(right);
    if (k.has('KeyA')) wish.sub(right);
    wish.addScaledVector(fwd, this.analog.z).addScaledVector(right, this.analog.x);
    if (wish.lengthSq() > 1) wish.normalize();
    const fast = this.run || k.has('ShiftLeft') || k.has('ShiftRight');
    wish.multiplyScalar(this.walkSpeed * (fast ? 2.2 : 1));
    this.velocity.x += (wish.x - this.velocity.x) * (1 - Math.exp(-dt * 12));
    this.velocity.z += (wish.z - this.velocity.z) * (1 - Math.exp(-dt * 12));
    const ground = this.groundAt!(p.x, p.z) + this.eye;
    const onGround = p.y <= ground + 0.05 && this.vy <= 0;
    if (onGround) {
      this.jumped = false;
      this.vy = jump ? 6.5 : 0;
      if (jump) this.jumped = true;
    } else if (jump && this.jumped) {
      // double jump: fly
      this.walking = false;
      this.velocity.y = 8;
      this.held = 0;
      return;
    }
    this.vy -= 22 * dt;
    // (20 cm at a time: a runner in a slow frame goes 90, and stepped over a pine)
    const n = Math.max(1, Math.ceil((Math.hypot(this.velocity.x, this.velocity.z) * dt) / 0.2));
    for (let i = 0; i < n; i++) {
      p.x += (this.velocity.x * dt) / n;
      p.z += (this.velocity.z * dt) / n;
      this.solid?.(p);
    }
    p.y += this.vy * dt;
    const g = this.groundAt!(p.x, p.z) + this.eye;
    // land, and keep to the ground walking downhill (no hops off every slope)
    if (p.y < g || (onGround && !jump && p.y - g < 0.5)) {
      p.y = g;
      this.vy = 0;
    }
    this.velocity.y = 0;
  }

  /** Free flight; touching the ground lands you walking. */
  fly(dt: number): void {
    const k = this.keys;
    const fwd = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = new THREE.Vector3();
    if (k.has('KeyW')) wish.add(fwd);
    if (k.has('KeyS')) wish.sub(fwd);
    if (k.has('KeyD')) wish.add(right);
    if (k.has('KeyA')) wish.sub(right);
    if (k.has('Space')) wish.y += 1;
    if (k.has('ControlLeft') || k.has('ControlRight')) wish.y -= 1;
    if (wish.lengthSq() > 0) wish.normalize();
    // (the touch stick: how far it's pushed sets the speed share)
    const a = this.analog;
    wish.addScaledVector(fwd, a.z).addScaledVector(right, a.x);
    wish.y += a.y;
    if (wish.lengthSq() > 1) wish.normalize();
    const moving = wish.lengthSq() > 1e-4;
    const fast = this.run || k.has('ShiftLeft') || k.has('ShiftRight');
    // the longer you hold, the faster (Shift ramps up quicker too); letting go resets
    this.held = moving ? this.held + dt * (fast ? 1.6 : 1) : 0;
    const ramp = Math.min(this.maxRamp, 1 + (this.held / this.rampTime) ** 2);
    wish.multiplyScalar(Math.min(this.maxSpeed, this.speed * ramp * (fast ? this.fastMul : 1)));
    if (this.lift > 0) { // (taking off: up to the treetops by itself)
      this.lift -= dt;
      wish.y += 16;
    }
    // smooth acceleration
    this.velocity.lerp(wish, 1 - Math.exp(-dt * 10));
    const p = this.camera.position;
    p.addScaledVector(this.velocity, dt);
    if (this.walkEnabled && this.groundAt && this.velocity.y <= 0.5 && !k.has('Space') && this.analog.y <= 0) {
      const g = this.groundAt(p.x, p.z) + this.eye;
      if (p.y <= g) {
        p.y = g;
        this.walking = true;
        this.vy = 0;
        this.velocity.y = 0;
      }
    }
  }
}
