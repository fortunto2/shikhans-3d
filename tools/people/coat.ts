import { clamp, type Row, Tailor } from '../../src/people/mesh.ts';
import { Vector3 } from 'three';
const { sin, cos } = Math;
// Rest lengths across the cut and down the grain. Pin the yoke and
// project against the padded lining so gravity gathers slack at the belt.
function drape(panel: Vector3[], n: number) {
  const rest = panel.map((p) => p.clone()), delta = new Vector3();
  const edges = panel.flatMap((p, i) =>
    [i % n ? i - 1 : -1, i - n].filter((j) => j >= 0)
      .map((j) => ({ i, j, length: p.distanceTo(panel[j]) * (j === i - 1 ? 1.018 : 1) }))
  );
  for (let k = 0; k < 14; k++) {
    for (const p of panel) if (p.y < 1.39) p.y -= .001;
    for (const { i, j, length } of edges) {
      delta.subVectors(panel[i], panel[j]);
      delta.multiplyScalar(.45 * (1 - length / Math.max(1e-6, delta.length())));
      panel[i].sub(delta);
      panel[j].add(delta);
    }
    panel.forEach((p, i) => {
      const q = rest[i];
      if (q.y > 1.39) p.copy(q);
      else if (p.x * p.x + p.z * p.z < q.x * q.x + q.z * q.z) {
        p.x = q.x;
        p.z = q.z;
      }
    });
  }
}
export const hemDrop = [-.106, .053, .018, -.126, .132, .083, -.053];
export function coat(m: Tailor, id: number, dye: number, bulk: number) {
  const gold = 0xbf9355, red = 0x7c372c;
  const rows: Row[] = [
    [.46, .295, .232],
    [.474, .293, .23, 0, 0, gold],
    [.492, .293, .229, 0, 0, red],
    [.521, .286, .227],
    [.603, .269, .212],
    [.72, .257, .203],
    [.81, .244, .188],
    [.92, .221, .165],
    [1.012, .187, .146],
    [1.09, .173, .124],
    [1.14, .18, .14],
    [1.22, .193, .153],
    [1.308, .207, .163, 0, .008],
    [1.38, .214, .154, 0, .004],
    [1.415, .22, .133],
    [1.465, .211, .106],
    [1.493, .073, .077],
  ];
  // The longer skirts and shorter work coats share the waist seam.
  for (const row of rows) row[0] += hemDrop[id] * clamp((.96 - row[0]) * 2);
  const start = m.points.length, count = 72;
  m.sweep(
    rows,
    dye,
    (v, a) => v.y < .94 ? [22, sin(a) < 0 ? 3 : 8, clamp((.982 - v.y) * 3.9) * clamp(.44 + .65 * cos(a))] : [0, 1, (v.y - .94) * 5],
    m.low ? 54 : count,
    (v, a, j, c) => {
      const f = clamp((1.12 - v.y) * 2);
      // Unequal pleats converge above the hips. A few diagonal drag
      // lines run from the armhole towards the cinched waist.
      const phase = a * (11 + id % 3) + .72 * sin(5 * a + id) + f * sin(3 * a + id);
      const ridge = cos(phase) - .36 * cos(phase * 2);
      const crease = sin(12 * a + 4 * sin(v.y * 9 + cos(a) * 2) + id);
      const fold = (.008 + .012 * f) * ridge * clamp((1.16 - v.y) * 9) +
        (.004 + .004 * clamp((1.4 - v.y) * 6)) * crease * clamp((v.y - 1) * 12);
      v.x = v.x * bulk + sin(a) * fold;
      if ((j === 14 || j === 15) && id < 5) v.y += .002 * Math.abs(sin(a)) ** 4;
      v.z += cos(a) * fold;
      // Reserve room behind the seat when the knee swings forward.
      const rear = clamp(-cos(a) * 2);
      v.z -= rear * .032 * clamp((1.035 - v.y) * 8);
      v.x *= 1 + rear * .053 * clamp((1.035 - v.y) * 7);
      v.y += .011 * sin(6 * a + id) * f;
      if (cos(a) > .959) c.set(j % 3 ? red : gold);
      if (cos(a) > .98) c.set(gold);
      if (j === 2 && cos(18 * a) > .35) c.set(gold);
      if (j < 4) {
        const wear = (1 - j / 4) * (.32 + .13 * sin(7 * a + id) + .09 * cos(23 * a));
        c.r += (.29 - c.r) * wear;
        c.g += (.18 - c.g) * wear;
        c.b += (.092 - c.b) * wear;
      }
      c.multiplyScalar(.92 + fold * 12 + .045 * sin(37 * a + v.y * 61));
    },
    .175,
  );
  if (!m.low) {
    const panel = m.points.slice(start);
    drape(panel, count + 1);
    // A second line of piping follows the lapel.
    for (const s of [-1, 1]) {
      const facing: Row[] = rows.slice(3, 16).map((_, j) => {
        const p = panel[(j + 3) * (count + 1) + (s > 0 ? 1 : count - 1)];
        return [p.y, .005, .006, p.x, p.z + .004, j % 3 ? red : gold];
      });
      m.sweep(facing, gold, (v) => v.y < .94 ? [22, s < 0 ? 3 : 8, (.94 - v.y) * 2] : [0, 1, (v.y - .94) * 5], 5);
      if (id === 0 || id === 3) {
        for (let i = 0; i < 7; i++) {
          const u = i / 6;
          m.oval(1, i % 2 ? gold : 0xc5a98a, s * .112 * u, 1.245 + .147 * u * u, .174 - .05 * u ** 3, .012, .014, .006, 7);
        }
      }
    }
    // Turned edges at both lapels.
    for (const i of [0, count]) {
      const edge: Row[] = rows.map((_, j) => {
        const p = panel[j * (count + 1) + i];
        return [p.y, .008, .009, p.x, p.z, j % 2 ? gold : red];
      });
      m.sweep(edge, gold, (v) => v.y < .94 ? [22, i === 0 ? 8 : 3, (.94 - v.y) * 2.2] : [0, 1, (v.y - .94) * 5], 6);
    }
  }
  belt(m, bulk);
  // Shirt front under the open lapels, then a raised standing collar.
  // The inner edge follows the neck slightly when the head turns.
  m.sweep(
    [[1.074, .09, .144], [1.14, .105, .14], [1.22, .116, .147], [1.308, .11, .16], [1.38, .113, .148], [1.44, .094, .126], [
      1.488,
      .064,
      .072,
    ], [1.521, .056, .058]],
    0xb7a389,
    (v) => [1, 2, clamp((v.y - 1.47) * 4)],
    16,
    (v, a, j, c) => {
      const tuck = sin(6 * a + j * .4);
      v.z = v.z * (v.z < 0 ? .57 : .941) + .003 * tuck;
      c.multiplyScalar(.75 + .12 * tuck + .1 * cos(a * 5));
    },
  );
  m.sweep(
    [
      [1.454, .09, .097],
      [1.486, .082, .088],
      [1.5, .077, .082, 0, 0, red],
      [1.516, .072, .078, 0, 0, red],
      [1.52, .071, .077, 0, 0, gold],
      [1.521, .066, .071, 0, 0, gold],
      [1.503, .06, .067, 0, 0, 0x432b27],
    ],
    dye,
    (v) => [1, 2, clamp((v.y - 1.475) * 4)],
    24,
    (v, a) => {
      v.y -= .006 * cos(a);
    },
    .32,
  );
  if (id === 2 || id === 4) {
    m.sweep(
      [[.623, .417, .231, 0, -.1], [.93, .356, .218, 0, -.061], [1.31, .322, .196], [1.425, .287, .18], [1.51, .092, .098]],
      id === 4 ? 0x24212a : 0x54443a,
      (v) => [17, 1, (v.y - .96) * 2],
      32,
      (v, a) => {
        v.z += .022 * sin(11 * a);
      },
      1.07,
    );
  }
}

