import { season } from '../autumn.ts';
import { alluvium } from './flood.ts';
import { release } from '../free-memory.ts';
import { mirror } from '../lake/mirror.ts';
import { waterOf, ripple } from '../lake/water.ts';
import { cutGullies } from './rib-mask.ts';
import { crownLight } from '../light/crowns.ts';
import { deposit } from '../river/deposit.ts';
import { shore } from '../river/map.ts';
// The ground near the viewer: the forest floor's maps (floor-maps.ts: soil, twigs and pebbles, after last-stand) with
// the fallen leaves of the tree above laid over them (floor-leaves.ts: a layer per kind, chosen per spot by the litter
// map, litter-map.ts) and parallax relief (relief.ts). The leaves take their tree's shape and autumn colour, as many as
// it drops (the user: "leaves on the ground matching the trees above them, in shape and colour"); under conifers a
// thick mat of rust-brown sprays. Out in the open the ground keeps its grass colour. Moss is tinted in world space.
import { Crew, hands } from '../crew.ts';
import * as THREE from 'three/webgpu';
import {
  positionWorld, float, vec2, vec3, vec4, mix, smoothstep,
  cameraViewMatrix, max, Fn, If,
  specularColor, specularColorBlended, specularF90,
} from 'three/tsl';
import type { Float, Vec2, Vec3, Vec4 } from '../types.ts';
import { FLOOR_TILE, type PBRData } from './floor-maps.ts';
import { LEAF_KINDS } from './floor-leaves.ts';
import { workerError } from '../worker-error.ts';
import { floorAt, LITTER_GONE } from './litter-shade.ts';
import { finish, surface } from '../road/surface.ts';
import { footprint } from '../nanite-lib/index.ts';
import { screePocket } from '../grass-keep.ts';
import { underGrass } from '../grass.ts';
import { detailPos } from '../planet.ts';
import { sunPath } from '../sky/hours.ts';
import { meadowColour } from '../terrain.ts';
import { paintYear, countryShare, groundNode, reliefNode, normalNode, steepness } from '../ground-map.ts';
import { layStone, shoulderGrass } from './stone.ts';
import { closeVars } from './close-stone.ts';
import { ledgeNormal, ledgeShare } from './ledges.ts';
import { asReceivedShadow } from '../nanite-lib/three-gaps.ts';
import { noiseAt, noiseSlope } from '../noise-map.ts';

const TILE = FLOOR_TILE; // m a tile (1024 px: ~5 mm a texel)
const LEAF_SIZE = 1024; // (the leaf layers' texels: the floor maps' size)

export interface FloorMaps {
  map: THREE.DataTexture;
  normal: THREE.DataTexture;
  slopes?: THREE.DataArrayTexture; // BC5 soil then fallen leaves, with exact height/key in leaves
  height: THREE.DataTexture;
  leaves: THREE.DataArrayTexture; // per kind of leaf (LEAF_KINDS): height, normal, key
  /** Resolves once the workers have filled the textures: each worker's own time (ms: the soil's, then each kind of
   * leaf's) and when the last was done (ms after the start). */
  ready: Promise<{ ms: number[]; doneMs: number }>;
}

/**
 * Starts building the maps in workers (the soil's, and a layer per kind of leaf, in parallel). The textures are there
 * at once, empty until `ready`: the floor's shader, the slowest to compile, compiles against them from the start. `after`: when to begin.
 */
