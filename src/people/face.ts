import { Color } from 'three/webgpu';
import { clamp, type Row, sides, Tailor } from './mesh.ts';
const { sin, cos, abs, exp } = Math;
export function portrait(m: Tailor, id: number, skin: number, hair: number, covered = true) {
  const woman = [0, 3, 6].includes(id), old = id === 2 || id === 3, child = id >= 5;
  const scale = id === 6 ? 1.27 : id === 5 ? 1.13 : 1, start = m.points.length;
  const { detail, fine } = cranium(m, id, skin, covered, woman, old, child);
  for (const s of sides) {
    m.oval(2, 0xb36750, s * .077, -.027, 0, .012, .031, .017);
    if (!m.low) m.oval(2, 0x96523e, s * .085, -.027, .007, .005, .017, .008);

    if (!m.low) m.oval(2, 0x653427, s * .009, -.054, .105, .0031, .0014, .0016);
    if (m.low) {
      m.oval(2, 0xae8874, s * .032, -.012, .082, .015, .005, .004, 12, s * .085);
      m.oval(2, 0x37201b, s * .032, -.012, .086, .0056, .004, .002);
      m.oval(2, 0x613629, s * .031, -.008, .086, .014, .0016, .002, 12, s * .095);
      m.oval(2, hair, s * .032, .01, .087, .02, .003, .005, 12, -s * .14);
      continue;
    }
    const eye = s * .032, y = -.012 + .001 * sin(s + id);
    // A swept line follows the curve of the brow ridge or eyelid.
    function arc(colour: number, wide: number, r: number, profile: (u: number) => [number, number, number], bone = 2) {
      const rings: Row[] = Array.from({ length: 9 }, (_, j) => {
        const u = j / 4 - 1, [height, z, weight] = profile(u);
        return [eye + s * u * wide, r * weight, r * weight, height, z];
      });
      m.sweep(rings, colour, bone, 6, (v) => {
        const x = v.y;
        v.y = v.x;
        v.x = x;
      });
    }
    arc(0xb89c85, .015, .0049, (u) => [y + .0018 * u, .081 - .007 * u - .002 * u * u, 1 - u * u], 20);
    m.oval(21, 0x543524, eye, y, .086, .0056, .0056, .0016);
    m.oval(21, 0x151417, eye, y + .0001, .087, .0027, .0028, .0014, 8);
    m.oval(21, 0xffedcc, eye - .0015, y + .0011, .0892, .0012, .0012, .00085, 6);
    arc(0x40251e, .016, .00082, (u) => [y + .0018 * u + .0031 * (1 - u * u), .089 - .007 * u - .004 * u * u, 1 - .66 * u * u], 20);
    arc(
      old ? 0x8c513b : woman ? 0xaf6749 : 0x965136,
      .0165,
      .003,
      (u) => [y + .002 * u + .006 * (1 - u * u), .086 - .007 * u - .004 * u * u, 1 - .96 * u * u],
      20,
    );
    arc(
      old ? 0x854632 : 0xb47254,
      .016,
      .0018,
      (u) => [y + .001 * u - .0056 * (1 - u * u), .086 - .007 * u - .005 * u * u, 1 - .92 * u * u],
    );
    arc(
      !covered ? hair : new Color(hair).lerp(new Color(skin), old ? .3 : .15).getHex(),
      .021,
      woman ? .002 : .0026,
      (u) => [
        .007 + .003 * sin((u + 1) * 1.84) + .0004 * sin(9 * u + id) + s * .001,
        .09 - .011 * u - .006 * u * u,
        1 - .32 * u - .62 * u * u - .38 * Math.max(0, -u) ** 4,
      ],
    );
    // Sparse creases and the hood over the tarsal fold.
    arc(
      old ? 0x814332 : 0x975438,
      .016,
      .00068,
      (u) => [y + .0015 * u + .009 * (1 - u * u), .085 - .007 * u - .003 * u * u, 1 - u * u],
    );
    if (old) {
      for (const q of [-1, 1]) arc(0x7d4538, .012, .00082, (u) => [y + .001 * q + .003 * u * q, .067 - .009 * u, 1 - u * u]);
    }
    if (old) arc(0x864431, .014, .0011, (u) => [y - .009 + .003 * u * u, .081 - .008 * u, 1 - u * u]);
  }
  if (m.low) m.oval(2, 0x77362f, 0, -.075, .094, .022, .003, .003, 12);
  else {
    for (const layer of [-1, 1, 0]) {
      const lip: Row[] = Array.from({ length: 15 }, (_, j) => {
        const u = j / 7 - 1, w = 1 - u * u;
        const y = -.075 + (old ? -.0018 : child ? .005 : .0027) * u * u + .00045 * sin(6 * u + id) +
          layer * (.0024 + .0008 * sin(5 * abs(u))) * w;
        return [
          u * (woman ? .0235 : .025),
          (layer ? .0034 : .0008) * w,
          .0022 * w,
          y,
          .096 - .0075 * u * u + (layer === 0 ? .001 : 0),
        ];
      });
      m.sweep(lip, layer < 0 ? 0xa65b4b : layer ? 0x8c493e : 0x66362b, 2, 6, (v) => {
        const x = v.y;
        v.y = v.x;
        v.x = x;
      });
    }
  }
  if (!woman && !child) beard(m, start, Math.round(detail * m.density), fine.length, hair, old);
  if (covered) headdress(m, id, hair, woman, child);
  else {
    m.oval(2, hair, 0, .037, -.029, .084, .091, .086, 26);
    m.oval(2, hair, 0, -.013, -.068, .077, .061, .049, 24);
    for (const s of sides) m.oval(2, hair, s * .073, .017, .017, .009, .039, .043, 18);
  }
  for (let i = start; i < m.points.length; i++) m.points[i].multiplyScalar(scale).y += 1.64;
}

