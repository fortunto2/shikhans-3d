// Metres in a 1.76 m bind pose. +Z faces forward. A sweep has the same
// section coordinates for the anatomy, the garment ease and the joint falloff.
import { Color, Vector3 } from 'three/webgpu';
export type Row = [number, number, number, number?, number?, number?];
export type Weight = [number, number?, number?];
export const tau = 2 * Math.PI;
export const clamp = (t: number) => Math.min(1, Math.max(0, t));
export const sides = [-1, 1];
export class Tailor {
  points: Vector3[] = [];
  index: number[] = [];
  shades: number[] = [];
  joints: number[] = [];
  low: boolean;
  density: number;
  constructor(low: boolean, density = low ? .33 : 1) {
    this.density = density;
    this.low = low;
  }
  sweep(
    rows: Row[],
    colour: number,
    bone: number | ((v: Vector3, a: number) => Weight),
    count = 16,
    shape?: (v: Vector3, a: number, j: number, c: Color) => void,
    gap = 0,
  ) {
    const n = Math.max(4, Math.round(count * this.density));
    const width = n + Number(gap > 0);
    for (let j = 0; j < rows.length; j++) {
      const [y, w, d, x = 0, z = 0, tint = colour] = rows[j];
      const base = this.points.length;
      for (let i = 0; i < width; i++) {
        const a = gap + (tau - 2 * gap) * i / n;
        const v = new Vector3(x + w * Math.sin(a), y, z + d * Math.cos(a)), c = new Color(tint);
        shape?.(v, a, j, c);
        this.points.push(v);
        const [b, h = b, t = 0] = typeof bone === 'number' ? [bone] : bone(v, a);
        this.joints.push(b, h, Math.round(255 * clamp(t)));
        c.convertLinearToSRGB();
        this.shades.push(...c.toArray().map((x) => Math.round(255 * clamp(x))));
        if (!j || i === n) continue;
        const l = base + i, r = base + (i + 1) % width;
        this.index.push(l - width, r - width, l, l, r - width, r);
      }
    }
  }
  oval(b: number, c: number, x: number, y: number, z: number, w: number, h: number, d: number, n = 10, tilt = 0) {
    const m = this.low ? 3 : Math.max(4, Math.floor(n * this.density * .54));
    const rows: Row[] = Array.from({ length: m + 1 }, (_, i) => {
      const a = Math.PI * (i / m - .5);
      return [y + h * Math.sin(a), w * Math.cos(a), d * Math.cos(a), x, z];
    });
    this.sweep(rows, c, b, n, (v) => {
      v.y += tilt * (v.x - x);
    });
  }
}
