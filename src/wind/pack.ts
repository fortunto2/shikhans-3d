import { Fn, float, uint, uvec4, vec2, vec3, vec4, smoothstep, sin } from 'three/tsl';
import type { Float, Uint, UVec4, Vec2, Vec3, Vec4 } from '../types.ts';
import { windClock } from './field.ts';
import { stem } from '../meadow/wind.ts';
import type { ForestUniforms } from '../forest/look.ts';
import { packUnorm4 } from '../three-gaps.ts';

type Clock = Pick<ForestUniforms, 'time' | 'prevTime' | 'wind'>;

// Evaluate once per surviving plant. Each frame gets 12 bits per
// horizontal axis (0.6 mm at a metre), with an exact zero for calm.
// The remaining byte carries species/phase or light transmission.
function pack(d: Vec2, extra: Float) {
  const encode = (v: Float) => uint(v.mul(1800).round().add(2048).clamp(0,4095));
  return encode(d.x).bitOr(encode(d.y).shiftLeft(12)).bitOr(uint(extra.mul(255).round()).shiftLeft(24));
}

export function unpack(w: Uint): Vec3 {
  const d = vec2(float(w.bitAnd(4095)), float(w.shiftRight(12).bitAnd(4095))).sub(2048).div(1800);
  return vec3(d.x, d.dot(d).mul(-.52), d.y);
}

export function bladeMotion(p: Vec2, height: Float, phase: Float, u: Clock, time: Float) {
  const seed = phase.fract(), ear = phase.div(2).floor().min(1);
  const heavy = smoothstep(.61, 1.03, height).max(ear.mul(.84));
  const stiffness = sin(p.x.mul(2.7).add(p.y.mul(1.6))).mul(.22).add(seed.mul(.45)).add(.57);
  return stem(p, time, seed, heavy, stiffness.mul(u.wind), height);
}

/** `bladeMotion` across the ground as one function of a shader, called for every plant and time it lists. A new one for each shader: see
 * `rootFunctions` in src/grass-keep.ts. */
const swayFunction = (wind: Float) => Fn(([p, height, phase, time]: [Vec2, Float, Float, Float]) => bladeMotion(p, height, phase, { wind } as unknown as Clock, time).xz).setLayout({
  name: 'bladeSway', type: 'vec2', inputs: [{ name: 'p', type: 'vec2' }, { name: 'height', type: 'float' }, { name: 'phase', type: 'float' }, { name: 'time', type: 'float' }],
}) as unknown as (p: Vec2, height: Float, phase: Float, time: Float) => Vec2;

type Blade = { base: Vec3; lean: Vec2; tilt: Float; bendK: Float; flutter: Float; through: Float; height: Float; tip: Vec3; rootDark: Float };

/** The second half of a blade's record: its arc, the wind of both frames and its colour. One function too, for the same reason: a program that
 * lists plants in four places held the whole of this four times. */
export function packFunction(u: Clock): (b: Blade) => UVec4 {
  const sway = swayFunction(u.wind);
  const words = Fn(([root, arc, own, paint]: [Vec2, Vec4, Vec3, Vec4]) => {
    const at = (time: Float) => sway(root, own.x, own.y, time);
    // The keep pass precedes forest.update, so u.time still holds the previous frame.
    return uvec4(packUnorm4(vec4(arc.xy.mul(.5).add(.5), arc.z, arc.w.div(1.4))), pack(at(windClock), own.y.div(5)), pack(at(u.time), own.z.clamp(0, 1)), packUnorm4(paint));
  }).setLayout({ name: 'bladeWords', type: 'uvec4', inputs: [{ name: 'root', type: 'vec2' }, { name: 'arc', type: 'vec4' }, { name: 'own', type: 'vec3' }, { name: 'paint', type: 'vec4' }],
  }) as unknown as (root: Vec2, arc: Vec4, own: Vec3, paint: Vec4) => UVec4;
  return (b) => words(b.base.xz, vec4(b.lean, b.tilt, b.bendK), vec3(b.height, b.flutter, b.through), vec4(b.tip, b.rootDark));
}
