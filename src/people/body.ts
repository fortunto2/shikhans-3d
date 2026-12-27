import { hand } from './hand.ts';
import { anatomy, grade, last } from './anatomy.ts';

import { clamp, type Row, sides, Tailor, type Weight } from './mesh.ts';
import { portrait } from './face.ts';

const { sin, cos, abs } = Math;

export interface Dress {
  jacket: number;
  trim: number;
  trousers: number;
  pack?: boolean;
}
type Cut = (m: Tailor, id: number, dye: number, bulk: number) => void;
type Outfit = { outer: Cut; distant?: (m: Tailor, id: number, dye: number, skin: number, bulk: number) => void } | {
  dress: Dress;
  phone: boolean;
};
export function body(id: number, outfit: Outfit) {
  const { dress, phone } = 'dress' in outfit ? outfit : { dress: undefined, phone: false };
  const far = 'distant' in outfit ? outfit.distant : undefined;
  // Density is applied to each section's circumference. The visitor
  // cuts keep a multiple of four samples around the cheeks for stubble.
  const density = far ? .33 : !dress ? 1 : phone ? 1 / 4 : 2 / 7;
  const m = new Tailor(!!far || !!dress && phone, density);
  const hair = id === 2 ? 0xafa18b : 0x271b19, skin = [0xcd8865, 0xb97450, 0xa56b4b, 0xb67a58, 0xa96344, 0xc47c58, 0xd08d67][id];
  const dye = dress?.jacket ?? [0x3b565a, 0x6e4035, 0x725847, 0x96836c, 0x524538, 0x49586a, 0x8b5343][id];
  const trim = dress?.trim ?? 0xb48d58, linen = dress?.jacket ?? 0xb7a389;
  const bulk = [.93, 1, .98, 1.06, 1.13, .94, .96][id];
  if (far) {
    far(m, id, dye, skin, bulk);
    grade(m, id, bulk);
    return m;
  }
  portrait(m, id, skin, hair, !dress);
  m.sweep([[1.458, .052, .047], [1.494, .05, .054], [1.593, .053, .053]], skin, (v) => [1, 2, (v.y - 1.49) * 12]);
  const torso = anatomy(id, bulk);
  m.sweep(dress ? torso.rows.slice(0, 5) : torso.rows, linen, (v) => [0, 1, (v.y - .95) * 5], dress ? 28 : 14, (v, a, _j, c) => {
    if (!dress) a -= .69 * sin(a);
    const p = torso.sample(v.y, a);
    v.x = p.x;
    if (dress && v.y < .915) {
      c.set(dress.trousers);
      v.y = Math.max(.877, v.y);
    }
    v.z = p.z * (1 - .25 * clamp((1.16 - v.y) * 5) * clamp(-cos(a) * 3)) + .003 * sin(11 * a + v.y * 33);
  });
  if (dress) jacket(m, dye, dress);
  else if ('outer' in outfit) outfit.outer(m, id, dye, bulk);
  for (const s of sides) {
    const leg = s < 0 ? 3 : 8, arm = leg + 3, x = .094 * s;

    const lower: Row[] = dress
      ? [[.063, .041, .05, x], [.118, .045, .058, x], [.143, .056, .061, x], [.17, .051, .058, x], [.247, .061, .07, x]]
      : [];
    const legWeight = (v: import('three/webgpu').Vector3): Weight =>
      v.y > .8 ? [leg, 0, (v.y - .819) * 6] : [leg, leg + 1, (.578 - v.y) * 8];
    m.sweep(
      [
        ...lower,
        [.323, .061, .067, x],
        [.412, .079, .083, x],
        [.454, .066, .072, x],
        [.502, .067, .074, x, .007],
        [.564, .074, .086, x],
        [.692, .088, .102, x],
        [.796, .096, .111, x],
        [.911, .097, .109, x],
        [.978, .082, .089, x],
      ],
      dress ? dress.trousers : 0x443838,
      legWeight,
      18,
      (v, a) => {
        v.z += .005 * sin(7 * a + v.y * 31);
        v.x = x + (v.x - x) * bulk * (1 - .245 * clamp((v.y - .57) * 6));
        v.z *= 1 - .16 * clamp((v.y - .6) * 6);
      },
    );
    if (!dress) boot(m, s, leg, x);
    const ax = .223 * s;
    // A gusset spans the sleeve and yoke as the upper arm rotates.
    if (id >= 5) m.oval(1, dye, .177 * s, 1.41, -.016, .084, .056, .083, 14, -.29 * s);
    const sleeve: Row[] = [
      [.838, 0, 0, ax, 0, 0x432b27],
      [.827, .046, .046, ax, 0, trim],
      [.845, .054, .054, ax, 0, dress?.trim ?? 0x804035],
      [.863, .051, .052, ax],
      [.935, .052, .058, ax],
      [1.033, .063, .069, ax],
      [1.077, .067, .067, ax],
      [1.097, .054, .057, ax],
      [1.119, .072, .074, ax],
      [1.138, .059, .062, ax],
      [1.163, .071, .076, ax],
      [1.19, .062, .069, ax],
      [1.268, .074, .076, ax],
      [1.298, .069, .066, ax],
      [1.316, .077, .076, ax],
      [1.343, .072, .066, ax],
      [1.392, .077, .076, ax - s * .006],
      [1.425, .076, .072, ax - s * .016],
      [1.461, .061, .065, ax - s * .036],
      [1.469, .034, .048, ax - s * .067],
      [1.465, .001, .001, ax - s * .085],
    ];
    if (!dress) sleeve.splice(3, 0, [.851, .054, .054, ax, 0, 0xa6814c]);
    m.sweep(
      m.low ? sleeve.filter((_, j) => ![2, 4, 6, 10, 12, 14, 18].includes(j)) : sleeve,
      dye,
      (v) =>
        v.y > 1.345 ? [arm, 1, clamp((1.455 - v.y) * -9 + .55) * clamp((.27 - abs(v.x)) * 10)] : [arm, arm + 1, (1.196 - v.y) * 8],
      22,
      (v, a, j, c) => {
        j--;
        const tucked = clamp(1 - abs(v.y - 1.32) * 10) * clamp(.6 - s * sin(a)) +
          clamp(1 - abs(v.y - 1.12) * 9) * clamp(.62 + cos(a));
        const pull = tucked * sin(3 * a + j * 2.58);
        v.x += .005 * sin(a) * pull;
        v.z += .007 * cos(a) * pull;
        v.y += .018 * sin(a + s) * tucked;
        if (!dress && j < 4) {
          const wear = (1 - j / 4) * (.24 + .09 * sin(4 * a));
          c.r += (.27 - c.r) * wear;
          c.g += (.16 - c.g) * wear;
          c.b += (.08 - c.b) * wear;
        }
        c.multiplyScalar(.96 + .18 * pull - .22 * tucked);
        v.y += (id < 5 && v.y > 1.34 ? .002 : .007) * sin(a * 3 + j) -
          clamp((v.y - 1.34) * 10) * (id < 5 ? .011 : .028) * s * sin(a);
        v.x += .004 * cos(5 * a + j);
      },
    );
    hand(m, s, skin);
  }
  grade(m, id, bulk);
  return m;
}

