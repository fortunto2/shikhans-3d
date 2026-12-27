import { canopyNode } from './ground-map.ts';
import { sunPath } from './sky/hours.ts';
// Grass: blades drawn around the viewer in three rings, each over a grid of world-space cells that follows the
// camera (snapped to whole cells, so a blade stays where it is while you fly). Each ring has coarser cells and wider
// blades than the one inside it and they cross-fade by distance, so the covered fraction of the ground stays even;
// the outer ring thins out into the ground's own colour. A compute pass per ring (src/grass-keep.ts) decides each
// cell's blade: position and size from a hash of the cell, height from the terrain's own vertex heights (same
// triangles as the terrain mesh, so blades stand exactly on it), density from the canopy cover, the slope and patch
// noise; it lists the kept blades, and the ring is one indirect draw of them (the vertex shader shapes the blade and
// adds the wind). Blades gather in tufts (a jittered grid of clump centres in world space, so every ring agrees): a
// tuft's blades share a height and a dryness and fan out from its centre, and where grass is sparse it's whole tufts
// that are left, not lone blades evenly spread (on the forest floor those read as scattered green spikes). Blades
// bend along an arc, turn a little towards the viewer when seen edge-on and glow where the sun is behind them.
// Each ring's grid is split into TILES x TILES tiles, and only the cells of the tiles in view and in the ring are
// tested (on the CPU, per frame).
import { crownLight } from './light/crowns.ts';
import { airborne } from './wind/airborne.ts';
import { bladeMotion, unpack } from './wind/pack.ts';
import * as THREE from 'three/webgpu';
import {
  Fn, If, instanceIndex, attribute, uniform, float, vec2, vec3, vec4, sin, cos, mix, clamp, smoothstep, varying,
  normalLocal, cameraProjectionMatrix, cameraViewMatrix, mrt, normalViewGeometry, abs, sign, storage, select,
} from 'three/tsl';
import { curve, viewerPos, detailShift } from './planet.ts';
import { roadDistanceNode } from './road.ts';
import { heightAt, HILL } from './valley.ts';
import { weight } from './terrain-stream.ts';
import {
  BLADE, ARGS, patchAt, ringCapacity, buildKeepPass, makeGrassCounters, countersPasses, ringInputs, bladeOf, bladeSeed, risen, grassShare, grassThin, type KeepContext, type KeepRing, type RingInputs,
} from './grass-keep.ts';
import { computeBatch, uintAsFloat, unpackHalf, unpackUnorm4 } from './three-gaps.ts';
import { buildFlowerPass, flowerGeometry, flowerMaterial, detailedHead, FLOWER_RINGS, type FlowerRing } from './flowers.ts';
import type { Bool, Float, Vec2, Vec3 } from './types.ts';
import type { ForestUniforms } from './forest/look.ts';
import { touch } from './crew.ts';

const params = new URLSearchParams(location.search);
const TILES = Number(params.get('grasstiles') ?? 8); // tiles a side per ring

/** The rings: cell size (m), outer radius (m) and segments per blade (2 x segs + 1 vertices, 2 x segs - 1 triangles:
 * the far rings' blades are a few pixels tall and need no curve, and most blades are there); each fades in over the
 * last 20% of the ring inside it. */
const TOUCH = touch;
const SCALE = Number(params.get('grass') ?? (TOUCH ? 0.5 : 1)); // ring radii, x (0 = no grass)
const RINGS = [
  { cell: 0.09, radius: 13, segs: 4 },
  { cell: 0.18, radius: 32, segs: 3 },
  { cell: 0.36, radius: 68, segs: 2 },
  { cell: 0.72, radius: 142, segs: 1 },
  { cell: 1.44, radius: 295, segs: 1 },
]; // (each ring's cells twice the last's: they share blades, src/grass-keep.ts)
/** The turf at your feet: short forest bristles and a deeper meadow understorey in the ground's own colour, so that it is not a flat picture between the blades (Rustam, 2026-12-25; `?turf=` cell, m, 0 none). */
const TURF = { cell: Number(params.get('turf') ?? (TOUCH ? 0.045 : 0.034)), radius: TOUCH ? 10 : 7, segs: 2 };
/** Past it a sparser one of wider bristles: with the turf ending at seven metres, a mown circle walked along with the viewer (Rustam, 26 Dec 2026; `?turffar=` its reach, m, 0 none). */
const TURF_FAR = { cell: 0.085, radius: Number(params.get('turffar') ?? (TOUCH ? 0 : 26)), segs: 1 };
/** Blades per square metre, x (`?grassdense=`; the cells shrink by its root): 6 on desktops, 9 on touch screens, whose rings reach half as far (at 5 the blades from 10 m on were broad wedges with bare ground between; Rustam, 2026-12-26);
 * the WebGL mode tests every cell in the vertex shader, so fewer there (WEBGL_DENSE). */