// Rolled edges and a shallow embossed clasp. Narrow bands change value
// at their turned edges where the leather has been rubbed smooth.
function belt(m: Tailor, bulk: number) {
  const leather = 0x4e2a20, edge = 0x805133;
  const rows: Row[] = [
    [1.032, .19, .154, 0, 0, 0x311b13],
    [1.035, .194, .156, 0, 0, edge],
    [1.043, .194, .155],
    [1.05, .192, .155],
    [1.091, .189, .151],
    [1.101, .191, .152, 0, 0, edge],
    [1.106, .187, .149, 0, 0, 0x342118],
  ];
  m.sweep(m.low ? rows.filter((_, i) => i % 2 === 0) : rows, leather, (v) => [0, 1, (v.y - .94) * 5], 24, (v, a, j, c) => {
    v.x *= bulk;
    v.y += v.x * .083 + .002 * sin(4 * a);
    c.multiplyScalar(.94 + .071 * cos(19 * a + j * .59));
  });
  if (m.low) {
    m.oval(1, 0xb08b52, 0, 1.072, .156, .042, .031, .01);
    return;
  }
  const brass = 0xb3935b, bronze = 0x795537;
  m.sweep(
    [
      [.148, .038, .027, 0, 0, bronze],
      [.158, .044, .032],
      [.163, .042, .032],
      [.165, .036, .026, 0, 0, 0xd1af72],
      [.16, .031, .022, 0, 0, bronze],
      [.162, .022, .016, 0, 0, 0x84684a],
      [.169, .015, .011],
      [.173, 0, 0, 0, 0, 0xd3b982],
    ],
    brass,
    1,
    14,
    (v, a, j, c) => {
      const z = v.y;
      v.y = 1.07 - v.z + v.x * .083;
      v.z = z;
      if (j === 3) c.multiplyScalar(.89 + .21 * cos(a * 7));
    },
  );
}