function cranium(m: Tailor, id: number, skin: number, covered: boolean, woman: boolean, old: boolean, child: boolean) {
  const jaw = child ? .86 : woman ? (old ? .99 : .93) : (id === 4 ? 1.085 : 1.012);
  // Chin, mandibular angle, cheek, temporal hollow and cranial vault.
  const skull: Row[] = [
    [-.115, .003, .004, 0, .052],
    [-.111, .031 * jaw, .044, 0, .042],
    [-.101, .045 * jaw, .066, 0, .022],
    [-.087, .058 * jaw, .078, 0, .012],
    [-.074, .065 * jaw, .086, 0, .004],
    [-.059, .07, .092, 0, 0],
    [-.052, .072, .093, 0, -.002],
    [-.046, .074, .095, 0, -.004],
    [-.04, .076, .096, 0, -.005],
    [-.033, .078, .096, 0, -.006],
    [-.021, .079, .096, 0, -.007],
    [-.011, .078, .094, 0, -.007],
    [.002, .076, .095, 0, -.007],
    [.014, .076, .098, 0, -.006],
    [.026, .078, .099, 0, -.006],
    [.05, .079, .096, 0, -.006],
    [.077, .073, .082, 0, -.009],
    [.1, .055, .062, 0, -.01],
    [.115, .028, .035],
    [.119, .001, .001],
  ];
  // Place extra facial loops where the nose, lip and chin meet.
  const fine: Row[] = [];
  for (const [i, r] of skull.entries()) {
    if (covered && !m.low && i > 1 && i < 11) {
      const p = skull[i - 1];
      fine.push([.5 * (r[0] + p[0]), .5 * (r[1] + p[1]), .5 * (r[2] + p[2]), 0, .5 * ((r[4] ?? 0) + (p[4] ?? 0))]);
    }
    if (!m.low || ![2, 6, 8, 11, 16, 18].includes(i)) fine.push(r);
  }
  const detail = m.low ? 64 : 84;
  m.sweep(fine, skin, 2, detail, (v, a, _j, c) => {
    const x = abs(v.x), y = v.y;
    const g = (u: number, w: number) => exp(-((u / w) ** 2));
    if (cos(a) > 0) {
      const orbit = g(x - .032, .021) * g(y + .009, .014);
      v.z += .009 * g(x - .045, .025) * g(y + .031, .024) - .004 * orbit +
        .007 * g(x - .035, .027) * g(y - .013, .011) + .005 * g(x, .025) * g(y + .074, .03);
      // Blend the nasal bridge into the orbits, with a wider tip.
      v.z += g(x, .017) * (.011 * g(y + .022, .037) + .011 * g(y + .042, .014));
      v.z += .006 * g(y + .048, .007) * g(x - .012, .007);
      v.z -= .002 * g(y + .055, .0035) * g(x - .01, .005);
      c.multiplyScalar(1 - .13 * g(y + .05, .005) * g(x - .016, .004) + .085 * g(y + .043, .006) * g(x, .009));
      v.z -= .0025 * g(x - .023, .009) * g(y + .067, .021) * (old ? 1.8 : .7);
      c.multiplyScalar(1 - .4 * orbit - .33 * g(y + .056, .0048) * g(x, .017));
      if (covered) {
        // Brow shadow, tear trough and the light shelf of the cheek.
        c.multiplyScalar(1 - .18 * g(y + .002, .009) * g(x - .027, .022) -
          .17 * g(y + .017 + .15 * x, .005) * g(x - .023, .016) + .16 * g(y + .03, .008) * g(x - .047, .016));
        c.multiplyScalar(1 + .21 * g(x, .009) * g(y + .025, .021) - .16 * g(x - .015, .006) * g(y + .033, .019));
        // Let the cheek roll inward to meet the mouth, with a broken edge.
        const fold = g(x - .021 + .38 * (y + .052), .004) * g(y + .064, .014);
        v.z -= .0012 * fold;
        c.multiplyScalar(1 - (old ? .35 : .16) * fold + .06 * sin(a * 57 + 481 * y) * cos(y * 290 + 28 * a));
      }
      const blush = g(y + .039, .021) * g(x - .046, .027) + .85 * g(y + .044, .016) * g(x, .017);
      c.r *= 1 + .06 * blush;
      c.g *= 1 - .22 * blush;
      c.b *= 1 - .155 * blush;
      c.multiplyScalar(1 - .13 * g(y + .087, .004) * g(x, .021) + .074 * g(y + .035, .014) * g(x - .047, .02));
      if (y < -.025) v.x *= 1 - .055 * g(y + .078, .042);
      c.multiplyScalar(1 - .2 * g(y + .11, .015) - .09 * g(x - .069, .021));
    }
    v.x += .0011 * sin(y * 36 + id);
    if (cos(a) > 0) {
      // Break the hard plane between the philtrum, chin and cheeks.
      v.z += .002 * g(x - .007, .005) * g(y + .063, .01) - .0014 * g(x, .004) * g(y + .065, .008);
      v.z += .003 * g(x, .021) * g(y + .098, .011) - .002 * g(x - .025, .008) * g(y + .076, .01);
      c.multiplyScalar(1 - .12 * g(x - .02, .006) * g(y + .076, .009));
    }
  });

  return { detail, fine };
}