function jacket(m: Tailor, dye: number, dress: Dress) {
  const rows: Row[] = [
    [.885, .172, .131],
    [.907, .18, .135],
    [.928, .181, .14],
    [.966, .194, .147],
    [1.045, .176, .133],
    [1.085, .171, .128],
    [1.123, .18, .135],
    [1.168, .176, .132],
    [1.231, .19, .142],
    [1.306, .207, .15],
    [1.39, .222, .142],
    [1.431, .235, .133],
    [1.47, .191, .108],
    [1.493, .079, .081],
    [1.528, .081, .084],
  ];
  m.sweep(rows, dye, 1, 42, (v, a, j, c) => {
    const ripple = .004 * sin(7 * a + j * .7) + .002 * sin(11 * a + j);
    v.z += ripple * cos(a);
    v.x += ripple * sin(a);
    if (j < 2 || j > 12) c.set(dress.trim);
    if (j === 9 && cos(a) > 0) c.multiplyScalar(.82);
    if (j === 4 && Math.abs(v.x) < .11) c.multiplyScalar(.76);
    c.multiplyScalar(.93 + 16 * ripple);
  });
  if (dress.pack) {
    for (const s of sides) {
      m.sweep(
        [
          [1.119, .012, .006, s * .166, .052],
          [1.224, .016, .008, s * .139, .11],
          [1.317, .023, .012, s * .13, .128],
          [1.405, .023, .012, s * .127, .12],
          [1.463, .024, .012, s * .126, .085],
          [1.477, .023, .016, s * .127, .026],
          [1.453, .021, .021, s * .131, -.085],
        ],
        0x39312b,
        1,
        16,
      );
    }
  }
  m.sweep(rows.map(([y, , z]) => [y, .005, .006, 0, z + .003]), 0x302f2c, 1, 12);
}

function boot(m: Tailor, s: number, leg: number, x: number) {
  const toe = last(s), leather = 0x45291f;
  m.sweep(
    [
      [.048, .05, .058, x],
      [.098, .05, .064, x],
      [.149, .047, .058, x],
      [.185, .054, .059, x],
      [.252, .058, .07, x, -.01],
      [.328, .067, .078, x, -.014],
      [.397, .077, .084, x],
      [.408, .08, .088, x, 0, 0x87432b],
    ],
    leather,
    leg + 1,
  );
  m.sweep(
    [
      [.004, .052, .132, x, .063, 0x251c17],
      [.024, .055, .135, x, .063, 0x251c17],
      [.037, .055, .136, x, .063],
      [.064, .053, .128, x, .061],
      [.081, .049, .097, x, .035],
      [.123, .045, .058, x],
    ],
    leather,
    leg + 2,
    22,
    (v, a, j) => {
      v.x += .006 * sin(2 * a) * s;
      v.z = toe(v.x - x, v.y, v.z);
      if (j > 1) v.y += .014 * clamp((v.z - .143) * 20);
    },
  );
}
