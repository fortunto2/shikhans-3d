import { type Row, Tailor } from './mesh.ts';

// Palm in the sagittal plane, thumb forward. Two linked bends wrap
// the four fingers around a common grip, leaving the thumb opposed.
export function hand(m: Tailor, s: number, skin: number) {
  const x = .223 * s, palm = s < 0 ? 18 : 19, knuckle = s < 0 ? 23 : 26, arm = s < 0 ? 7 : 12;
  m.sweep(
    [[.728, .014, .035, x], [.746, .02, .042, x], [.776, .024, .043, x], [.799, .022, .037, x], [.822, .018, .03, x], [
      .855,
      .022,
      .028,
      x,
    ]],
    skin,
    (v) => [arm, palm, (.843 - v.y) * 31],
    14,
    (p, a) => {
      p.x += s * .003 * Math.sin(a * 2);
    },
  );
  for (let f = 0; f < 4; f++) {
    const z = (f - 1.5) * .0195, len = [.069, .081, .087, .079][f], w = [.0077, .0088, .0092, .009][f];
    const rows: Row[] = [[1, 0], [.957, .8], [.75, .89], [.67, 1], [.5, .91], [.413, 1.05], [.27, .96], [0, 1.1], [-.18, 1.1]]
      .map(([u, r]) => [.735 - u * len, w * r, w * r, x - s * (.003 + u * u * .014), z + u * (f - 1.5) * .002]);
    m.sweep(
      m.low ? rows.filter((_, i) => i % 2 === 0) : rows,
      skin,
      (v) => v.y > .718 ? [palm, knuckle, (.74 - v.y) * 55] : [knuckle, knuckle + 1, (.705 - v.y) * 58],
      8,
      (v, a, j, c) => {
        if (j === 3 || j === 5) c.g *= .87;
        if (j < 3 && Math.sin(a) * s > .53) c.multiplyScalar(1.18);
      },
    );
  }
  m.sweep(
    [
      [.715, 0, 0, x - s * .032, .043],
      [.719, .01, .01, x - s * .033, .043],
      [.739, .011, .011, x - s * .034, .047],
      [.75, .012, .013, x - s * .032, .047],
      [.772, .015, .017, x - s * .022, .037],
      [.789, .013, .017, x - s * .012, .025],
      [.796, .006, .012, x - s * .008, .017],
    ],
    skin,
    (v) => [palm, knuckle + 2, (.785 - v.y) * 29],
    10,
  );
}