function headdress(m: Tailor, id: number, hair: number, woman: boolean, child: boolean) {
  m.oval(2, hair, 0, .013, -.048, .081, .094, .057, 18);
  const fur = child ? 0x795138 : 0x48332b, red = 0x823124, gold = 0xc39856;
  if (woman && !child) {
    m.sweep([[.022, .085, .107], [.058, .09, .112], [.097, .075, .092], [.129, .042, .059], [.135, .002, .002]], red, 2, 30);
    m.sweep([[.075, .089, .106], [.082, .086, .105], [.089, .083, .1]], 0xba5431, 2, 36, (v, a, j, c) => {
      v.y += .004 * cos(a * 14);
      if (j === 1) c.set(gold);
    });
    m.sweep([[.025, .089, .11], [.039, .09, .112]], gold, 2, 32);
    for (const s of sides) {
      for (let j = 0; j < 9; j++) {
        m.oval(2, j % 3 ? 0xc93422 : 0xd4bb89, s * (.072 + .002 * sin(j)), .022 - j * .011, .072, .005, .006, .006, 6);
      }
    }
    for (let i = -13; i <= 13; i++) {
      const a = i * .112;
      m.oval(2, i % 3 ? 0xd44327 : 0xffdd93, .089 * sin(a), .024, .112 * cos(a), .005, .006, .005, 6);
    }
    m.sweep(
      [[-.257, .174, .124, 0, -.065], [-.183, .13, .106, 0, -.046], [-.102, .105, .102, 0, -.029], [-.024, .10, .122, 0, -.012], [
        .053,
        .095,
        .127,
      ]],
      id === 3 ? 0x493638 : 0x8a3b2b,
      2,
      64,
      (v, a, j, c) => {
        const pleat = sin(9 * a + v.y * 5) + .4 * cos(13 * a + v.y * 9);
        v.x += .006 * sin(a) * pleat;
        v.z += .011 * cos(a) * pleat;
        c.multiplyScalar(.85 + .18 * pleat + .08 * sin(a * 36));
        v.y += .003 * cos(17 * a);
      },
      1.03,
    );
  } else {
    m.sweep(
      [[.022, .093, .116], [.094, .095, .112], [.126, .072, .086, 0, -.009], [child ? .15 : .179, .041, .045, 0, -.021], [
        child ? .155 : .226,
        .006,
        .007,
        0,
        -.042,
      ]],
      0x57352c,
      2,
      38,
      (v, a, j, c) => {
        const fold = sin(9 * a + j * .56) + .3 * sin(16 * a + j * .85);
        if (j < 4) {
          v.x += sin(a) * .003 * fold;
          v.z += cos(a) * .003 * fold;
        }
        c.multiplyScalar(.96 + .14 * fold);
      },
    );
    // A rolled fur band, dense at the crown with a ragged lower edge.
    const roll: Row[] = [[.015, .091, .115], [.02, .101, .128], [.029, .106, .133], [.055, .108, .133], [.079, .106, .129], [
      .091,
      .101,
      .121,
    ], [.097, .091, .11]];
    m.sweep(roll, fur, 2, 80, (v, a, j, c) => {
      const tuft = sin(33 * a + sin(17 * a) + j * 1.9) + .54 * cos(29 * a - j * 3.4);
      v.y += .0018 * tuft - .023 * (1 - cos(a)) + .005 * sin(3 * a);
      v.x += sin(a) * .0025 * tuft;
      v.z += cos(a) * .0025 * tuft;
      c.multiplyScalar(.85 + .21 * tuft + .13 * sin(15 * a + j * .67));
    });
  }
  if (woman && !child) {
    for (const s of sides) {
      for (let t = 0; t < 3; t++) {
        // Three plaits leave the temple together and fall over the collar.
        const rows: Row[] = Array.from({ length: 51 }, (_, i) => {
          const u = i / 50, y = -.385 + u * .414;
          const phase = 14 * Math.PI * u + t * 2 * Math.PI / 3;
          const w = .0035 + .007 * Math.sqrt(u);
          const x = .063 + .022 * Math.sin(Math.PI * u) + .017 * clamp(-y * 4);
          const z = .053 + .079 * clamp((-y - .046) * 5.62) + .027 * clamp((-y - .217) * 10);
          return [
            y,
            w,
            w,
            s * (x + 1.02 * w * sin(phase)),
            z + .58 * w * sin(phase * 2),
            i === 4 || i === 5 ? gold : i === 6 ? red : hair,
          ];
        });
        m.sweep(rows, hair, (v) => [2, 1, (-v.y - .06) * 6], 7, (v, a, j, c) => {
          c.multiplyScalar(.82 + .44 * sin(2 * a + j * .77 + t) + .25 * t);
        });
      }
    }
    return;
  }
  for (const s of sides) {
    const b = s < 0 ? 13 : 15, x = s * .082;
    m.sweep(
      [
        [-.297, .003, .004, x, -.143],
        [-.251, .018, .017, x, -.143, 0xdfab6e],
        [-.235, .025, .022, x, -.132],
        [-.157, .029, .026, x, -.116],
        [-.055, .014, .016, x, -.068],
        [.04, .01, .01, x, -.05],
      ],
      woman ? hair : 0x984421,
      (v) => [b, b + 1, (-v.y - .104) * 10],
      16,
      (v, a, j, c) => {
        v.y += .006 * sin(8 * a + j);
        c.multiplyScalar(.75 + .26 * sin(5 * a));
      },
    );
  }
}

