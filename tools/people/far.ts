import { coat, hemDrop } from './coat.ts';
import { type Row, sides, Tailor, type Weight } from '../../src/people/mesh.ts';
// At thirty metres a boot is about two pixels wide. Keep the hat profile,
// hem, belt and swinging limbs, drop the interior layers and ornaments.
export function distant(m: Tailor, id: number, dye: number, skin: number, bulk: number, medium = false) {
  const cap = id === 0 || id === 3, hat = cap ? 0x80352c : 0x493022;
  const size = id === 6 ? 1.27 : id === 5 ? 1.13 : 1;
  const beard = !cap && id < 5;
  const cheek: Row[] = medium ? [[1.608, .078, .096, 0, -.004], [1.631, .08, .093, 0, -.002], [1.65, .082, .098]] : [];
  const crown: Row[] = medium
    ? [[1.74, .086, .107, 0, 0, hat], [1.64 + (cap || id >= 5 ? .123 : .175), .052, .063, 0, -.012, hat]]
    : [];
  m.sweep(
    [
      [1.46, .054, .05],
      [1.522, .051, .055],
      [1.54, .061, .079, 0, .015],
      [1.585, .076, .089],
      ...cheek,
      [1.664, .084, .099],
      [1.674, .104, .122, 0, 0, hat],
      [1.737, .097, .117, 0, 0, hat],
      ...crown,
      [1.64 + (cap || id >= 5 ? .143 : .229), .008, .01, 0, -.034, hat],
    ],
    skin,
    2,
    medium ? 36 : 20,
    (v, a, j, c) => {
      if (medium && v.y < 1.674 && v.y > 1.53) {
        if (Math.cos(a) < -.1) c.set(0x39271e);
        else if (beard && (j === 2 || j === 3)) c.set(id === 2 ? 0x918675 : 0x523628);
        else if (j === 5) c.multiplyScalar(.61);
        if (j === 4 && Math.cos(a) > .97) v.z += .019;
      }
      v.x *= size;
      v.z *= size;
      v.y = 1.64 + (v.y - 1.64) * size;
    },
  );
  if (medium) {
    // Below a hundred pixels in height keep the cut and belt, lose
    // interior layers, embroidery, separate strands and digits.
    coat(m, id, dye, bulk);
    m.sweep(
      [[.84, .15, .119], [1.05, .15, .106], [1.32, .164, .124], [1.46, .065, .065]],
      0xb7a389,
      (p) => [0, 1, (p.y - .94) * 5],
      25,
    );
    for (const s of sides) {
      if (id >= 5) m.oval(1, dye, s * .175, 1.403, -.009, .081, .059, .084, 19, -s * .38);
      if (cap) {
        m.sweep(
          [[1.275, .009, .009, s * .089, .176], [1.4, .014, .014, s * .107, .15], [1.58, .02, .02, s * .084, .058], [
            1.664,
            .018,
            .017,
            s * .071,
            .042,
          ]],
          0x291e1b,
          (p) => [2, 1, (1.58 - p.y) * 6],
          12,
        );
      }
      m.oval(2, 0x4d3326, s * .033 * size, 1.64 - .009 * size, .088 * size, .014, .004, .004, 12);
      if (!cap && id < 5) {
        m.sweep(
          [[1.36, .016, .015, s * .084, -.103], [1.39, .027, .031, s * .084, -.104], [1.665, .024, .031, s * .08, -.056]],
          0x714129,
          2,
          12,
        );
      }
    }
  } else {
    m.sweep(
      [
        [.46 + hemDrop[id], .293, .223, 0, 0, 0x87583b],
        [.51 + hemDrop[id] * .90, .285, .22],
        [.91, .215, .168],
        [1.04, .177, .14, 0, 0, 0x3f211c],
        [1.105, .172, .142, 0, 0, 0x3f211c],
        [1.31, .202, .151],
        [1.426, .225, .121],
        [1.494, .056, .065],
      ],
      dye,
      (v, a): Weight =>
        v.y < .94
          ? [22, Math.sin(a) < 0 ? 3 : 8, (.982 - v.y) * 3.9 * Math.max(0, .44 + .65 * Math.cos(a))]
          : [0, 1, (v.y - .94) * 5],
      24,
      (v, a, j, c) => {
        if (Math.cos(a) > .99) {
          if (j !== 3 && j !== 4) c.set(j <= 2 ? 0x463435 : 0x8d7257);
          v.z *= .91;
        }
        v.x *= bulk;
      },
    );
    if (id === 2 || id === 4) {
      m.sweep(
        [[.623, .326, .231, 0, -.1], [1.31, .251, .196], [1.425, .223, .18], [1.51, .072, .098]],
        id === 4 ? 0x24212a : 0x54443a,
        (v) => [17, 1, (v.y - .96) * 2],
        20,
        undefined,
        1.07,
      );
    }
  }
  if (cap) {
    m.sweep(
      [[1.38, .17, .124, 0, -.065], [1.55, .11, .107, 0, -.03], [1.69, .095, .125]],
      id === 3 ? 0x493638 : 0x8a3b2b,
      2,
      18,
      undefined,
      1.03,
    );
  }
  for (const s of sides) {
    const b = s < 0 ? 3 : 8, x = .094 * s, a = .223 * s;
    m.sweep(
      [[.01, .056, .13, x, .065], [.078, .052, .119, x, .059], [.14, .055, .061, x], [.41, .078, .08, x], [.514, .072, .081, x], [
        .83,
        .089,
        .1,
        x,
      ]],
      0x402d23,
      (v) => v.y < .21 ? [b + 2, b + 1, (v.y - .084) * 15] : [b + 1, b, (v.y - .45) * 7],
      16,
    );
    m.sweep(
      [[.692, .019, .035, a, 0, skin], [.825, .035, .042, a, 0, skin], [.84, .053, .052, a], [1.14, .059, .067, a], [
        1.39,
        .079,
        .083,
        a,
      ], [1.457, .056, .061, a - s * .04]],
      dye,
      (v) => [b + 3, b + 4, (1.21 - v.y) * 7],
      medium ? 22 : 16,
    );
  }
}
