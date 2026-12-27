import { audit } from './nanite-lib/startup-audit.ts';
import {active as dated} from './years/index.ts';
import {centre} from './survey.ts';
import { riding } from './fields/tracks.ts';
import { rolls } from './fields/bales.ts';
import { fieldAt, fieldsReady } from './fields/atlas.ts';
import { harvest } from './fields/paint.ts';
import { sampling } from './valley-flight.ts';
import { advanceLand } from './land-window.ts';
import { streamAt, fine, weight } from './terrain-stream.ts';
// The ground: one patch of cells drawn many times over a quadtree round the viewer (CDLOD), from 25 cm cells at your feet
// to kilometres at the horizon, about as many pixels a cell everywhere. Each vertex reads its height in the shader and
// slides onto the coarser neighbour's grid before the hand-over, so nothing cracks or pops. The 1024-cell square of the
// original engine had 18 m cells: no hill's edge survives that.
import { sunPath } from './sky/hours.ts';
import * as THREE from 'three/webgpu';
import { Fn, If, attribute, cameraViewMatrix, clamp, float, floor, mix, positionLocal, positionWorld, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { Float, Vec2, Vec3 } from './types.ts';
import { curve, dropAtCPU, viewerPos } from './planet.ts';
import { uploadYears, countryShare, countryMask, pastStrip, groundReady, groundNode, heightNode, normalNode, pictureNode, steepness } from './ground-map.ts';
import { stoneReady } from './ground/stone.ts';
import { CELL, ledge, ledgeShare } from './ground/ledges.ts';
import { heightAt, wideShare } from './valley.ts';
import { season } from './autumn.ts';
import { bloomTint } from './bloom.ts';
import { noiseAt } from './noise-map.ts';
import { touch } from './crew.ts';

export { fbm } from './noise.ts';
export { heightAt } from './valley.ts';

const params = new URLSearchParams(location.search), phone = touch;
const probe = params.has('harness') && params.has('valleyFlight');
const CELLS = Number(params.get('cells') ?? (phone ? 32 : 64)); // a patch's cells a side
const SMALL = CELL * CELLS; // m: the smallest patch
const LEVELS = Math.ceil(Math.log2(80000 / SMALL));
const SPLIT = 3; // a patch splits when nearer than this many of its sides
const MAX = 1600; // patches a frame

/** The plain ground near the camera too (the lite tier, `?plainground=1`): no litter, relief or stones up close. */
export const plainGround = { on: params.get('plainground') === '1' };

/** The meadow's colour at world xz `p`: the summer picture, with what it is too coarse to show. `slope`: rise over run. */
export function meadowColourAt(p: Vec2, slope: Float, level?: number, field = fieldAt(p)): Vec3 {
  // (the picture is darker than the sunlit grass that stands on it; a dark picture gains more)
  const sample = pictureNode(p, level), raw = sample.rgb, pic = raw.mul(2.1).div(raw.dot(vec3(0.3, 0.59, 0.11)).mul(2.4).add(0.72));
  const n0 = noiseAt(p.mul(0.013), level).mul(0.5), n1 = noiseAt(p.mul(0.137), level).mul(0.5), n2 = noiseAt(p.mul(0.6), level).mul(0.5);
  // (a field that is pale on the picture is grass all the same: never paler than what stands on it; Rustam, 2026-12-25)
  const light = pic.dot(vec3(0.3, 0.59, 0.11)), lum = light.min(light.sub(0.28).mul(0.3).add(0.28));
  // green against dry straw, in patches: straw where the picture itself is yellow or a slow noise says so, never brown soil
  const dry = smoothstep(-0.07, 0.28, n0.mul(0.27).add(n1.mul(0.45)).add(n2.mul(0.38)).add(smoothstep(1.0, 1.35, pic.x.div(pic.y.max(0.01))).mul(0.3))).mul(0.75);
  // Blend the field palette once, retaining the photographed pattern of greener hollows.
  const olive = mix(vec3(0.65, 1.02, 0.46), vec3(0.92, 0.97, 0.48), season);
  const straw = mix(vec3(1.34, 1.18, 0.55), vec3(1.44, 1.08, 0.55), season);
  const grass = mix(pic.mul(lum.div(light.max(0.01))), mix(olive, straw, dry).mul(mix(lum, float(0.24), 0.32)), season.mul(0.24).add(0.48));
  // Strong overhead light flattens the pigment contrast in open grass.
  const summer = smoothstep(0.26, 0.61, sunPath.y);
  const lit = grass.mul(mix(vec3(1), vec3(0.59, 0.70, 0.68), summer)).mul(float(1).add(n1.mul(0.13)).add(n2.mul(0.31)));
  // (and the flowers, where they are too far off to be drawn one by one: src/flowers.ts)
  const bloom = bloomTint(p, n2, level), seen = smoothstep(45, 130, p.sub(viewerPos.xz).length()).mul(bloom.a).mul(0.16);
  const flowery = mix(lit, bloom.rgb.mul(0.62), seen.mul(float(1).sub(smoothstep(0.5, 0.9, slope))));
  const meadow = mix(flowery, vec3(0.30, 0.25, 0.18).mul(n2.mul(0.5).add(0.9)), smoothstep(0.85, 1.5, slope.add(n2.mul(0.5))).mul(0.5));
  const fields = raw.mul(float(1).add(n1.mul(0.28)).add(n2.mul(0.18)));
  // Uneven sunlit fringe where the filtered forest thins into a parcel.
  const rim = sample.a.mul(sample.a.oneMinus()).mul(2.6);
  const crowns = fields.mul(float(1.33).add(n1.mul(1.08)).add(n2.mul(1.3)));
  const stand = mix(fields, crowns, sample.a).add(vec3(.095,.112,.034).mul(rim));
  return mix(harvest(field, meadow, slope, n0, n2, level === undefined), stand, countryShare(p));
}
export const meadowColour = (slope: Float = steepness(normalNode(positionWorld.xz))): Vec3 => meadowColourAt(positionWorld.xz, slope);

/** The viewer's height over the ground under them (m). */
const above = uniform(0);

function patch(): THREE.InstancedBufferGeometry {
  const n = CELLS + 1, pos = new Float32Array(n * n * 3), idx = new Uint16Array(CELLS * CELLS * 6);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 3) (pos[k] = i), (pos[k + 2] = j);
  for (let j = 0, k = 0; j < CELLS; j++)
    for (let i = 0; i < CELLS; i++) {
      const a = j * n + i, b = a + n;
      const q = [a, b, b + 1, a, b + 1, a + 1];
      for (const v of q) idx[k++] = v;
    }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * n * 3).fill(1), 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const at = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  at.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('tile', at);
  g.instanceCount = 0;
  return g;
}