// Scatter tapered slivers over the same interpolated surface as the cheeks.
// The diffuse stubble fades over several loops, continuing under the strands.
function beard(m: Tailor, start: number, n: number, rows: number, hair: number, old: boolean) {
  let state = 419;
  const rand = () => ((state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 4294967296);
  const tone = new Color(hair).convertLinearToSRGB().toArray();
  function density(u: number, y: number) {
    const x = abs(u);
    const moustache = clamp(1 - abs(y + .064 + x * .31) / .009) * clamp((.034 - x) * 135) * clamp(x * 310);
    const lip = clamp((x - .016) * 129) + clamp((-y - .087) * 113);
    const line = clamp((-.09 + x * .68 - y + .014 * sin(70 * x) - .003 * sin(231 * x)) * 64);
    return Math.max(.93 * moustache, line * Math.min(lip, 1));
  }
  for (let j = 0; j < rows - 1; j++) {
    for (let i = -n / 4; i < n / 4; i++) {
      const k = start + j * n + (i + n) % n, right = i === -1 ? k - n + 1 : k + 1;
      const a = m.points[k], b = m.points[right], c = m.points[k + n], d = m.points[right + n];
      if (a.y > -.021) continue;
      const weight = density(a.x, a.y) * (.61 + .24 * rand());
      for (let ch = 0; ch < 3; ch++) {
        const p = k * 3 + ch;
        m.shades[p] = Math.round(m.shades[p] * (1 - weight) + 255 * tone[ch] * weight);
      }
      for (let r = 0; r < (m.low ? 0 : m.density < 1 ? 1 : 4); r++) {
        const u = rand(), v = rand();
        const p = a.clone().lerp(b, u).lerp(c.clone().lerp(d, u), v);
        if (rand() > density(p.x, p.y) || p.z < -.018) continue;
        const upper = p.y > -.079 && abs(p.x) < .031;
        const len = (.004 + .010 * rand()) * (upper ? .57 : old ? 2.1 : 1);
        const x = p.x, y = p.y, z = p.z + .00065;
        const w = .00046 + rand() * .00076;
        const skew = upper ? x * .28 : -x * .085 + .004 * (rand() - .5);
        const k = m.points.length;
        m.points.push(p.clone().set(x - w, y, z), p.clone().set(x + skew, y - len, z + .0025), p.clone().set(x + w, y, z));
        const value = .71 + 1.18 * rand();
        for (let j = 0; j < 3; j++) {
          m.joints.push(2, 2, 0);
          for (const channel of tone) m.shades.push(Math.round(255 * clamp(channel * value)));
        }
        m.index.push(k, k + 1, k + 2);
      }
    }
  }
}
