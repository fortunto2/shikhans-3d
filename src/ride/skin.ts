import { Color, Matrix4, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { body } from '../people/body.ts';
import { curl, gripCentre } from '../people/curl.ts';
import { features, identity } from '../people/heads.ts';
import { measures, stride } from '../people/measure.ts';

type Suit = 'horse' | 'bike' | 'hiker' | 'sup';
type Limb = { s: number; thigh: Object3D; shin: Object3D; foot: Object3D; fore: Object3D; hand: Object3D };
type Rig = { torso: Object3D; head: Object3D; limbs: Limb[] };
const down = new Vector3(0, -1, 0);
const suits = {
  horse: { jacket: 0x302934, trim: 0x221e29, trousers: 0x29232a },
  bike: { pack: true, jacket: 0x38616a, trim: 0xc38349, trousers: 0x323d4d },
  hiker: { pack: true, jacket: 0x925435, trim: 0x4a3432, trousers: 0x363c40 },
  sup: { jacket: 0xd9e1d7, trim: 0x415263, trousers: 0x23394b },
};

// The mounted controllers drive targets in -Z, the crowd block faces +Z.
// Recover the downward segment axes before applying the same bind offsets.
function palette(rig: Rig, suit: Suit) {
  const m = Array.from({ length: stride }, () => new Matrix4());
  const turn = new Matrix4().makeRotationY(Math.PI),
    rot = new Quaternion(),
    axis = new Vector3(),
    scale = new Vector3(),
    offset = new Matrix4();
  function bind(i: number, b: Object3D, x: number, y: number, z = 0) {
    m[i].copy(b.matrix).multiply(turn).multiply(offset.makeTranslation(-x, -y, -z));
  }
  function link(i: number, a: Vector3, b: Vector3, x: number, y: number, len: number) {
    axis.subVectors(b, a);
    scale.set(1, axis.length() / len, 1);
    rot.setFromUnitVectors(down, axis.normalize());
    m[i].compose(a, rot, scale).multiply(turn).multiply(offset.makeTranslation(-x, -y, 0));
  }
  const grips = [gripCentre(1), gripCentre(-1)];
  const wrist = new Vector3(), shoulder = new Vector3(), block = measures(1);
  return () => {
    bind(0, rig.torso, 0, .94);
    m[1].copy(m[0]);
    bind(2, rig.head, 0, 1.64);
    m[20].copy(m[2]);
    m[21].copy(m[2]);
    for (const { s, thigh, shin, foot, fore, hand } of rig.limbs) {
      const b = s > 0 ? 3 : 8, h = s > 0 ? 18 : 19, x = -s * .223;
      link(b, thigh.position, shin.position, -s * .094, .94, .425);
      link(b + 1, shin.position, foot.position, -s * .094, .515, .425);
      // Old controllers aim the elbow from a point above the new armhole.
      shoulder.set(s * block.shoulder, block.height - .94 + .013, 0).applyMatrix4(rig.torso.matrix);
      link(b + 3, shoulder, fore.position, x, 1.44, .303);
      const holding = suit !== 'hiker';
      if (holding) {
        const grip = grips[s > 0 ? 1 : 0];
        m[h].copy(hand.matrix).multiply(turn);
        if (suit === 'bike') m[h].multiply(offset.makeRotationY(s * Math.PI / 2));
        m[h].multiply(offset.makeRotationX(-Math.PI / 2)).multiply(offset.makeTranslation(-grip.x, -grip.y, -grip.z));
        wrist.set(x, .834, 0).applyMatrix4(m[h]);
      } else {
        wrist.copy(hand.position);
        const pull = axis.subVectors(shoulder, wrist).normalize().multiplyScalar(.04);
        wrist.add(pull);
        bind(h, hand, x, .834);
        m[h].elements[12] += pull.x;
        m[h].elements[13] += pull.y;
        m[h].elements[14] += pull.z;
      }
      link(b + 4, fore.position, wrist, x, 1.137, .303);
      curl(m, -s, holding ? 1 : 0);
    }
    return m;
  };
}

// Append once into the existing single draw. The bike's first-person range
// includes legs, sleeves and hands, just like its shoes and controls.
/** The jackets of the room's visitors, over the hiker's own: a visitor in the resting crowd (src/room/batch.ts) wears the same one near. */
export const dyes = [0xfff7ec, 0xc1d3dd, 0xf4c187, 0xdda789, 0xb1c499];

export function fit(
  rig: Rig,
  suit: Suit,
  phone: boolean,
  salt: number,
  seed: number,
  pos: number[],
  col: number[],
  idx: number[],
  show: (visible: boolean) => void,
) {
  const update = palette(rig, suit), start = pos.length;
  const dress = suit === 'hiker' ? { ...suits.hiker, jacket: new Color(suits.hiker.jacket).multiply(new Color(dyes[salt % dyes.length])).getHex() } : suits[suit];
  const { points, shades, index, joints } = body(1, { dress, phone });
  const tint = new Color(), face = identity(seed, salt);
  for (let i = 0; i < points.length; i++) {
    const p = points[i], k = i * 3, b = joints[k];
    if (b === 2 || b === 20 || b === 21) {
      const [a, c, d, e] = features(p.x, p.y - 1.64, p.z);
      p.x += a * face[0] + c * face[1];
      p.y += d * face[2];
      p.z += e * face[3];
    }
    pos.push(p.x, p.y, p.z);
    tint.setRGB(shades[k] / 255, shades[k + 1] / 255, shades[k + 2] / 255).convertSRGBToLinear().toArray(col, start + k);
  }
  const visible: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const j = joints[3 * index[i]];
    const sleeve = j === 6 || j === 11;
    const target = (j === 3 || j === 8 || sleeve || j === 7 || j === 12 || j === 18 || j === 19 || j >= 23) ? visible : idx;
    for (let k = 0; k < 3; k++) target.push(start / 3 + index[i + k]);
  }
  show(true);
  idx.push(...visible);
  show(false);
  // Most rings lie entirely on one bone. Group consecutive equal
  // influences once so their affine transform is shared on every frame.
  const spans: { begin: number; end: number; a: number; b: number; t: number }[] = [];
  for (let j = 0; j < joints.length; j += 3) {
    const a = joints[j + 2] === 255 ? joints[j + 1] : joints[j];
    const b = joints[j + 2] === 0 ? a : joints[j + 1];
    const t = a === b ? 0 : joints[j + 2] / 255;
    const last = spans[spans.length - 1];
    if (last && last.a === a && last.b === b && last.t === t) last.end += 3;
    else spans.push({ begin: start + j, end: start + j + 3, a, b, t });
  }
  const blend = new Matrix4().elements;
  return (src: Float32Array, norm: Float32Array, p: Float32Array, n: Float32Array) => {
    const m = update();
    for (const { begin, end, a, b, t } of spans) {
      const e = t ? blend : m[a].elements;
      if (t) {
        const x = m[a].elements, y = m[b].elements;
        for (let k = 0; k < 16; k++) blend[k] = x[k] * (1 - t) + y[k] * t;
      }
      for (let i = begin; i < end; i += 3) {
        const x = src[i], y = src[i + 1], z = src[i + 2], u = norm[i], v = norm[i + 1], w = norm[i + 2];
        p[i] = x * e[0] + y * e[4] + z * e[8] + e[12];
        p[i + 1] = x * e[1] + y * e[5] + z * e[9] + e[13];
        p[i + 2] = x * e[2] + y * e[6] + z * e[10] + e[14];
        n[i] = u * e[0] + v * e[4] + w * e[8];
        n[i + 1] = u * e[1] + v * e[5] + w * e[9];
        n[i + 2] = u * e[2] + v * e[6] + w * e[10];
      }
    }
  };
}
