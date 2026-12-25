// Shared by the terrain worker and the scene. Compass azimuth is clockwise
// from north (-Z). The approved shot is the reference for the fine shadow.
export const evening = { height: 14, azimuth: 286, hour: 20.1 };
export const rad = Math.PI / 180;
const phi = (90 - evening.height) * rad, theta = (180 - evening.azimuth) * rad;
export const reference: [number, number, number] = [Math.sin(theta) * Math.sin(phi), Math.cos(phi), Math.cos(theta) * Math.sin(phi)];

// July 15 declination and equation of time, local clock UTC+5.
const lat = 53.55 * rad, dec = 21.5 * rad;
export const noon = 12 + 5 - 56.1 / 15 + 6 / 60;
export const direction = (h: number) => {
  const t = (h - noon) * 15 * rad;
  const x = -Math.cos(dec) * Math.sin(t);
  const y = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(t);
  const z = Math.sin(lat) * Math.cos(dec) * Math.cos(t) - Math.cos(lat) * Math.sin(dec);
  return [Math.asin(y) / rad, Math.atan2(x, -z) / rad];
};
