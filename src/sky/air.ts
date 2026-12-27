import { cycle, day, sunPath } from './hours.ts';
// Reduced Hillaire (2020) tables. Ground observer, spherical atmosphere, kilometres.
// Separate the phase functions so one sky-view table covers every solar azimuth.
import * as THREE from 'three/webgpu';
export const SKY_SIZE = 64;
export const SKY_GAIN = [1.84, 1.52, 1.67] as const;
const N = SKY_SIZE, H = 32;
const ray = [0.0058, 0.0135, 0.0331], haze = 0.009;
const trans = new Float32Array(N * H * 3), multiple = trans.slice();
const sky = new Uint16Array(N * N * 4);
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const altitude = (h: number, mu: number, d: number) => h + d * (mu + d * (1 - mu * mu) / 12742);
for (let j = 0; j < H; j++) for (let i = 0; i < N; i++) {
  const h = j * 2, mu = (i / (N - 1)) ** 2;
  let r = 0, m = 0;
  for (let s = 0; s < 48; s++) {
    const z = altitude(h, mu, (s + 0.5) ** 2 * 0.35), ds = (2 * s + 1) * 0.35;
    r += Math.exp(-z / 8) * ds;
    m += Math.exp(-z / 1.3) * ds;
  }
  for (let c = 0; c < 3; c++) {
    const k = (j * N + i) * 3 + c;
    trans[k] = Math.exp(-ray[c] * r - haze * m);
    // Two-stream closure: diffuse escape at mean cosine 0.5, ground albedo 0.16.
    const scatter = 1 - Math.exp(-16 * ray[c] * Math.exp(-h / 8) - 2.6 * haze * Math.exp(-h / 1.3));
    const returned = 0.5 * scatter + 0.08;
    multiple[k] = trans[k] * returned / (1 - returned);
  }
}
function sample(table: Float32Array, x: number, y: number, c: number): number {
  const i = Math.min(N - 2, Math.floor(x)), j = Math.min(H - 2, Math.floor(y));
  const k = (j * N + i) * 3 + c, t = x - i, b = k + N * 3;
  return THREE.MathUtils.lerp(table[k] * (1-t) + table[k+3] * t, table[b] * (1-t) + table[b+3] * t, y-j);
}
export function direct(mu: number): [number, number, number] {
  const light = (c: number) => sample(trans, Math.sqrt(clamp(mu)) * (N-1), 0, c);
  return [light(0), light(1), light(2)];
}
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const mu = (i / (N-1)) ** 2;
  const rgb = [0, 0, 0], through = [1, 1, 1];
  let aerosol = 0;
  for (let s = 0; s < 32; s++) {
    const z = altitude(0, mu, (s+0.5) ** 2 * 0.75);
    if (z > 62) break;
    const ds = (2*s+1) * 0.75, m = haze * Math.exp(-z/1.3), r = Math.exp(-z/8);
    for (let c = 0; c < 3; c++) {
      const extinction = r * ray[c] + m, loss = 1 - Math.exp(-ds * extinction);
      const sun = sample(trans, j, z/2, c), bounce = sample(multiple, j, z/2, c);
      rgb[c] += through[c] * loss * (sun * (1 - m/extinction) + bounce);
      if (!c) aerosol += through[c] * loss * sun * m/extinction;
      through[c] *= 1-loss;
    }
  }
  sky.set([...rgb, aerosol].map(THREE.DataUtils.toHalfFloat), (j*N+i)*4);
}
// At grazing incidence, a local vertical column misses the still sunlit
// atmosphere over the horizon. Borrow diffuse radiance from the 5° row
// for the sky and its probe, leaving direct-beam extinction untouched.
const twilightRow = Math.round(Math.sqrt(Math.sin(5 * Math.PI / 180)) * (N - 1));
for (let j = 0; j < twilightRow; j++) {
  const weight = 1 - THREE.MathUtils.smoothstep(j*j, 0, twilightRow*twilightRow);
  for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) {
    const dst = (j * N + i) * 4 + c, src = (twilightRow * N + i) * 4 + c;
    const lit = THREE.DataUtils.fromHalfFloat(sky[src]) * [0.32, 0.58, 0.95][c];
    sky[dst] = THREE.DataUtils.toHalfFloat(THREE.MathUtils.lerp(THREE.DataUtils.fromHalfFloat(sky[dst]), lit, weight));
  }
}
export const skyView = new THREE.DataTexture(sky, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
skyView.magFilter = skyView.minFilter = THREE.LinearFilter;
skyView.needsUpdate = true;

// Precompute the fixed quadrature directions, SH weights and horizontal
// interpolation. Dragging the clock changes only phase and solar row.
const samples = Array.from({ length: 256 }, (_, i) => {
  const y = (i + 0.5) / 128 - 1;
  const dir = new THREE.Vector3().setFromSphericalCoords(1, Math.acos(y), i * 2.39996323);
  const basis = new Array<number>(9);
  THREE.SphericalHarmonics3.getBasisAt(dir, basis);
  const rows = new Float64Array(y > 0 ? N * 4 : 0);
  if (y > 0) {
    const x = Math.sqrt(y) * (N - 1);
    for (let k = 0; k < rows.length; k++) {
      const p = 4 * ((k >> 2) * N + Math.floor(x)) + k % 4;
      rows[k] = THREE.MathUtils.lerp(THREE.DataUtils.fromHalfFloat(sky[p]), THREE.DataUtils.fromHalfFloat(sky[p + 4]), x % 1);
    }
  }
  return { dir, basis, rows };
});

const sun = new THREE.Vector3(), radiance = new THREE.Vector3();
const aerosolColour = new THREE.Vector3(1, 0.84, 0.63);
const twilightFill = new THREE.Vector3(0.055, 0.095, 0.20);
/** The share of the sky that is cloud. Their light is the sun's, scattered: without it the shade of a noon full of white clouds was lit by
 * bare blue alone, three and a half times as much blue as red, and grey steel read navy. As bright as the blue they cover. */
const CLOUDS = Number(new URLSearchParams(location.search).get('cloudlight') ?? 0.4);
const cloud = new THREE.Vector3(), LUMA = [0.2126, 0.7152, 0.0722];
export function updateProbe(probe: THREE.LightProbe): void {
  sun.copy(sunPath.value);
  if (sun.y < 0) sun.setY(0).normalize();
  const { sh } = probe;
  sh.zero();
  const row = Math.sqrt(sun.y) * (N - 1), light = direct(sun.y);
  const lo = 4 * Math.floor(row), hi = 4 * Math.ceil(row), t = row % 1;
  cloud.set(light[0], light[1], light[2]).multiplyScalar(1 / Math.max(1e-4, LUMA[0] * light[0] + LUMA[1] * light[1] + LUMA[2] * light[2])).addScalar(1).multiplyScalar(0.5);
  const bounce = 0.13 + 0.12 * Math.sqrt(sun.y);
  for (const { dir, basis, rows } of samples) {
    if (!rows.length) {
      radiance.set(0.74 * light[0], 0.63 * light[1], 0.42 * light[2]).multiplyScalar(bounce);
    } else {
      const k = Math.max(0, dir.dot(sun));
      radiance.set(
        THREE.MathUtils.lerp(rows[lo], rows[hi], t) * SKY_GAIN[0],
        THREE.MathUtils.lerp(rows[lo+1], rows[hi+1], t) * SKY_GAIN[1],
        THREE.MathUtils.lerp(rows[lo+2], rows[hi+2], t) * SKY_GAIN[2],
      ).multiplyScalar(0.9 + 0.45*k*k);
      const aerosol = THREE.MathUtils.lerp(rows[lo+3], rows[hi+3], t);
      radiance.addScaledVector(aerosolColour, aerosol*(0.5 + 5*k**14)).multiplyScalar(0.53);
      const l = LUMA[0] * radiance.x + LUMA[1] * radiance.y + LUMA[2] * radiance.z;
      radiance.multiplyScalar(1 - CLOUDS).addScaledVector(cloud, CLOUDS * l);
    }
    for (let j = 0; j < 9; j++) sh.coefficients[j].addScaledVector(radiance, basis[j] * Math.PI / 64);
  }
  for (const c of sh.coefficients) c.multiplyScalar(day.value * (1 - 0.28 * cycle.clarity));
  sh.coefficients[0].addScaledVector(twilightFill, (1 - day.value) * (0.42 + 2.6 * Math.sqrt(day.value)));
}