/** The vertex: its place on the patch, slid to the coarser grid with the distance, at the ground's height. */
const place = Fn(() => {
  const a = attribute<'vec4'>('tile', 'vec4'), cell = a.z.div(CELLS), i = positionLocal.xz;
  const p0 = a.xy.add(i.mul(cell));
  // (the viewer's height over the ground, not each vertex's: neighbours agree whatever their level, so no cracks)
  const d = vec3(p0.x.sub(viewerPos.x), above, p0.y.sub(viewerPos.z)).length();
  const far = a.z.mul(SPLIT * 2);
  const k = clamp(d.sub(far.mul(0.76)).div(far.mul(0.22)), 0, 1);
  const p = p0.sub(i.sub(floor(i.div(2)).mul(2)).mul(cell).mul(k)).toVar();
  const y = heightNode(p).toVar();
  If(d.lessThan(60), () => {
    const slope = steepness(normalNode(p, 0)).toVar();
    y.addAssign(ledge(p, y, ledgeShare(p, groundNode(p, 0, false).y, slope, vec3(p.x, y, p.y).sub(viewerPos).length()), slope));
  });
  // Beyond the instance window, lift the rough surface to the crowns.
  // Use the snapped position, so neighbouring patch edges still agree.
  const edge = pastStrip(p).toVar();
  If(edge.greaterThan(-350), () => {
    const range = mix(float(2050), float(160), smoothstep(3100, 4000, edge));
    const cover = smoothstep(.16, .78, countryMask(p, 0));
    const lift = smoothstep(range.mul(.55), range, p.sub(viewerPos.xz).length());
    y.addAssign(cover.mul(lift).mul(noiseAt(p.mul(.086), 0).mul(6).add(13)));
  });
  return curve(vec3(p.x, y, p.y));
});

function terrainMaterial(): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  mat.positionNode = place();
  return mat;
}

/** The lowest and highest ground of a square (its corners, edges and middle, and what may stick out between them). */
// Keep coarse boxes across a fine-survey handover. Expiring every box
// together forced a frame to probe tens of thousands of heights at once.
let boxes = new Map<number, [number, number]>(), older = new Map<number, [number, number]>();
const pit=centre('shakhtau');
function range(x: number, z: number, s: number, key: number): [number, number] {
  if(dated && x<=pit.x+1600 && x+s>=pit.x-1600 && z<=pit.z+1600 && z+s>=pit.z-1600)return [-40,400];
  const f = fine.value;
  if (s < 512 && x <= f.x + f.z && x + s >= f.x - f.z && z <= f.y + f.z && z + s >= f.y - f.z) {
    // During a fade the range changes every frame. Never cache a partial
    // height as the final summit, or the last metres may be culled.
    if (weight.value > 0 && weight.value < 1) return [-40, 400];
    if (weight.value === 1) key = -key;
  }
  let r = boxes.get(key) ?? older.get(key);
  if (r) return r;
  let lo = Infinity, hi = -Infinity;
  const m = s > 300 ? 12 : 4;
  for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) {
    const h = heightAt(x + (i * s) / m, z + (j * s) / m);
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  const pad = Math.min(120, (s / m) * 0.35) + (s >= 512 ? 24 : 0);
  const canopy = s < 512 && (wideShare(x, z) < 1 || wideShare(x+s, z+s) < 1);
  r = [lo - pad, hi + pad + (canopy ? 19 : 0)];
  if (boxes.size > 30000) { older = boxes; boxes = new Map(); }
  boxes.set(key, r);
  return r;
}