export function loadFloorMaps(after: Promise<unknown>): FloorMaps {
  const t0 = performance.now(), ms: number[] = [];
  const crew = new Crew(() => new Worker(new URL('./floor-worker.ts', import.meta.url), { type: 'module' }), hands(8));
  const job = <T>(leaf: number | null): Promise<T> => after.then(() => crew.run((w) => new Promise<T>((resolve, reject) => {
    w.onmessage = (e: MessageEvent<{ out: T; ms: number }>) => {
      ms[leaf === null ? 0 : leaf + 1] = Math.round(e.data.ms);
      resolve(e.data.out);
    };
    w.onerror = (e) => reject(workerError(`floor-worker (${leaf === null ? 'soil' : LEAF_KINDS[leaf]})`, e));
    w.postMessage({ leaf, size: LEAF_SIZE });
  })));
  const floor = job<PBRData>(null);
  const layers = LEAF_KINDS.map((_, i) => job<Uint8ClampedArray<ArrayBuffer>>(i));
  const tex = (srgb: boolean): THREE.DataTexture => {
    const t = new THREE.DataTexture(new Uint8Array(LEAF_SIZE * LEAF_SIZE * 4), LEAF_SIZE, LEAF_SIZE);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const n = LEAF_SIZE * LEAF_SIZE * 4;
  const leaves = new THREE.DataArrayTexture(new Uint8Array(n * LEAF_KINDS.length), LEAF_SIZE, LEAF_SIZE, LEAF_KINDS.length);
  leaves.wrapS = leaves.wrapT = THREE.RepeatWrapping;
  leaves.magFilter = THREE.LinearFilter;
  leaves.minFilter = THREE.LinearMipmapLinearFilter;
  leaves.generateMipmaps = true;
  leaves.needsUpdate = true;
  const maps = { map: tex(true), normal: tex(false), height: tex(false), leaves };
  const fill = (t: THREE.DataTexture | THREE.DataArrayTexture, px: Uint8ClampedArray, at = 0): void => {
    (t.image.data as Uint8Array).set(px, at);
    release(px);
    t.needsUpdate = true;
  };
  const ready = Promise.all([floor, Promise.all(layers)]).finally(() => crew.dismiss()).then(([d, ls]) => {
    if (d.size !== LEAF_SIZE) throw new Error(`floor maps of ${d.size} px, the textures are ${LEAF_SIZE}`);
    fill(maps.map, d.albedo);
    fill(maps.normal, d.normal);
    fill(maps.height, d.rough);
    ls.forEach((px, i) => fill(leaves, px, i * n));
    return { ms, doneMs: Math.round(performance.now() - t0) };
  });
  return { ...maps, ready };
}

/** The litter map (litter-map.ts): its texture and the world xz of its middle. */
export interface LitterInput {
  texture: THREE.Texture;
  center: Vec2;
}

/**
 * The ground seen from high up (src/terrain.ts, `terrain-high`): what `applyFloor` comes to past 200 m, where the
 * litter, its relief and the moss have faded out and the cobbles are finer than the pixels: the ground's own colour,
 * the paving's average on the road. Its shader computed all of them for every pixel and multiplied them by 0 (8
 * noises, a Voronoi, ~10 texture reads): a phone 9 km up spent 4.3 of 15.5 ms on the terrain and sky.
 */
export function applyFarFloor(mat: THREE.MeshStandardNodeMaterial, coverMap: Vec4, sky: Sky): void {
  // The local canopy wraps north/south and clamps east/west. Past the
  // strip it would paint a repeated wood or a long dark stripe.
  coverMap = coverMap.mul(countryShare(positionWorld.xz).oneMinus());
  const normal = vec3(0, 1, 0).toVar(), wet = float(0).toVar();
  mat.colorNode = Fn(() => {
    const p = positionWorld.xz.toVar(), b = shore(p).toVar(), g = groundNode(p, undefined, false).toVar(), base = normalNode(p).toVar(), slope = steepness(base).toVar(), dist = positionWorld.sub(detailPos).length().toVar();
    const colour = vec3(0).toVar(), lean = vec3(0).toVar(), wood = smoothstep(.35, .95, coverMap.r);
    // Low tiers use this material at eye level. Resolve the same
    // overlapping colonies here without sampling the close litter maps.
    const patch = noiseSlope(p.mul(.48)).toVar();
    const flat = smoothstep(.04, .34, positionWorld.y.sub(detailPos.y).abs().div(dist.max(.1))).oneMinus();
    const near = smoothstep(80, 150, dist).oneMinus().mul(wood).mul(smoothstep(.018, .23, g.x));
    const bed = mix(vec3(.257, .205, .164), vec3(.371, .207, .056), season);
    const herb = smoothstep(.18, .39, patch.x).mul(flat).mul(season.mul(-.81).add(1));
    const sheet = mix(bed, vec3(.147, .197, .065), herb);
    const baseWood = mix(SOIL, sheet, near).mul(patch.x.mul(.32).add(1));
    const meadow = mix(meadowColour(slope), baseWood, wood).toVar(), lane = surface(p, b.x, g.z), { paved, tone } = lane, waves = ripple(p).toVar();
    cutGullies(p, g);
    const bankColour = waterOf(p, g.z, b.x, wet);
    const turf = sward(p).toVar(), green = grassed(g).mul(float(1).sub(paved)).toVar();
    const mottling = mix(vec3(1), swardTone(turf.z), green).toVar();
    layStone(p, base, slope, g, meadow, dist, colour, lean, undefined, mottling);
    // Tier 5 uses this material down to eye level too.
    const tilt = vec2(0).toVar(), pixel = max(p.dFdx().length(), p.dFdy().length()).toVar();
    paintYear(p,slope,dist,colour,paved,g,lean,tone);
    const pool = finish(lane, dist, pixel, tilt, lean);
    colour.assign(bankColour(deposit(p, b, mix(colour, tone, paved))));
    wet.assign(wet.max(pool));
    waves.assign(mix(waves, vec3(0, 1, 0), pool));
    lean.addAssign(vec3(tilt.x, 0, tilt.y).add(vec3(patch.y, 0, patch.z).mul(herb.mul(near))));
    normal.assign(mix(bankNormal(b, base.add(lean).add(vec3(turf.x, 0, turf.y).add(stalks()).mul(green))), waves, wet).normalize());
    return colour;
  })();
  mat.aoNode = float(1).sub(coverMap.r.min(1).mul(0.3));
  mat.normalNode = cameraViewMatrix.mul(vec4(normal, 0)).xyz.normalize();
  mat.roughnessNode = mix(float(1), float(0.12), wet);
  matt(mat, wet);
  mat.emissiveNode = mirror(normal, wet, sky);
}

/** The sky's colour in a direction (lighting.ts). */
export type Sky = (dir: Vec3) => Vec3;
/** Under the trees without the litter's pictures (the far and the phone's plain ground). */
const SOIL = vec3(0.06, 0.07, 0.027); // (goutweed, sedge and young shoots over the litter: bare brown earth read as a burnt rim round every wood; Rustam, 2026-12-25)
// The baked relief normal predates the cut. Only the bank needs the geometric normal.
function bankNormal(b: Vec3, base: Vec3): Vec3 {
  // Reconstruct the normal of the carved profile from the shore contour.
  // The terrain's triangle normal alone shows every diagonal in grazing light.
  const dx = positionWorld.dFdx().toVar(), dy = positionWorld.dFdy().toVar();
  const u = b.x.dFdx().toVar(), v = b.x.dFdy().toVar();
  const result = base.toVar();
  If(b.x.lessThan(3).and(b.y.greaterThan(.01)), () => {
    const n = dy.cross(dx).normalize().toVar();
    const t = b.x.sub(.3).div(1.35).clamp().toVar();
    const slope = t.mul(float(1).sub(t)).mul(9.56);
    const along = dx.xz.mul(v).sub(dy.xz.mul(u)).toVar();
    const side = vec2(along.y, along.x.negate()).mul(n.y.sign()).div(along.length().max(1e-9));
    const p = positionWorld.xz.add(positionWorld.y.mul(.62));
    const chips = noiseAt(p.mul(13), 0), lip = noiseAt(p.mul(3.5), 0);
    const wall = vec3(side.x.mul(slope).add(chips.mul(.33)), lip.mul(.54).add(1), side.y.mul(slope).add(chips.mul(.25))).normalize();
    result.assign(mix(base, mix(n.mul(n.y.sign()), wall, .78), float(1).sub(smoothstep(1.3, 3, b.x)).mul(b.y)));
  });
  return result;
}
// The WebGPU loader can prepare these after the workers finish and before
// the floor material is compiled. WebGL keeps its ordinary upload path.
export const floorPictures = new WeakMap<THREE.Material, FloorMaps>();

/**
 * Gives the terrain material the floor: `meadow` is its own (grass / dirt) colour, `coverMap` the cover map at the
 * world position (forestDensity: red canopy cover, green the fallen leaves' amount, blue their autumn level / 2: used
 * past the litter map), `litter` the litter map.
 */
export function applyFloor(mat: THREE.MeshStandardNodeMaterial, maps: FloorMaps, coverMap: Vec4, litter: LitterInput, sky: Sky): void {
  floorPictures.set(mat, maps);
  coverMap = coverMap.mul(countryShare(positionWorld.xz).oneMinus());
  // Only the meadow colour and the far shading reach past 200 m (`under` is 0 there) and off the road (`paved` 0): the
  // litter, its relief, the moss and the cobbles (8 noises, a Voronoi, ~10 texture reads) are computed in branches.
  // WGSL takes derivatives in uniform control flow only, so they're taken first (`toVar`: evaluated here, not where
  // first used) and the branches sample by gradient or level. The normal's lean is a variable assigned beside the
  // colour (`tilt`, declared before the branches: a node first built inside one is out of scope for the normal).
  const tilt = vec2(0).toVar(); // (x, z: added to the terrain's normal)
  const wet = float(0).toVar(), normal = vec3(0, 1, 0).toVar(), close = closeVars();
  mat.colorNode = Fn(() => {
    tilt.assign(vec2(0));
    close.moss.assign(0); close.garden.assign(vec4(0)); close.on.assign(0);
    close.lean.assign(vec3(0));
    close.colour.assign(vec3(1));
    close.height.assign(0.5);
    close.sun.assign(1);
    close.open.assign(1);
    const p = positionWorld.xz.toVar();
    const dist = positionWorld.sub(detailPos).length().toVar(); // (the fades: src/planet.ts)
    const cover = coverMap.toVar(); // (a filtered read: here, not in a branch; the far shading reads it too)
    const uv0 = p.div(TILE).toVar();
    const duv = { x: uv0.dFdx().toVar(), y: uv0.dFdy().toVar() }; // (the relief's)
    const dx = duv.x.mul(footprint()).toVar(), dy = duv.y.mul(footprint()).toVar(); // (for the output's pixels)
    const base = normalNode(p).toVar(), b = shore(p).toVar(), g = groundNode(p, undefined, false).toVar(), slope = steepness(base).toVar();
    const colour = vec3(0).toVar(), lean = vec3(0).toVar(), lane = surface(p, b.x, g.z), { paved, tone } = lane, waves = ripple(p).toVar(), dust = noiseAt(p.mul(2.3)).toVar();
    const bed = g.y.toVar(), bare = cutGullies(p, g);
    const bankColour = waterOf(p, g.z, b.x, wet);
    const corner = float(0).toVar(), face = ledgeNormal(p, reliefNode(p), base, ledgeShare(p, bed, slope, dist), slope, corner, bare).toVar();
    const turf = sward(p).toVar(), green = grassed(g).mul(float(1).sub(paved)).mul(smoothstep(.2, .5, cover.r).oneMinus()).toVar();
    const mottling = mix(vec3(1), swardTone(turf.z), green).toVar();
    layStone(p, face, slope, g, meadowColour(slope).mul(underGrass(p, cover.r, dist)).toVar(), dist, colour, lean, close, mottling); // (in the blades' shade: src/grass.ts)
    lean.addAssign(vec3(turf.x, 0, turf.y).add(stalks()).mul(green));
    If(dist.lessThan(LITTER_GONE), () => {
      const fl = floorAt(maps, litter, p, dist, cover, g.x, uv0, duv, dx, dy);
      If(fl.under.greaterThan(0), () => {
        const { floor, nm } = fl.litter();
        colour.assign(mix(colour, floor, fl.under));
        alluvium(p, fl.stage, slope, dist, colour, wet);
        // the maps' normals on the terrain's (v runs along +z: dh/dz = g)
        tilt.assign(vec2(nm.x, nm.y.negate()).mul(fl.under.mul(0.8)));
      });
    });
    If(dist.lessThan(12).and(g.w.max(g.y).greaterThan(0.08)).and(g.y.lessThan(0.64)), () => {
      const earth = screePocket(p).mul(shoulderGrass(p, g).oneMinus()).mul(smoothstep(0.08, 0.34, g.w.max(g.y))).mul(float(1).sub(smoothstep(0.34, 0.64, g.y)))
        .mul(float(1).sub(smoothstep(6, 12, dist))).mul(float(1).sub(smoothstep(0.48, 0.93, slope)));
      colour.mulAssign(mix(vec3(1), vec3(0.32, 0.215, 0.145), earth.mul(dust.mul(0.3).add(0.84))));
    });
    colour.mulAssign(float(1).sub(corner.mul(0.5))); // (under each step little light gets in)
    paintYear(p,slope,dist,colour,paved,g,lean,tone);
    const pool = finish(lane, dist, max(dx.length(), dy.length()).mul(TILE).toVar(), tilt, lean);
    colour.assign(mix(colour, tone.mul(dust.mul(0.18).add(1)), paved));
    colour.assign(bankColour(deposit(p, b, colour)));
    wet.assign(wet.max(pool));
    waves.assign(mix(waves, vec3(0, 1, 0), pool));
    const n = face.add(vec3(tilt.x, 0, tilt.y)).add(lean);
    normal.assign(mix(bankNormal(b, n), waves, wet).normalize());
    return colour.mul(mix(crownLight(float(1).sub(cover.r.min(1).mul(.3))), vec3(1), wet));
  })();
  // (built after the colour: the lighting comes after the diffuse colour in three's NodeMaterial.setup)
  mat.normalNode = cameraViewMatrix.mul(vec4(normal, 0)).xyz.normalize();
  // (under the canopy little of the sky is left)
  const bounce = smoothstep(.31, .85, coverMap.r).mul(smoothstep(40, 120, positionWorld.sub(detailPos).length()).oneMinus());
  mat.aoNode = float(1).sub(coverMap.r.min(1).mul(.3)).add(bounce.mul(.28)).mul(close.open);
  const shadow = mat.receivedShadowNode as unknown as (s: Float) => Float;
  mat.receivedShadowNode = asReceivedShadow(Fn(([s]: [Float]) => shadow(s).mul(close.sun)));
  mat.roughnessNode = mix(float(1), float(0.12), wet);
  matt(mat, wet);
  mat.emissiveNode = mirror(normal, wet, sky);
}

/** Earth and grass have no gloss: a rough standard material still shines towards a low sun (its Fresnel goes to 1 at a grazing angle), and the meadow read as wet paper (Rustam, 2026-12-25). Water keeps its own. */
function matt(mat: THREE.MeshStandardNodeMaterial, wet: Float): void {
  const m = mat as unknown as { setupSpecular(): void }, own = m.setupSpecular.bind(mat);
  m.setupSpecular = () => {
    own();
    for (const s of [specularColor, specularColorBlended, specularF90] as unknown as { mulAssign(v: Float): void }[]) s.mulAssign(wet.mul(0.96).add(0.04));
  };
}

/**
 * The sward's own relief and tone, from tufts of a hand's width to clumps of ten metres: from the air a meadow is mottled and rough,
 * the picture alone was a smooth wash (Rustam, 2026-12-25). x, y: the lean to add to the normal; z: 0 a dark hollow, 1 a dry crest.
 */
function sward(p: Vec2): Vec3 {
  // Break up the grid of equally strong slopes under a low sun. The
  // slow field moves the clumps and leaves stretches of quieter turf.
  const wide = noiseSlope(p.mul(0.074)).toVar();
  const q = vec2(p.x.mul(0.8).add(p.y.mul(0.6)), p.y.mul(0.8).sub(p.x.mul(0.6))).add(wide.x.mul(1.7)).toVar();
  const clump = noiseSlope(q.mul(0.43)).toVar(), tuft = noiseSlope(p.mul(1.58)).toVar(), blade = noiseSlope(q.mul(8.3)).toVar();
  const tufted = smoothstep(0.16, 0.57, clump.x.add(wide.x.mul(0.46)).add(tuft.x.mul(0.27)).abs()).toVar();
  const rotateBack = (v: Vec3): Vec2 => vec2(v.y.mul(0.8).sub(v.z.mul(0.6)), v.y.mul(0.6).add(v.z.mul(0.8)));
  const lean = rotateBack(clump).mul(0.052).add(tuft.yz.mul(0.063)).mul(tufted.mul(0.9).add(0.2))
    .add(rotateBack(blade).mul(0.068)).add(wide.yz.mul(0.008)).negate().toVar();
  // Where the blades end the finest tufts are under a pixel and average out: the field beyond was a smooth sheet (Rustam, 26 Dec 2026). What
  // one sees of grass from there are its tussocks of three to six metres, lit on one side: they come in as the blades go.
  const far = smoothstep(28, 150, positionWorld.sub(detailPos).length()).toVar(), hummock = noiseSlope(q.mul(0.21)).toVar();
  lean.subAssign(rotateBack(hummock).mul(0.04).add(rotateBack(clump).mul(0.035)).add(wide.yz.mul(0.015)).mul(far));
  const tone = wide.x.mul(0.26).add(clump.x.mul(tufted).mul(0.31)).add(tuft.x.mul(0.23)).add(blade.x.mul(0.27));
  return vec3(lean, tone.mul(far.mul(0.25).add(1)).add(hummock.x.mul(far).mul(0.15)).add(0.5).clamp());
}
/**
 * What the grass a blade no longer stands for does to the light: seen along the ground a field shows the sides of its stalks, the ones that face
 * the eye. So it glows with the sun behind you and stands dark against it. Lit as a flat table it did the opposite (at 20:06, screen values: grass
 * 75 against the sun and 134 along it, the ground beyond it 130 and 70), and a phone, whose grass ends sooner, showed a white plain (Rustam, 2026-12-26).
 */
const STALKS = 0.42;
function stalks(): Vec3 {
  const eye = detailPos.sub(positionWorld).toVar(), flat = eye.xz.length().max(0.01);
  const along = float(1).sub(smoothstep(0.1, 0.75, eye.y.div(flat))), to = eye.xz.div(flat).toVar();
  // Against the sun the blades let some of it through: that share of the open ground's light stays, more from the air, where the tops show.
  const stays = mix(float(0.3), float(0.62), smoothstep(5, 90, eye.y));
  const most = sunPath.y.max(0.02).mul(float(1).sub(stays)).div(to.dot(sunPath.xz).negate().max(0.001));
  return vec3(to.x, 0, to.y).mul(along).mul(most.min(STALKS));
}
/** Lays the sward on the meadow's share of the ground (`g`: what the ground is). */
const grassed = (g: Vec4): Float => float(1).sub(smoothstep(0.16, 0.4, max(g.y, g.w)));
const swardTone = (z: Float): Vec3 => mix(vec3(0.5, 0.62, 0.5), vec3(1.5, 1.36, 1.2), z);
