import { type Row, sides, Tailor } from './mesh.ts';
const { sin, cos, abs, exp } = Math;
export function portrait(m: Tailor, id: number, skin: number, hair: number) {
  const woman = [0, 3, 6].includes(id), old = id === 2 || id === 3, child = id >= 5;
  const scale = id === 6 ? 1.27 : id === 5 ? 1.13 : 1, start = m.points.length;
  const jaw = child ? .86 : woman ? (old ? .99 : .93) : (id === 4 ? 1.085 : 1.012);
  // Chin, mandibular angle, cheek, temporal hollow and cranial vault.
  const skull: Row[] = [
    [-.115, .003, .004, 0, .052],
    [-.111, .034 * jaw, .043, 0, .042],
    [-.101, .048 * jaw, .065, 0, .022],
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
    if (i > 1 && i < 11) {
      const p = skull[i - 1];
      fine.push([.5 * (r[0] + p[0]), .5 * (r[1] + p[1]), .5 * (r[2] + p[2]), 0, .5 * ((r[4] ?? 0) + (p[4] ?? 0))]);
    }
    fine.push(r);
  }
  m.sweep(fine, skin, 2, 60, (v, a, _j, c) => {
    const x = abs(v.x), y = v.y;
    const g = (u: number, w: number) => exp(-((u / w) ** 2));
    if (cos(a) > 0) {
      const orbit = g(x - .032, .021) * g(y + .009, .014);
      v.z += .012 * g(x - .045, .025) * g(y + .031, .024) - .004 * orbit +
        .007 * g(x - .035, .027) * g(y - .013, .011) + .005 * g(x, .025) * g(y + .074, .03);
      // Blend the nasal bridge into the orbits, with a wider tip.
      v.z += g(x, .014) * (.013 * g(y + .023, .031) + .014 * g(y + .043, .011));
      v.z += .009 * g(y + .048, .006) * g(x - .012, .006);
      v.z -= .0025 * g(x - .023, .009) * g(y + .067, .021) * (old ? 1.8 : .7);
      c.multiplyScalar(1 - .24 * orbit - .17 * g(y + .058, .008) * g(x, .018));
      const blush = g(y + .039, .021) * g(x - .046, .027);
      c.g *= 1 - .18 * blush;
      c.b *= 1 - .08 * blush;
      c.multiplyScalar(1 - .13 * g(y + .087, .004) * g(x, .021) + .074 * g(y + .035, .014) * g(x - .047, .02));
      if (y < -.025) v.x *= 1 - .07 * g(y + .078, .042);
      c.multiplyScalar(1 - .2 * g(y + .11, .015) - .09 * g(x - .069, .021));
    }
    v.x += .0015 * sin(y * 36 + id);
  });
  m.oval(2, skin, 0, -.044, .105, .011, .009, .009, 12);
  for (const s of sides) {
    m.oval(2, skin, s * .077, -.027, 0, .012, .031, .017);
    m.oval(2, 0x96523e, s * .085, -.027, .007, .005, .017, .008);
    m.oval(2, skin, s * .011, -.048, .098, .007, .0055, .006);
    m.oval(2, 0x562f24, s * .009, -.051, .103, .0035, .0014, .0018);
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
    arc(0xceb4a0, .015, .0052, (u) => [y + .0018 * u, .081 - .007 * u - .002 * u * u, 1 - u * u], 20);
    m.oval(21, 0x3d271c, eye, y, .086, .0049, .0046, .0017);
    m.oval(21, 0x181415, eye, y + .0003, .087, .0028, .003, .0014, 8);
    m.oval(21, 0xffedcc, eye - .0015, y + .002, .0885, .00085, .00085, .0005, 6);
    arc(0x452921, .016, .0011, (u) => [y + .0018 * u + .0041 * (1 - u * u), .086 - .007 * u - .004 * u * u, 1 - .66 * u * u], 20);
    arc(skin, .017, .003, (u) => [y + .002 * u + .007 * (1 - u * u), .084 - .007 * u - .004 * u * u, 1 - .84 * u * u], 20);
    arc(0xb47254, .016, .0018, (u) => [y + .001 * u - .0052 * (1 - u * u), .084 - .007 * u - .005 * u * u, 1 - .92 * u * u]);
    arc(
      hair,
      .02,
      woman ? .0026 : .0041,
      (u) => [.009 + .004 * sin((u + 1) * 1.84) + s * .001, .09 - .011 * u - .006 * u * u, 1 - .5 * u - .47 * u * u],
    );
    if (old) arc(0x864431, .014, .0011, (u) => [y - .009 + .003 * u * u, .081 - .008 * u, 1 - u * u]);
  }
  for (const layer of [-1, 1, 0]) {
    const lip: Row[] = Array.from({ length: 15 }, (_, j) => {
      const u = j / 7 - 1, w = 1 - u * u;
      const y = -.075 + .002 * u * u + .00065 * sin(6 * u + id) + layer * (.0024 + .0008 * sin(5 * abs(u))) * w;
      return [u * .022, (layer ? .0033 : .00075) * w, .0022 * w, y, .095 - .007 * u * u + (layer === 0 ? .001 : 0)];
    });
    m.sweep(lip, layer < 0 ? 0xb56354 : layer ? 0x994c42 : 0x522521, 2, 6, (v) => {
      const x = v.y;
      v.y = v.x;
      v.x = x;
    });
  }
  if (!woman && !child) {
    m.sweep(
      [[-.125 - (old ? .113 : .01), .008, .009, 0, .069], [-.112, .042, .044, 0, .046], [-.088, .061, .079, 0, .012], [
        -.051,
        .073,
        .055,
        0,
        .003,
      ]],
      hair,
      2,
      26,
      (v, a, j) => {
        v.y += .006 * sin(11 * a);
        if (j === 3) v.y += .05 * (1 - Math.max(0, cos(a)));
      },
    );
    for (let i = 0; i < 13; i++) {
      const x = (i - 6) * .007, z = .086 - 8 * x * x;
      m.oval(2, hair, x, -.113 + .005 * sin(i * 76), z, .006, .011, .004, 6);
    }
    for (const s of sides) m.oval(2, hair, s * .015, -.066, .095, .021, .007, .006, 12, -s * .37);
  }
  headdress(m, id, hair, woman, child);
  for (let i = start; i < m.points.length; i++) m.points[i].multiplyScalar(scale).y += 1.64;
}

function headdress(m: Tailor, id: number, hair: number, woman: boolean, child: boolean) {
  m.oval(2, hair, 0, .013, -.048, .081, .094, .057, 18);
  const fur = child ? 0x795138 : 0x412926, red = 0x912b21, gold = 0xe4ab50;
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
      id === 3 ? 0x493638 : 0xb73925,
      2,
      32,
      (v, a) => {
        v.z += .009 * sin(11 * a + 5 * v.y);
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
      0x66392a,
      2,
      22,
    );
    m.sweep([[.017, .092, .115], [.026, .105, .132], [.083, .107, .129], [.097, .091, .11]], fur, 2, 40, (v, a, j, c) => {
      v.y += .003 * sin(13 * a + j) - .028 * (1 - cos(a));
      c.multiplyScalar(.92 + .18 * sin(19 * a + j));
    });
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