export async function createTerrain(_size: number): Promise<THREE.Group> {
  if (audit) for (const [name, p] of [['ground',groundReady],['stone',stoneReady],['fields',fieldsReady]] as const) {
    const end = audit.begin('dependency', name);
    Promise.resolve(p).then(() => end(), () => end('failed'));
  }
  await Promise.all([groundReady, stoneReady, fieldsReady]);
  const endTerrain = audit?.begin('geometry', 'terrain');
  const group = new THREE.Group(), geo = patch(), attr = geo.getAttribute('tile') as THREE.InstancedBufferAttribute, list = attr.array as Float32Array;
  const mesh = (name: string): THREE.Mesh => {
    const m = new THREE.Mesh(geo, terrainMaterial());
    m.name = name;
    m.frustumCulled = false;
    m.receiveShadow = true;
    return m;
  };
  const near = mesh('terrain'), high = mesh('terrain-high');
  high.visible = false;
  group.add(near, high);
  riding();
  rolls(group);
  group.userData.materials = [near.material, high.material];
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4(), box = new THREE.Box3();
  let n = 0;
  const found: [number, number, number, number, number][] = [];
  const visit = (x: number, z: number, level: number, c: THREE.Vector3): void => {
    const s = SMALL * 2 ** level, key = (Math.round(x / SMALL) + 65536) * 4194304 + (Math.round(z / SMALL) + 65536) * 16 + level;
    const [lo, hi] = range(x, z, s, key);
    const dx = Math.max(x - c.x, 0, c.x - x - s), dz = Math.max(z - c.z, 0, c.z - z - s);
    const fx = Math.max(c.x - x, x + s - c.x), fz = Math.max(c.z - z, z + s - c.z);
    box.min.set(x, lo - dropAtCPU(fx, fz, 0, 0), z);
    box.max.set(x + s, hi, z + s);
    if (!frustum.intersectsBox(box)) return;
    if (level > 0 && Math.hypot(dx, above.value, dz) < s * SPLIT) {
      const h = s / 2;
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) visit(x + i * h, z + j * h, level - 1, c);
      return;
    }
    if (n < MAX) found.push([Math.hypot(dx, above.value, dz), x, z, s, (lo + hi) / 2]), n++;
  };
  /** Per frame: the patches this camera sees. */
  group.userData.update = (camera: THREE.Camera): void => {
    const start = probe ? performance.now() : 0;
    advanceLand(viewerPos.value.z);
    streamAt(viewerPos.value.z);
    uploadYears?.();
    if (probe) sampling.land += performance.now() - start;
    n = found.length = 0;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    group.getObjectByName('Belaya')?.userData.updateRiver(camera, frustum);
    const s = SMALL * 2 ** LEVELS, v = viewerPos.value;
    above.value = Math.max(0, v.y - heightAt(v.x, v.z));
    for (const [i, j] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) visit(i * s, j * s, LEVELS, viewerPos.value as THREE.Vector3);
    found.sort((a, b) => a[0] - b[0]); // (the near ones first: what they hide is never shaded)
    found.forEach((f, i) => list.set(f.slice(1), i * 4));
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, n * 4);
    attr.needsUpdate = true;
    geo.instanceCount = n;
    group.userData.patches = n;
  };
  endTerrain?.();
  return group;
}

/** The ground's shading inputs from its maps. */
export const terrainDetail = (_group: THREE.Group): { slope: Float; normalView: Vec3 } => {
  const n = normalNode(positionWorld.xz);
  return { slope: steepness(n), normalView: cameraViewMatrix.mul(vec4(n, 0)).xyz.normalize() };
};

/** Per frame: the full ground's shader near it, the plain one from 350 m up (`all`: both, for compiling). */
export function terrainForAltitude(group: THREE.Group, altitude: number, all = false): void {
  const near = group.getObjectByName('terrain')!, high = group.getObjectByName('terrain-high')!;
  const up = plainGround.on || altitude > (high.visible ? 300 : 350);
  near.visible = all || !up;
  high.visible = all || up;
}
export { groundNode, vec2 };
