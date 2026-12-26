import { anatomy, last } from './anatomy.ts';
import { distant } from './far.ts';
import { clamp, type Row, sides, Tailor, type Weight } from './mesh.ts';
import { portrait } from './face.ts';
import { writeFileSync } from 'node:fs';
import { coat } from './coat.ts';
const { sin, cos, abs } = Math;
function make(id: number, low: boolean) {
  const m = new Tailor(low), girl = [0, 3, 6].includes(id);
  const hair = id === 2 ? 0xafa18b : 0x271b19, skin = [0xcd8865, 0xb97450, 0xa56b4b, 0xb67a58, 0xa96344, 0xc47c58, 0xd08d67][id];
  const dye = [0x22595a, 0x69312a, 0x513932, 0x3f3444, 0x48443a, 0x345060, 0x92362d][id];
  const leather = 0x45291f, trim = 0xe3af60, linen = 0xd3b18a;
  const bulk = [.93, 1, .98, 1.06, 1.13, .94, .96][id];
  if (low) {
    distant(m, id, dye, skin, bulk);
    return m.pack();
  }
  portrait(m, id, skin, hair);
  m.sweep([[1.458, .052, .047], [1.494, .05, .054], [1.593, .053, .053]], skin, (v) => [1, 2, (v.y - 1.49) * 12]);
  const torso = anatomy(id, bulk);
  m.sweep(torso.rows, linen, (v) => [0, 1, (v.y - .95) * 5], 28, (v, a) => {
    const p = torso.sample(v.y, a);
    v.x = p.x;
    v.z = p.z * (1 - .25 * clamp((1.16 - v.y) * 5) * clamp(-cos(a) * 3)) + .003 * sin(11 * a + v.y * 33);
  });
  coat(m, id, dye, bulk);
  for (const s of sides) {
    const toe = last(s);
    const leg = s < 0 ? 3 : 8, arm = leg + 3, x = .094 * s;
    const palm = s < 0 ? 18 : 19;
    const legWeight = (v: import('three').Vector3): Weight =>
      v.y > .8 ? [leg, 0, (v.y - .819) * 6] : [leg, leg + 1, (.578 - v.y) * 8];
    m.sweep(
      [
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
      0x443838,
      legWeight,
      18,
      (v, a) => {
        v.z += .005 * sin(7 * a + v.y * 31);
        v.x = x + (v.x - x) * bulk * (1 - .245 * clamp((v.y - .57) * 6));
        v.z *= 1 - .16 * clamp((v.y - .6) * 6);
      },
    );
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
    const ax = .223 * s;
    // A gusset spans the sleeve and yoke as the upper arm rotates.
    m.oval(1, dye, .177 * s, 1.41, -.016, .084, .056, .083, 14, -.29 * s);
    const sleeve: Row[] = [
      [.827, .046, .046, ax, 0, trim],
      [.845, .054, .054, ax, 0, 0x94291c],
      [.863, .051, .052, ax],
      [.935, .052, .058, ax],
      [1.033, .063, .069, ax],
      [1.102, .057, .061, ax],
      [1.142, .069, .067, ax],
      [1.19, .062, .069, ax],
      [1.31, .074, .076, ax],
      [1.392, .077, .076, ax - s * .006],
      [1.423, .071, .07, ax - s * .021],
      [1.449, .061, .055, ax - s * .044],
      [1.455, .031, .039, ax - s * .073],
      [1.452, .001, .001, ax - s * .078],
    ];
    m.sweep(
      sleeve,
      dye,
      (v) =>
        v.y > 1.345 ? [arm, 1, clamp((1.455 - v.y) * -9 + .55) * clamp((.27 - abs(v.x)) * 10)] : [arm, arm + 1, (1.196 - v.y) * 8],
      16,
      (v, a, j) => {
        v.y += .007 * sin(a * 3 + j) - clamp((v.y - 1.34) * 10) * .028 * s * sin(a);
        v.x += .004 * cos(5 * a + j);
      },
    );
    m.sweep(
      [[.732, .018, .038, ax], [.777, .026, .046, ax], [.821, .019, .031, ax], [.857, .024, .029, ax]],
      skin,
      (v) => [arm + 1, palm, (.847 - v.y) * 29],
      12,
    );
    for (let f = 0; f < 4; f++) {
      const z = (f - 1.5) * .019, y = .649 + .006 * (f - 2) ** 2;
      m.sweep(
        [[y, .005, .006, ax - s * .016, z], [y + .018, .008, .008, ax - s * .009, z], [.713, .009, .009, ax, z], [
          .747,
          .01,
          .01,
          ax,
          z,
        ]],
        skin,
        palm,
        7,
      );
    }
    m.oval(palm, skin, ax - s * .017, .753, .043, .013, .04, .013);
  }
  console.log(id, 'near', m.index.length / 3);
  return m.pack();
}
const data = Buffer.concat(Array.from({ length: 14 }, (_, i) => make(i % 7, i >= 7)));
if (data.length > 1500000) throw Error(String(data.length));
writeFileSync('public/people/valley.bin', data);
