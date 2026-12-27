import { z } from 'zod';

const number = z.number();
const coords = { x: number, z: number, y: number.optional(), height: number.optional() };
const oneAltitude = (p: { y?: number; height?: number }) => p.y === undefined || p.height === undefined;
const altitudeError = 'Use y or height, never both.';
const coordsSchema = z.strictObject(coords).refine(oneAltitude, altitudeError);
const target = z.union([z.string().min(1).max(64), coordsSchema]);
export const pose = z.strictObject({
  ...coords, x: number.optional(), z: number.optional(), look: target.optional(),
  yaw: number.optional(), pitch: number.optional(), fov: number.optional(),
}).refine(oneAltitude, altitudeError)
  .refine(p => Object.keys(p).length > 0, 'Supply a camera parameter.')
  .refine(p => !p.look || (p.yaw === undefined && p.pitch === undefined), 'Use look or angles.');
const key = z.strictObject({ ...coords, look: target, seconds: number.min(0).max(60).describe('Absolute seconds from the first key') })
  .refine(oneAltitude, altitudeError)
  .refine(p => p.y !== undefined || p.height !== undefined, 'Each key needs y or height.');
export const flight = z.strictObject({
  keys: z.array(key).min(2).max(120).refine(keys =>
    keys.every((k, i) => i ? k.seconds > keys[i-1].seconds : k.seconds === 0),
  'Start at zero and strictly increase seconds.'),
});

export type Point = { x: number; y: number; z: number };
export type World = { limit: number; ceiling: number; floor(x: number, z: number): number };
export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));
export function position(w: World, p: z.infer<typeof coordsSchema>, eye: boolean): Point {
  const x = clamp(p.x,-w.limit,w.limit), z = clamp(p.z,-w.limit,w.limit);
  const ground = w.floor(x,z);
  return { x, z, y: clamp(p.y ?? ground + (p.height ?? 0), ground + (eye ? .6 : 0), w.ceiling) };
}

type Frame = { at: Point; look: Point; seconds: number };
// Cubic Hermite interpolation with a shared velocity at each key, even for uneven shot timing.
export function sample(w: World, keys: Frame[], seconds: number) {
  let i = 0;
  while (i < keys.length-2 && keys[i+1].seconds < seconds) i++;
  const a = keys[Math.max(0,i-1)], b = keys[i], c = keys[i+1], d = keys[Math.min(i+2,keys.length-1)];
  const span = c.seconds-b.seconds, t = clamp((seconds-b.seconds)/span,0,1);
  const curve = (field: 'at' | 'look', axis: keyof Point) => {
    const v = (k: Frame) => k[field][axis];
    const m = (v(c)-v(a)) * (span/(c.seconds-a.seconds));
    const n = (v(d)-v(b)) * (span/(d.seconds-b.seconds));
    return v(b)+(v(c)-v(b))*t*t*(3-2*t)+t*(1-t)*((1-t)*m-t*n);
  };
  const point = (field: 'at' | 'look') => position(w, {
    x: curve(field,'x'), y: curve(field,'y'), z: curve(field,'z'),
  }, field === 'at');
  const at = point('at'), look = point('look');
  // Lean into transverse motion, levelling at the two ends.
  const dx = look.x-at.x, dz = look.z-at.z;
  const side = ((c.at.z-b.at.z)*dx-(c.at.x-b.at.x)*dz)/Math.max(1,Math.hypot(dx,dz));
  const bank = .14*Math.tanh(side/80)*Math.sin(Math.PI*t)**2;
  return { at, look, bank };
}
