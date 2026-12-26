import { clamp, type Row, Tailor } from './mesh.ts';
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
export function coat(m: Tailor, id: number, dye: number, bulk: number) {
  const gold = 0xe7ad56, red = 0xa93222;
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
    [1.22, .193, .155],
    [1.308, .207, .18, 0, .012],
    [1.38, .212, .153],
    [1.425, .227, .141],
    [1.465, .179, .115],
    [1.493, .073, .077],
  ];
  // The longer skirts and shorter work coats share the waist seam.
  for (const row of rows) row[0] += [-.106, .053, .018, -.126, .132, .083, -.053][id] * clamp((.96 - row[0]) * 2);
  const start = m.points.length, count = 44;
  m.sweep(
    rows,
    dye,
    (v, a) => v.y < .94 ? [0, sin(a) < 0 ? 3 : 8, clamp((.982 - v.y) * 3.9) * clamp(.44 + .65 * cos(a))] : [0, 1, (v.y - .94) * 5],
    44,
    (v, a, j, c) => {
      const f = clamp((1.12 - v.y) * 2);
      const fold = (.006 + f * .013) * (sin(13 * a + v.y * 3 + id) + .44 * cos(21 * a - j * .26));
      v.x = v.x * bulk + sin(a) * fold;
      v.z += cos(a) * fold;
      // Reserve room behind the seat when the knee swings forward.
      const rear = clamp(-cos(a) * 2);
      v.z -= rear * .032 * clamp((1.035 - v.y) * 8);
      v.x *= 1 + rear * .053 * clamp((1.035 - v.y) * 7);
      v.y += .011 * sin(6 * a + id) * f;
      if (cos(a) > .959) c.set(j % 3 ? red : gold);
      if (cos(a) > .98) c.set(gold);
      if (j === 2 && cos(18 * a) > .35) c.set(gold);
      c.multiplyScalar(.89 + fold * 10 + .052 * sin(37 * a + v.y * 61));
    },
    .175,
  );
  const panel = m.points.slice(start);
  drape(panel, count + 1);
  // A second line of piping follows the lapel.
  for (const s of [-1, 1]) {
    const facing: Row[] = rows.slice(3, 16).map((_, j) => {
      const p = panel[(j + 3) * (count + 1) + (s > 0 ? 1 : count - 1)];
      return [p.y, .005, .006, p.x, p.z + .004, j % 3 ? red : gold];
    });
    m.sweep(facing, gold, (v) => v.y < .94 ? [0, s < 0 ? 3 : 8, (.94 - v.y) * 2] : [0, 1, (v.y - .94) * 5], 5);
    if (id === 0 || id === 3) {
      for (let i = 0; i < 7; i++) {
        const u = i / 6;
        m.oval(1, i % 2 ? gold : 0xc5a98a, s * .112 * u, 1.245 + .147 * u * u, .184 - .061 * u ** 3, .012, .014, .006, 7);
      }
    }
  }
  // Turned edges at both lapels.
  for (const i of [0, count]) {
    const edge: Row[] = rows.map((_, j) => {
      const p = panel[j * (count + 1) + i];
      return [p.y, .008, .009, p.x, p.z, j % 2 ? gold : red];
    });
    m.sweep(edge, gold, (v) => v.y < .94 ? [0, i === 0 ? 8 : 3, (.94 - v.y) * 2.2] : [0, 1, (v.y - .94) * 5], 6);
  }
  m.sweep(
    [[1.032, .19, .154], [1.047, .189, .152], [1.102, .187, .149], [1.11, .183, .15]],
    0x50271a,
    (v) => [0, 1, (v.y - .94) * 5],
    26,
    (v) => {
      v.x *= bulk;
      v.y += v.x * .083;
    },
  );
  m.oval(1, gold, 0, 1.072, .154, .042, .031, .009);
  // High linen throat below the open collar bridges the neck and shirt.
  m.sweep([[1.373, .113, .104], [1.44, .094, .08], [1.488, .063, .068], [1.502, .062, .066]], 0xceac85, 1, 18);
  m.sweep(
    [[1.45, .086, .088], [1.49, .081, .08], [1.513, .073, .074, 0, 0, red], [1.519, .072, .073, 0, 0, gold]],
    dye,
    1,
    24,
    undefined,
    .31,
  );
  if (id === 2 || id === 4) {
    m.sweep(
      [[.623, .417, .231, 0, -.1], [.93, .356, .218, 0, -.061], [1.31, .322, .196], [1.425, .287, .18], [1.51, .092, .098]],
      0x54443a,
      (v) => [17, 1, (v.y - .96) * 2],
      32,
      (v, a) => {
        v.z += .022 * sin(11 * a);
      },
      1.07,
    );
  }
}
