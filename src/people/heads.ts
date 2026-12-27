// Jaw width, cheek and eye spacing, outside corner lift, nasal projection.
// These small displacements move the eyelids and facial hair with their skin.
export const heads = [
  [-.155, .055, .0022, .001],
  [.067, -.065, -.0016, .005],
  [.121, .065, -.0026, -.001],
  [-.045, .105, .0028, -.005],
  [-.101, -.098, -.0007, .008],
  [.152, -.021, .0034, .002],
] as const;
export function identity(seed: number, index: number) {
  const h = Math.imul(index + seed * 997, 0x45d9f3b);
  return heads[((h ^ (h >>> 16)) >>> 0) % heads.length];
}

export function features(x: number, y: number, z: number) {
  const ramp = (a: number) => Math.min(1, Math.max(0, a));
  const front = ramp((z + .057) * 11) * ramp((.032 - y) * 41);
  const jaw = ramp((-y - .026) * 19);
  const mouth = ramp(1 - Math.abs(y + .074) * 53) * ramp(1 - Math.abs(x) * 28);
  const chin = ramp((-y - .085) * 33);
  const cheek = ramp(1 - Math.abs(y + .038) * 32) * ramp(Math.abs(x) * 19);
  const eye = ramp(1 - Math.abs(y + .012) * 34) * ramp((Math.abs(x) - .013) * 30);
  const nose = ramp(1 - Math.abs(y + .038) * 28) * ramp(1 - Math.abs(x) * 38);
  return [
    front * x * (jaw + .72 * mouth),
    front * x * (1 - jaw + .27 * cheek),
    front * (eye - mouth - .94 * chin),
    front * (nose + .34 * cheek + .21 * chin),
  ];
}
