import { Vector3 } from 'three/webgpu';

const BRAKE = 39.5; // m/s2, about four times a fall
const CARRY = 15; // m/s: no more of the old seat's speed goes over to the new one, or the picture flies on for a hundred metres
const FAR = 40; // m: farther than this is another place, not another seat

// Changing seats moves the point the picture is taken from by metres in one frame. This is what is left of that move, braked to nothing.
// Only that: between changes it is zero, so a turn of the look, a saucer's start and a wall reach the screen in the frame they happen
// (a filter over the whole path let the saucer outrun its own camera and threw a rider out of the picture at every quick turn).
export class Eye {
  private readonly asked = new Vector3(); // where the picture was wanted in the last frame
  private readonly last = new Vector3(); // where it was
  private readonly velocity = new Vector3(); // of the picture
  private readonly off = new Vector3(); // what is left
  private readonly gain = new Vector3(); // its velocity
  private readonly v = new Vector3();
  private live = false;
  private fresh = false;

  // A moving support translates both ends of a frame equally. It adds
  // neither seat velocity nor error to the brake.
  lift(dy: number): void {
    this.asked.y += dy;
    this.last.y += dy;
  }

  reset(p: Vector3, live = false): void {
    this.live = live;
    this.fresh = false;
    this.asked.copy(p);
    this.last.copy(p);
    for (const v of [this.velocity, this.off, this.gain]) v.set(0, 0, 0);
  }

  /** Moves `p`, where the picture is wanted, to where it is taken from; `moved`: he changed seats in this frame. True if that was a cut. */
  track(p: Vector3, dt: number, cut: boolean, moved: boolean, ground: ((x: number, z: number) => number) | null): boolean {
    if (cut || !this.live || dt <= 0 || dt > 0.15) return this.reset(p, true), false;
    const { asked, last, velocity, off, gain, v } = this;
    if (moved) {
      if (last.distanceTo(p) > FAR) return this.reset(p, true), true;
      asked.copy(p);
      off.copy(last).addScaledVector(velocity, dt).sub(p); // (it goes on as it moved: the new seat's own speed shows a frame later)
      this.fresh = true;
    } else {
      v.subVectors(p, asked).divideScalar(dt);
      asked.copy(p);
      if (this.fresh) gain.subVectors(velocity, v).clampLength(0, CARRY);
      this.fresh = false;
      if (off.lengthSq() > 1e-5 || gain.lengthSq() > 2.5e-3) { // (3 mm, 5 cm/s)
        // As fast as it can still brake in the distance that is left
        const rate = Math.min(10, Math.sqrt((1.5 * BRAKE) / Math.max(0.001, off.length())));
        gain.addScaledVector(v.copy(off).multiplyScalar(-rate).sub(gain).clampLength(0, BRAKE * dt), 1);
        off.addScaledVector(gain, dt);
      } else {
        off.set(0, 0, 0);
        gain.set(0, 0, 0);
      }
    }
    p.add(off);
    if (ground && off.lengthSq()) p.y = Math.max(p.y, ground(p.x, p.z) + 0.6);
    velocity.subVectors(p, last).divideScalar(dt);
    last.copy(p);
    return false;
  }
}
