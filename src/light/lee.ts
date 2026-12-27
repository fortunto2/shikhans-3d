// The shade a hill throws. The eye opens in it as it does under the crowns: with the exposure of the sunlit plain the shaded side of
// Toratau was nearly black at seven in the evening, while the sky over it kept its colours.

const REACH = [15, 35, 65, 110, 170, 250, 360, 500, 700, 1000, 1400, 1900];

/** 0..1: how deep a point (its height `y`) lies in the shade the land throws towards it. `sun`: unit vector to the sun. */
export function leeAt(x: number, y: number, z: number, sun: { x: number; y: number; z: number }, floor: (x: number, z: number) => number): number {
  const flat = Math.hypot(sun.x, sun.z);
  if (sun.y <= 0 || flat < 1e-3) return 0; // (night has its own light; a sun overhead throws no hill's shade)
  const [ux, uz, rise] = [sun.x / flat, sun.z / flat, sun.y / flat];
  let over = -Infinity;
  for (const d of REACH) over = Math.max(over, (floor(x + ux * d, z + uz * d) - y) / d - rise);
  const t = Math.min(1, Math.max(0, (over + 0.02) / 0.06)); // (the sun's disc and its haze go down over three degrees)
  return t * t * (3 - 2 * t) * Math.min(1, sun.y / 0.08); // (and with the day itself at sunrise and sunset)
}

/** What the eye settles on: where one stands and what lies ahead count alike. One point a frame, so the land is asked twelve times. */
export class Lee {
  private readonly seen = [0, 0, 0, 0, 0];
  private next = 0;
  private at = { x: Infinity, z: 0 };
  update(eye: { x: number; y: number; z: number }, ahead: { x: number; z: number }, sun: { x: number; y: number; z: number }, floor: (x: number, z: number) => number): number {
    const far = Math.hypot(eye.x - this.at.x, eye.z - this.at.z) > 60, flat = Math.hypot(ahead.x, ahead.z) || 1; // (set down elsewhere: look at once)
    [this.at.x, this.at.z] = [eye.x, eye.z];
    for (let n = far ? this.seen.length : 1; n > 0; n--) {
      const k = this.next, d = [0, 25, 60, 120, 220][k];
      const x = eye.x + (ahead.x / flat) * d, z = eye.z + (ahead.z / flat) * d;
      this.seen[k] = leeAt(x, k ? floor(x, z) + 1.7 : eye.y, z, sun, floor);
      this.next = (k + 1) % this.seen.length;
    }
    return this.seen.reduce((a, b) => a + b) / this.seen.length;
  }
}
