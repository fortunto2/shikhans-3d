import { sides, Tailor, type Weight } from './mesh.ts';
// At thirty metres a boot is about two pixels wide. Keep the hat profile,
// hem, belt and swinging limbs, drop the interior layers and ornaments.
export function distant(m: Tailor, id: number, dye: number, skin: number, bulk: number) {
  const cap = id === 0 || id === 3, hat = cap ? 0xa23822 : 0x493022;
  const size = id === 6 ? 1.27 : id === 5 ? 1.13 : 1;
  m.sweep(
    [[1.46, .055, .05], [1.58, .079, .088], [1.664, .084, .099], [1.674, .104, .122, 0, 0, hat], [1.737, .097, .117, 0, 0, hat], [
      1.64 + (cap || id >= 5 ? .143 : .229),
      .008,
      .01,
      0,
      0,
      hat,
    ]],
    skin,
    2,
    20,
    (v) => {
      v.x *= size;
      v.z *= size;
      v.y = 1.64 + (v.y - 1.64) * size;
    },
  );
  m.sweep(
    [
      [.468, .293, .218, 0, 0, 0xb76532],
      [.52, .285, .22],
      [.91, .2, .151],
      [1.04, .177, .14, 0, 0, 0x3f211c],
      [1.105, .172, .142, 0, 0, 0x3f211c],
      [1.31, .202, .151],
      [1.426, .225, .121],
      [1.494, .056, .065],
    ],
    dye,
    (v, a): Weight => v.y < .94 ? [0, Math.sin(a) < 0 ? 3 : 8, (.94 - v.y) * 1.67] : [0, 1, (v.y - .94) * 5],
    24,
    (v) => {
      v.x *= bulk;
    },
  );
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
      ], [1.447, .044, .056, a - s * .04]],
      dye,
      (v) => [b + 3, b + 4, (1.21 - v.y) * 7],
      16,
    );
  }
}