const denseOf = (webgl: boolean): number => Number(params.get('grassdense') ?? (webgl ? (TOUCH ? 5 : WEBGL_DENSE) : TOUCH ? 9 : 6));
const WEBGL_DENSE = 4;

export interface GrassContext {



  cover: { texture: THREE.Texture; extent: number }; // canopy cover (forestDensity)
  u: Pick<ForestUniforms, 'time' | 'prevTime' | 'wind'>;
  receivedShadow: unknown; // the ground's receivedShadowNode (map shadow fading into the far-field shade)
  sunDir: THREE.Vector3; // towards the sun
  renderer: THREE.WebGPURenderer; // (the keep passes)
  /** No compute (the WebGL mode, src/webgl/): every cell of the tiles in view is drawn, its keep test in the vertex
   * shader and the dropped blades collapsed onto their root (the vertex invocations cost, kept or not: hence fewer
   * blades there). */
  webgl?: boolean;
  /** Not planted yet: nothing is kept or drawn until `plant` (its ten compute passes and nine materials held a phone's first frame for up to 20 s). */
  late?: boolean;
  /** Blades per m² unless `?grassdense=` says: a weak GPU's last visit settled at a low-end tier (src/auto-quality.ts's
   * `rememberedTier` in auto-remember.ts), so it's built thin. Thinning a dense grass (`thin`) still tests every cell in the keep pass: on
   * the AMD PC density 1.5 was 11.6 ms where density 6 thinned to the same blades was 13.1. */
  dense?: number;
  /** The blades' wind motion for the TAA resolve (default: on WebGPU; the WebGL mode's when it has TAA). */
  motion?: boolean;
}

/** Where the outermost ring's blades turn to the ground's colour (and the ground's darkening under them fades):
 * from the ring inside's radius to 80% of its own (m). */
const farSpan = (k: number): [number, number] => [RINGS[k - 1].radius * SCALE, RINGS[k].radius * SCALE * 0.8];
const shown = uniform(SCALE > 0 ? 1 : 0); // the grass is drawn (the menu's switch)

/**
 * The floor's meadow colour, x: darker where blades stand over it (the ground seen between them is in their shade;
 * lit as open ground it showed pale olive between the blades), back to 1 before the outer ring's edge (where the
 * blades thin out into the plain ground). `cover` the canopy cover, `dist` the distance to the camera.
 */
export function underGrass(p: Vec2, cover: Float, dist: Float): Float {
  if (!(SCALE > 0)) return float(1); // (no grass; smoothstep(0, 0, x) doesn't compile)
  const [from, to] = farSpan(RINGS.length - 1);
  const blades = smoothstep(0.1, 0.9, roadDistanceNode(p)).mul(smoothstep(.14, .5, cover).oneMinus()).mul(smoothstep(0.05, 0.45, patchAt(p)).mul(0.5).add(0.5));
  return float(1).sub(blades.mul(float(1).sub(smoothstep(from, to, dist))).mul(shown).mul(TOUCH ? 0.06 : 0.5));
}

/** One blade: (t along it 0..1, side -1..1). Triangle strip as indexed triangles. */
function bladeGeometry(SEGS: number, instanced: boolean): THREE.BufferGeometry {
  const geo = instanced ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
  const bv: number[] = [], idx: number[] = [];
  for (let s = 0; s < SEGS; s++) bv.push(s / SEGS, -1, s / SEGS, 1);
  bv.push(1, 0);
  for (let s = 0; s < SEGS; s++) {
    const a = s * 2;
    idx.push(a, a + 1, a + 2);
    if (s < SEGS - 1) idx.push(a + 1, a + 3, a + 2);
  }
  geo.setAttribute('bv', new THREE.Float32BufferAttribute(bv, 2));
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(bv.length * 1.5), 3)); // (unused)
  geo.setIndex(idx);
  return geo;
}

