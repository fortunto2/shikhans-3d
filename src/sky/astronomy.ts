// Port of StarLapse sky.rs sidereal_time and from_hour_angle. Local civil date
// 2026-07-15 UTC+5. Rows convert J2000 unit vectors to east, up, south.
const rad = Math.PI / 180;
export function skyRows(hour: number) {
  const days = Date.UTC(2026, 6, 14, 19) / 86400000 - 10957.5 + hour / 24;
  const t = days / 36525;
  const lst = (280.46061837 + 360.98564736629 * days + 0.000387933 * t * t - t ** 3 / 38710000 + 56.1) % 360;
  const s = Math.sin(lst * rad), c = Math.cos(lst * rad);
  const sl = Math.sin(53.55 * rad), cl = Math.cos(53.55 * rad);
  return [-s, c, 0, cl*c, cl*s, sl, sl*c, sl*s, -cl] as const;
}
export function equatorial(ra: number, dec: number) {
  const cos = Math.cos(dec * rad);
  return [cos * Math.cos(ra * rad), cos * Math.sin(ra * rad), Math.sin(dec * rad)] as const;
}

// StarLapse catalog.rs, Yale BSC5 (Hoffleit & Warren 1991, CDS V/50).
export function record(data: DataView, i: number) {
  const offset = 7 * i;
  const ra = data.getUint16(offset, true) * 360 / 65536;
  const dec = data.getInt16(offset + 2, true) * 90 / 32767;
  const magnitude = data.getInt16(offset + 4, true) / 100;
  const index = data.getInt8(offset + 6);
  return { direction: equatorial(ra, dec), magnitude, bv: index === 127 ? 0.45 : index / 50 };
}

