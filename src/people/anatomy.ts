import { clamp, type Row, type Tailor } from './mesh.ts';
import { measures } from './measure.ts';
type Volume = [number, number, number, number, number, number];
// Ellipsoid distance estimate in metres. Smooth the union across the seams
// between the muscle bellies and the enclosing subcutaneous layer.
function distance(parts: Volume[], x: number, y: number, z: number, blend: number) {
  let d = 1;
  for (const [cx, cy, cz, rx, ry, rz] of parts) {
    const e = (Math.hypot((x - cx) / rx, (y - cy) / ry, (z - cz) / rz) - 1) * Math.min(rx, ry, rz);
    const h = Math.max(blend - Math.abs(d - e), 0);
    d = Math.min(d, e) - .25 * h * h / blend;
  }
  return d;
}
// March radially on each horizontal section. A regular quad grid keeps
// the seam along the spine and makes the shoulder and hip loops predictable.
export function anatomy(id: number, bulk: number) {
  const female = id === 0 || id === 3 || id === 6, child = id >= 5;
  const fat = [.008, .004, .006, .022, .011, .005, .009][id];
  const pec = id === 4 ? .055 : .037;
  const parts: Volume[] = [
    [0, .941, 0, female ? .166 : .153, .132, .113],
    [0, 1.093, .006, (female ? .112 : .129) + fat, .225, .089 + fat],
    [0, 1.295, 0, .156, .167, .096],
    [0, 1.468, 0, .055, .11, .054],
  ];
  for (const s of [-1, 1]) {
    parts.push([s * .078, 1.322, .063, .087, .079, child ? .029 : female ? .065 : pec], [s * .114, 1.374, -.012, .075, .058, .071], [
      s * .068,
      .908,
      -.041,
      .081,
      .076,
      .073,
    ]);
  }
  const rows: Row[] = Array.from({ length: 27 }, (_, j) => [.838 + .025 * j, 1, 1]);
  function sample(y: number, a: number) {
    const dx = Math.sin(a), dz = Math.cos(a);
    let lo = 0, hi = .269;
    for (let i = 0; i < 13; i++) {
      const r = (lo + hi) / 2;
      if (distance(parts, r * dx, y, r * dz, .024) > 0) hi = r;
      else lo = r;
    }
    return { x: dx * lo * bulk, z: dz * lo };
  }
  return { rows, sample };
}

// The leather last encloses the ball, heel and all five toes.
// Project the toe box out to the padded envelope at each lateral sample.
export function last(s: number) {
  const toes: Volume[] = Array.from(
    { length: 5 },
    (_, i) => [s * (i * .018 - .035), .042, .158 - i * .005, .013, .016, .03 - .002 * i],
  );
  return (x: number, y: number, z: number) => {
    if (z < .117) return z;
    let front = z;
    for (let k = .12; k < .204; k += .002) if (distance(toes, x, y, k, .012) < .011) front = k;
    return z + (front - z) * clamp((z - .117) * 18);
  };
}

// Grade the whole garment together, including lining, facings and piping.
// Sleeves keep their bind axes. IK translates them onto the narrower yoke.
export function grade(m: Tailor, id: number, bulk: number) {
  if (id >= 5) return;
  const { sleeve, shoulder } = measures(id);
  m.points.forEach((v, i) => {
    const joint = m.joints[3 * i];
    if ([6, 7, 11, 12, 18, 19, 23, 24, 25, 26, 27, 28].includes(joint)) {
      const x = Math.sign(v.x) * .223;
      const amount = 1 - (1 - sleeve) * clamp((v.y - .825) * 6);
      v.x = x + (v.x - x) * amount;
      v.z *= .91 + .09 * clamp((.96 - v.y) * 9);
      if (v.y < .834) v.y += (.834 - v.y) * .046;
      if (v.y > 1.34) {
        if (m.joints[3 * i + 1] === 1) m.joints[3 * i + 2] = 0;
        v.y += (v.y - 1.34) * (.38 + (id === 0 || id === 3 ? .15 : .067));
      }
    } else if (joint === 17) {
      v.x *= .78;
      v.y = Math.min(v.y, 1.517 - .393 * Math.abs(v.x));
    } else if (joint <= 1 && m.joints[3 * i + 1] !== 2 && v.y > 1.09) {
      const t = clamp((v.y - 1.09) * 3.7);
      const collar = clamp((v.y - 1.419) * 12) * clamp((.109 - Math.abs(v.x)) * 29);
      v.x *= 1 + (1 - collar) * t * (shoulder / (.212 * bulk) - 1);
      v.z *= 1 - .12 * t * (1 - collar);
      if (id === 3) v.y += .014 * clamp((v.y - 1.36) * 14) * clamp((Math.abs(v.x) - .079) * 16);
      v.y = Math.min(v.y, 1.519 - .414 * Math.abs(v.x));
    }
  });
}