/** A blade's shape, as the keep test made it (src/grass-keep.ts bladeOf). */
interface BladeFields {
  current?: Vec3; previous?: Vec3; base: Vec3; height: Float; width: Float; lean2: Vec2; tilt: Float; bendK: Float; flutter: Float; through: Float; tip: Vec3; rootDark: Float;
}

function bladeMaterial(ctx: GrassContext, keepCtx: KeepContext, spec: KeepRing, inp: RingInputs,
  cap: number, keep: ReturnType<typeof buildKeepPass> | null, motion: boolean) {
  const { sunDir } = keepCtx, { k } = spec, { u } = ctx;

  const vColour = varying(vec3(0), 'vGrassColour'); // the blade's tip colour
  const vBlade = varying(vec3(0), 'vGrassBlade'); // (along 0..1, across -1..1)
  const vLight = varying(vec3(0), 'vGrassLight'); // (sun through the blade, the root's darkening, the sky's share under the trees)
  const vClip = varying(vec4(0, 0, 0, 1), 'vGrassClip'), vPrevClip = varying(vec4(0, 0, 0, 1), 'vGrassPrevClip');

  // the blade the keep pass listed (src/grass-keep.ts), or (WebGL) the keep test right here, a dropped blade
  // collapsed onto its root
  const list = keep ? storage(keep.listAttr, 'uvec4', cap * BLADE).toReadOnly() : null;
  const fields = (): BladeFields => {
    if (!list) {
      const b = bladeOf(keepCtx, spec, inp, bladeSeed(spec, inp, instanceIndex));
      const on = (v: Float): Float => select(b.drawn, v, float(0));
      return { ...b, height: on(b.height), width: on(b.width), lean2: b.lean };
    }
    const b0 = list.element(instanceIndex.mul(BLADE)), b1 = list.element(instanceIndex.mul(BLADE).add(1));
    const hw = unpackHalf(b0.w), arc = unpackUnorm4(b1.x), look = unpackUnorm4(b1.w);
    return {
      base: vec3(uintAsFloat(b0.x), uintAsFloat(b0.y), uintAsFloat(b0.z)), height: hw.x, width: hw.y, lean2: arc.xy.mul(2).sub(1).normalize(),
      tilt: arc.z, bendK: arc.w.mul(1.4), current: unpack(b1.y), previous: unpack(b1.z),
      flutter: float(b1.y.shiftRight(24)).div(51), through: float(b1.z.shiftRight(24)).div(255), tip: look.xyz, rootDark: look.w,
    };
  };
  const position = Fn(() => {
    const bv = attribute<'vec2'>('bv', 'vec2');
    const t = bv.x, side = bv.y;
    const f = fields();
    const base = f.base.toVar(), lean2 = f.lean2;
    const xz = base.xz;
    const height = f.height.mul(risen);
    // a blade (0), an ear on a thin stem (1), feather grass: a thin stem and a long soft plume (2)
    const sp = f.flutter.div(2).floor().toVar(), head = smoothstep(0.55, 0.65, t);
    // A narrow stalk carries a much wider spray of spikelets.
    const headWidth = select(sp.greaterThan(0), f.width.max(height.mul(0.025)), f.width);
    const width = headWidth.mul(select(sp.equal(1), mix(float(0.14), float(1.15).mul(float(1).sub(t.pow(6))), head), select(sp.equal(2), mix(float(0.12), float(1.3).mul(float(1).sub(t.pow(4))), smoothstep(0.3, 0.6, t)), float(1).sub(t.pow(2.5))))); // parallel, then the tip
    const lean = vec3(lean2.x, 0, lean2.y);
    // seen edge-on, a blade turns up to ~25 degrees towards the viewer (per blade; edge-on it's a thin line)
    const toCam = viewerPos.xz.sub(xz).normalize();
    const across0 = vec2(lean2.y, lean2.x.negate());
    const facing = vec2(toCam.y.negate(), toCam.x);
    const turned = mix(across0, facing.mul(sign(facing.dot(across0))), float(1).sub(abs(toCam.dot(lean2))).mul(0.45)).normalize();
    const across = vec3(turned.x, 0, turned.y);
    // an arc: tilted at the root, bending further along it
    const tilt = f.tilt, bendK = f.bendK;
    const mid = tilt.add(bendK.mul(t).mul(0.5)), ang = tilt.add(bendK.mul(t));
    const local = across.mul(side.mul(width).mul(0.5)).add(lean.mul(t.mul(height).mul(sin(mid)))).add(vec3(0, t.mul(height).mul(cos(mid)), 0));
    const reach = t.mul(t).mul(height);
    const bend = f.current ?? bladeMotion(xz, height, f.flutter, u, u.time);
    const offset = bend.mul(reach);
    // Reuse a sparse fraction of the close seed-bearing stems. Their
    // world seed survives compaction and keeps both velocity samples paired.
    const loose = sp.greaterThan(.5).and(f.flutter.fract().lessThan(.016)).and(u.wind.greaterThan(0));
    const point = (time: Float, delta: Vec3) => {
      const p = local.add(delta).toVar();
      if (k === 0) If(loose, () => { p.assign(airborne(base, height, lean2.x, t, side, time, u.wind)); });
      return curve(base.add(p));
    };
    const world = point(u.time, offset);
    // As the blade rolls down it exposes a paler, waxy reverse.
    const silver = smoothstep(.007, .073, bend.y.negate()).mul(smoothstep(.02, .54, t));

    // the blade's upper face along the arc (more to the sky the further it's bent over), lit like a surface: bent
    // most of the way up, rounded across the width (smooth shading over each blade instead of flat facets)
    // Derivative of the t² offset rotates each face relative to its own
    // original lean. Blades pointing into the gust rise before folding.
    const roll = lean.xz.dot(bend.xz).mul(t).mul(1.65);
    const face = vec3(0, 1, 0).mul(sin(ang).add(roll)).sub(lean.mul(cos(ang))).normalize();
    normalLocal.assign(mix(face, vec3(0, 1, 0), 0.6).add(across.mul(side.mul(0.5))).normalize());
    vBlade.assign(vec3(t, side, sp));
    // sun through the blade: the face we see turned away from the sun (less under the canopy: f.through)
    const seen = face.mul(sign(face.dot(viewerPos.sub(base.add(local)))));
    vLight.assign(vec3(clamp(seen.dot(sunDir).negate(), 0, 1).mul(f.through), f.rootDark, float(1).sub(canopyNode(ctx.cover, xz, 0).r.min(1).mul(0.3))));
    vColour.assign(select(sp.greaterThan(0.5), mix(vec3(0.36, 0.44, 0.15), f.tip, select(sp.equal(2), smoothstep(0.25, 0.55, t), head)), f.tip).mul(vec3(.86, .94, 1.36).mul(silver).add(1)));
    if (k === 0) If(loose, () => { vColour.assign(vec3(.95,.85,.59)); vBlade.assign(vec3(.8,side,0)); });
    if (motion) { // (the TAA's motion vectors)
      const prevWorld = point(u.prevTime, (f.previous ?? bladeMotion(xz, height, f.flutter, u, u.prevTime)).mul(reach));
      const viewProj = cameraProjectionMatrix.mul(cameraViewMatrix);
      vClip.assign(viewProj.mul(vec4(world, 1)));
      vPrevClip.assign(viewProj.mul(vec4(prevWorld, 1)));
    }
    return world;
  })();

  const mat = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  mat.positionNode = position;
  // per pixel: darker at the root, to the tip colour, a pale midrib, darker edges, drying at the very tip, yellow-
  // green where the sun shines through (the old root colour, dark green up to 3/4 of the blade, made every blade
  // darker than the ground it stood on)
  const along = vBlade.x, acrossB = vBlade.y.abs();
  const body = vColour.mul(mix(vLight.y, 1, smoothstep(0.12, 0.82, along))).mul(mix(0.72, 1.24, smoothstep(0.28, 0.92, along)))
    .mul(vec3(1.05, 1.15, 0.6).mul(vLight.x.mul(smoothstep(0.1, 0.6, along)).mul(0.55)).add(1));
  const rib = float(1).sub(smoothstep(0.04, 0.16, acrossB)).mul(0.18).mul(smoothstep(0.1, 0.4, along));
  const edge = float(1).sub(acrossB.mul(acrossB).mul(0.3));
  const dryTip = smoothstep(0.91, 1, along).mul(0.22);
  mat.colorNode = mix(body.mul(edge).add(rib.mul(0.12)), vec3(0.45, 0.4, 0.2), dryTip).mul(crownLight(vLight.z))
    .mul(smoothstep(0.26, 0.61, sunPath.y).mul(0.85).add(1)); // (standing blades catch little of a high sun; light bounced between them makes up for it)
  if (k === 0) {
    const flank = vBlade.y, ear = vBlade.z.sub(1).abs().lessThan(0.4);
    const grain = along.mul(26).sub(acrossB.mul(0.9)).add(flank.mul(0.22)).fract();
    const silk = sin(flank.mul(18).add(along.mul(6)));
    const fold = flank.mul(0.21).add(1).add(silk.mul(0.075));
    const awn = along.mul(43).sub(acrossB.mul(6)).fract();
    const gaps = select(ear, grain.sub(0.5).abs().mul(2), awn);
    const spray = vBlade.z.greaterThan(0.5).and(along.greaterThan(select(ear, float(0.58), float(0.39))));
    mat.alphaTest = 0.5;
    mat.opacityNode = select(spray.and(acrossB.greaterThan(gaps.mul(0.85).add(0.19))), float(0), float(1));
    mat.colorNode = mat.colorNode.mul(select(spray, gaps.mul(0.48).add(0.76), fold));
  }
  mat.aoNode = vLight.z;
  mat.normalNode = normalViewGeometry; // (keep the up-bent normal on both faces: the default flips it on the back)
  mat.receivedShadowNode = ctx.receivedShadow as typeof mat.receivedShadowNode;
  if (motion) {
    const mv = vClip.xy.div(vClip.w).sub(vPrevClip.xy.div(vPrevClip.w)).mul(vec2(0.5, -0.5));
    mat.mrtNode = mrt({ wind: vec4(mv, 0, 1) });
  }
  return mat;
}

export function createGrass(ctx: GrassContext) {
  const scale = SCALE;
  const group = new THREE.Group();
  group.name = 'grass';
  if (!(scale > 0)) return { group, passes: [], sampleable: (_ring: number) => false, plant() {}, update() {}, thin() {}, async stats() { return []; } };
  const webgl = Boolean(ctx.webgl);
  const dense = params.has('grassdense') || !ctx.dense ? denseOf(webgl) : Math.min(ctx.dense, denseOf(webgl));
  const motion = ctx.motion ?? !webgl;

  const FLOWERS = webgl ? [] : FLOWER_RINGS.map((r) => {
    // Keep the detailed ring above the leaf-geometry threshold on touch.
    const florets = TOUCH && r.level === 0 ? (detailedHead(r.florets) ? 12 : 5) : r.florets;
    // Only the detailed ring carries woodland herbs. On phones trade
    // four metres of far blooms for 7 m of herbs, including enough
    // space for bugs-flowers.ts to read back the whole near list.
    const radius = TOUCH ? (detailedHead(r.florets) ? 14 : r.level ? 74 : r.radius) : r.radius;
    return { ...r, radius, geo: flowerGeometry(florets), florets };
  });
  const TURFS = webgl || TURF.cell <= 0 ? [] : [TURF, ...(TURF_FAR.radius > 0 ? [TURF_FAR] : [])];
  const counters = makeGrassCounters([...[...RINGS, ...TURFS].map((r) => (r.segs * 2 - 1) * 3), ...FLOWERS.map((r) => r.geo.index!.count)]);
  const sunDir = uniform(ctx.sunDir);
  const keepCtx = { cover: ctx.cover, scale, counters, sunDir };
  const u = ctx.u;

  const rings: (KeepRing & { N: number; inp: RingInputs; pass: THREE.ComputeNode | null; mesh: THREE.Mesh; listed: number })[] = [];
  const caps: number[] = [];
  const cellOf = (k: number): number => RINGS[k].cell / Math.sqrt(dense);
  [...RINGS, ...TURFS].forEach((ring, k) => {
    const turf = k >= RINGS.length;
    const cell = turf ? ring.cell : cellOf(k), radius = ring.radius * scale;
    const inner = k === 0 || turf ? 0 : RINGS[k - 1].radius * scale;
    const S = Math.ceil((Math.ceil((radius * 2) / cell) + 1) / TILES); // cells a side per tile
    const N = S * TILES;
    const spec: KeepRing = { k, ...(turf ? { turf, level: 0 } : {}), cell, radius, inner, nextCell: RINGS[k + 1] ? cellOf(k + 1) : null, S, tiles: TILES, toGround: k === RINGS.length - 1 ? farSpan(k) : null };
    const cap = ringCapacity(spec);
    caps.push(cap);
    const keep = webgl ? null : buildKeepPass(keepCtx, spec, cap, u);
    const inp = keep ?? ringInputs(spec);

    const mat = bladeMaterial(ctx, keepCtx, spec, inp, cap, keep, motion);
    const geo = bladeGeometry(ring.segs, webgl);
    if (!webgl) geo.setIndirect(counters.attr, k * ARGS * 4); // (byte offset: the keep pass counts the blades)
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; // (the keep pass culls)
    mesh.receiveShadow = true;
    mesh.name = `grass-${k}`;
    group.add(mesh);
    rings.push({ ...spec, N, inp, pass: keep?.pass ?? null, mesh, listed: 0 });
  });
  // the flowers' rings, kept and drawn the same way (src/flowers.ts)
  FLOWERS.forEach((ring, j) => {
    const k = RINGS.length + TURFS.length + j, cell = ring.cell, radius = ring.radius * scale, inner = j === 0 ? 0 : FLOWERS[j - 1].radius * scale;
    const S = Math.ceil((Math.ceil((radius * 2) / cell) + 1) / TILES);
    const spec: FlowerRing = { k, level: ring.level, cell, radius, inner, nextCell: null, S, tiles: TILES, toGround: null, florets: ring.florets, thins: ring.thins };
    const cap = Math.ceil((Math.PI * radius * radius) / (cell * cell)) + 1024;
    caps.push(cap);
    const keep = buildFlowerPass(keepCtx, spec, cap);
    ring.geo.setIndirect(counters.attr, k * ARGS * 4);
    const mesh = new THREE.Mesh(ring.geo, flowerMaterial(spec, keep.listAttr, cap, u, ctx.receivedShadow, ctx.sunDir));
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.name = `flowers-${j}`;
    group.add(mesh);
    rings.push({ ...spec, N: S * TILES, inp: keep, pass: keep.pass, mesh, listed: 0 });
  });
  const { reset, clampCount } = countersPasses(counters, caps);

  // Preserve the exact sampling positions. Only the height bounds survive
  // turns, never the frustum decisions or the list of visible tiles.
  const heights = rings.map(() => ({
    x: NaN, z: NaN, grid: HILL.h, blend: NaN, bounds: new Float64Array(2 * TILES * TILES),
  }));
  /** Lowest and highest ground over the square [x0, x0 + w] x [z0, z0 + w]. */
  const heightRange = (x0: number, z0: number, w: number): [number, number] => {
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const h = heightAt(x0 + (i * w) / 2, z0 + (j * w) / 2);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    return [lo - w * 0.12, hi + w * 0.12];
  };
  const frustum = new THREE.Frustum(), box = new THREE.Box3(), viewProj = new THREE.Matrix4();

  let planted = !ctx.late, last = 0;
  risen.value = planted ? 1 : 0;
  return {
    group,
    /** The compute passes, to compile ahead of `plant`. */
    passes: [reset, ...rings.flatMap((r) => r.pass ?? []), clampCount],
    /** The shaders are in: the grass comes up out of the ground (`atOnce`: it stands there already). */
    plant(atOnce = false): void {
      planted = true;
      last = performance.now();
      if (atOnce) risen.value = 1;
    },
    /** Thins the blades down to `density` (as `?grassdense=`; a screen's own density or less stays as it is). */
    thin(density: number): void {
      grassThin.target = Math.min(1, density / dense);
    },
    /** Moves each ring's grid to the viewer (whole cells) and picks the tiles to draw. */
    update(camera: THREE.Camera): void {
      if (planted && risen.value < 1) {
        const now = performance.now();
        risen.value = Math.min(1, risen.value + Math.min(100, now - last) / 1800);
        last = now;
      }
      shown.value = group.visible ? risen.value : 0;
      if (!group.visible || !planted) return;
      const toThin = grassThin.target - grassShare.value; // (over ~1.5 s at 60 fps: blades grow and sink by their chance, no pop)
      if (toThin) grassShare.value += Math.sign(toThin) * Math.min(Math.abs(toThin), 1 / 90);
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const c = camera.position.clone().add(detailShift); // (detailPos: the grid and the keep test's distances)
      for (const r of rings) {
        const ox = Math.floor(c.x / r.cell) - (r.N >> 1), oz = Math.floor(c.z / r.cell) - (r.N >> 1);
        const cache = heights[r.k], blend = weight.value;
        const refresh = cache.x !== ox || cache.z !== oz || cache.grid !== HILL.h ||
          cache.blend !== blend || (blend > 0 && blend < 1);
        cache.x = ox;
        cache.z = oz;
        cache.grid = HILL.h;
        cache.blend = blend;
        r.inp.origin.value.set(ox, oz);
        r.inp.view.value.copy(camera.matrixWorldInverse);
        const w = r.S * r.cell;
        let listed = 0;
        for (let ty = 0; ty < TILES; ty++)
          for (let tx = 0; tx < TILES; tx++) {
            const x0 = (ox + tx * r.S) * r.cell, z0 = (oz + ty * r.S) * r.cell;
            // every blade is dropped past the radius and inside 80% of the inner ring's (by 3D distance, see `keep`;
            // by the distance along the ground alone, from high up every tile under the camera was tested, all of it
            // dropped: 20% of a phone's GPU time 8 km up, when every tested blade was drawn)
            const index = 2 * (ty * TILES + tx);
            if (refresh) cache.bounds.set(heightRange(x0, z0, w), index);
            const lo = cache.bounds[index], hi = cache.bounds[index + 1];
            const near = Math.hypot(Math.max(x0 - c.x, 0, c.x - x0 - w), Math.max(z0 - c.z, 0, c.z - z0 - w), Math.max(0, c.y - hi - 1, lo - c.y));
            if (near >= r.radius) continue;
            const far = Math.hypot(Math.max(c.x - x0, x0 + w - c.x), Math.max(c.z - z0, z0 + w - c.z), Math.max(c.y - lo, hi + 1 - c.y));
            if (far <= r.inner * 0.8) continue;
            box.min.set(x0 - 1.4, lo - 0.3, z0 - 1.4); // Include bent reeds at the edge of a tile.
            box.max.set(x0 + w + 1.4, hi + 1.4, z0 + w + 1.4);
            if (frustum.intersectsBox(box)) r.inp.tileValues[listed++].set(tx * r.S, ty * r.S, 0, 0);
          }
        r.listed = listed;
        r.inp.count.value = listed * r.S * r.S;
        r.mesh.visible = listed > 0;
        if (webgl) (r.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = listed * r.S * r.S; // (every cell)
      }
      if (!webgl) computeBatch(ctx.renderer, [reset, ...rings.filter((r) => r.listed > 0).map((r): [THREE.ComputeNode, number] => [r.pass!, r.listed * r.S * r.S]), clampCount]);
    },
    /** The list can be read back only once a frame has filled it: asked before, the insects switched themselves off till a reload. */
    sampleable: (ring: number) => planted && !webgl && (rings[ring]?.listed ?? 0) > 0,
    /** Each ring's blades kept last frame, and its list's size (reads the GPU's counters back). */
    async stats() {
      if (webgl) return rings.map((r, k) => ({ ring: k, cells: r.listed * r.S * r.S, kept: -1, cap: caps[k] })); // (no counters)
      const a = new Uint32Array(await ctx.renderer.getArrayBufferAsync(counters.attr));
      return rings.map((r, k) => ({ ring: k, cells: r.listed * r.S * r.S, kept: a[k * ARGS + 1], cap: caps[k] }));
    },
  };
}
