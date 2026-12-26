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
  texture, positionWorld, float, vec2, vec3, vec4, mix, smoothstep, normalWorld,
  cameraViewMatrix, select, dot, max, clamp, textureLoad, ivec2, int, sqrt, fract, log2, length, Fn, If,
  specularColor, specularColorBlended, specularF90,
} from 'three/tsl';
import type { Float, Vec2, Vec3, Vec4 } from '../types.ts';
import { FLOOR_TILE, HEIGHT_CM, type PBRData } from './floor-maps.ts';
import { LEAF_KINDS, LEAF_TILE } from './floor-leaves.ts';
import { workerError } from '../worker-error.ts';
import { LITTER_SIZE, LITTER_RES } from './litter-map.ts';
import { reliefUv } from './relief.ts';
import { finish, surface } from '../road/surface.ts';
import { footprint } from '../nanite-lib/index.ts';
import { fallenAt, season } from '../autumn.ts';
import { screePocket } from '../grass-keep.ts';
import { underGrass } from '../grass.ts';
import { detailPos } from '../planet.ts';
import { meadowColour } from '../terrain.ts';
import { countryShare, groundNode, reliefNode, normalNode, steepness } from '../ground-map.ts';
import { layStone } from './stone.ts';
import { closeVars } from './close-stone.ts';
import { ledgeNormal, ledgeShare } from './ledges.ts';
import { asReceivedShadow } from '../nanite-lib/three-gaps.ts';
import { noiseAt, noiseSlope } from '../noise-map.ts';

const TILE = FLOOR_TILE; // m a tile (1024 px: ~5 mm a texel)
const LEAF_SIZE = 1024; // (the leaf layers' texels: the floor maps' size)
const RELIEF = { depth: HEIGHT_CM / 100, tile: TILE, fade: 40 };

export interface FloorMaps {
  map: THREE.DataTexture;
  normal: THREE.DataTexture;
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

// the leaves' own colours (dry, before the tree's autumn colour; linear x 2 like the maps): oak tan, ash olive,
// aspen ochre, conifer rust-tan (the user's photo)
const KIND_COLOUR = [vec3(0.34, 0.15, 0.034), vec3(0.29, 0.24, 0.044), vec3(0.52, 0.3, 0.026), vec3(0.27, 0.175, 0.095)];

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
    const colour = vec3(0).toVar(), lean = vec3(0).toVar(), wood = smoothstep(0.35, 0.95, coverMap.r), meadow = mix(meadowColour(slope), SOIL.mul(noiseAt(p.mul(0.72)).mul(0.32).add(1)), wood).toVar(), lane = surface(p, b.x, g.z), { paved, tone } = lane, waves = ripple(p).toVar();
    cutGullies(p, g);
    const bankColour = waterOf(p, g.z, b.x, wet);
    const turf = sward(p).toVar(), green = grassed(g).mul(float(1).sub(paved)).toVar();
    layStone(p, base, slope, g, meadow.mul(mix(vec3(1), swardTone(turf.z), green)).toVar(), dist, colour, lean);
    // Tier 5 uses this material down to eye level too.
    const tilt = vec2(0).toVar(), pixel = max(p.dFdx().length(), p.dFdy().length()).toVar();
    const pool = finish(lane, dist, pixel, tilt, lean);
    colour.assign(bankColour(deposit(p, b, mix(colour, tone, paved))));
    wet.assign(wet.max(pool));
    waves.assign(mix(waves, vec3(0, 1, 0), pool));
    lean.addAssign(vec3(tilt.x, 0, tilt.y));
    normal.assign(mix(bankNormal(b, base.add(lean).add(vec3(turf.x, 0, turf.y).mul(green))), waves, wet).normalize());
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
/**
 * Gives the terrain material the floor: `meadow` is its own (grass / dirt) colour, `coverMap` the cover map at the
 * world position (forestDensity: red canopy cover, green the fallen leaves' amount, blue their autumn level / 2: used
 * past the litter map), `litter` the litter map.
 */
export function applyFloor(mat: THREE.MeshStandardNodeMaterial, maps: FloorMaps, coverMap: Vec4, litter: LitterInput, sky: Sky): void {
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
    const turf = sward(p).toVar(), green = grassed(g).mul(float(1).sub(paved)).toVar();
    layStone(p, face, slope, g, meadowColour(slope).mul(underGrass(p, cover.r, dist)).mul(mix(vec3(1), swardTone(turf.z), green)).toVar(), dist, colour, lean, close); // (in the blades' shade: src/grass.ts)
    lean.addAssign(vec3(turf.x, 0, turf.y).mul(green));
    If(dist.lessThan(LITTER_GONE), () => {
      const fl = floorAt(maps, litter, p, dist, cover, uv0, duv, dx, dy);
      If(fl.under.greaterThan(0), () => {
        const { floor, nm } = fl.litter();
        colour.assign(mix(colour, floor, fl.under));
        // the maps' normals on the terrain's (v runs along +z: dh/dz = g)
        tilt.assign(vec2(nm.x, nm.y.negate()).mul(fl.under.mul(0.8)));
      });
    });
    If(dist.lessThan(12).and(g.w.max(g.y).greaterThan(0.08)).and(g.y.lessThan(0.64)), () => {
      const earth = screePocket(p).mul(smoothstep(0.08, 0.34, g.w.max(g.y))).mul(float(1).sub(smoothstep(0.34, 0.64, g.y)))
        .mul(float(1).sub(smoothstep(6, 12, dist))).mul(float(1).sub(smoothstep(0.48, 0.93, slope)));
      colour.mulAssign(mix(vec3(1), vec3(0.32, 0.215, 0.145), earth.mul(dust.mul(0.3).add(0.84))));
    });
    colour.mulAssign(float(1).sub(corner.mul(0.5))); // (under each step little light gets in)
    const pool = finish(lane, dist, max(dx.length(), dy.length()).mul(TILE).toVar(), tilt, lean);
    colour.assign(mix(colour, tone.mul(dust.mul(0.18).add(1)), paved));
    colour.assign(bankColour(deposit(p, b, colour)));
    wet.assign(wet.max(pool));
    waves.assign(mix(waves, vec3(0, 1, 0), pool));
    const n = face.add(vec3(tilt.x, 0, tilt.y)).add(lean);
    normal.assign(mix(bankNormal(b, n), waves, wet).normalize());
    return colour.mul(mix(crownLight(float(1).sub(coverMap.r.min(1).mul(0.3))), vec3(1), wet));
  })();
  // (built after the colour: the lighting comes after the diffuse colour in three's NodeMaterial.setup)
  mat.normalNode = cameraViewMatrix.mul(vec4(normal, 0)).xyz.normalize();
  // (under the canopy little of the sky is left)
  mat.aoNode = float(1).sub(coverMap.r.min(1).mul(0.3)).mul(close.open);
  // (the holes and edges of the near rock shade each other)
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
    .add(rotateBack(blade).mul(0.068)).add(wide.yz.mul(0.008)).negate();
  return vec3(lean, wide.x.mul(0.26).add(clump.x.mul(tufted).mul(0.31)).add(tuft.x.mul(0.23)).add(blade.x.mul(0.27)).add(0.5).clamp());
}
/** Lays the sward on the meadow's share of the ground (`g`: what the ground is). */
const grassed = (g: Vec4): Float => float(1).sub(smoothstep(0.16, 0.4, max(g.y, g.w)));
const swardTone = (z: Float): Vec3 => mix(vec3(0.5, 0.62, 0.5), vec3(1.5, 1.36, 1.2), z);

/** Past this distance from the viewer the litter is gone (`under` fades out over 80..200 m). */
const LITTER_GONE = 200;

/**
 * The litter near the viewer: `under`, how much of it shows (the canopy's cover or a tree's fall, fading out by
 * `LITTER_GONE`), and `litter()`, its colour (soil, leaves, moss) and the maps' normal (x, y: -dh/du, +dh/dv). Built
 * inside the floor's branch: no derivatives (`duv` the plain uv's, `dx`, `dy` the output pixels').
 */
function floorAt(maps: FloorMaps, litter: LitterInput, p: Vec2, dist: Float, coverMap: Vec4, uv0: Vec2,
  duv: { x: Vec2; y: Vec2 }, dx: Vec2, dy: Vec2): { under: Float; litter: () => { floor: Vec3; nm: Vec3 } } {
  // the tree above (looked up a little off, so the crowns' edges in the half-metre texels are ragged, not square)
  const jit = vec2(noiseAt(p.mul(0.8), 0), noiseAt(p.mul(0.8).add(31), 0)).mul(0.39);
  const luv = p.add(jit).sub(litter.center).div(LITTER_SIZE).add(0.5);
  const inMap = float(1).sub(smoothstep(0.42, 0.49, max(luv.x.sub(0.5).abs(), luv.y.sub(0.5).abs()))).toVar();
  const ti = clamp(luv.mul(LITTER_RES).floor(), 0, LITTER_RES - 1);
  const cell = textureLoad(litter.texture, ivec2(int(ti.x), int(ti.y))).toVar();
  // (under a lone tree too: by the litter map's own amount; with `amount`, which takes in the cover map's average over
  // the map's fading edge, open ground showed a brown band along the square's edge, moving with it: the user)
  // Reuse the crown lookup. A filtered sample would require a 17th sampler.
  const trunk = cell.a.mul(inMap), localFall = fallenAt(cell.g, cell.b).toVar();
  const fallen = inMap.mul(smoothstep(0.08, 0.3, localFall)).max(smoothstep(0.02, 0.53, trunk));
  // under the canopy (and under lone trees) the litter, near the viewer: far away the ground's own colour, darkened by
  // the far shading (the litter's average brown turned the whole forest floor brown from the air); the meadow keeps
  // its plain colour (the litter's pattern in it read as pale stamped leaves up close)
  const under = max(smoothstep(0.3, 0.75, coverMap.r), fallen).mul(float(1).sub(smoothstep(80, LITTER_GONE, dist))).toVar();
  return { under, litter: () => {
    // The lower layers persist through spring, even below a green canopy.
    const level = mix(coverMap.b, cell.b, inMap).mul(2).mul(season).toVar(); // (0 green, 1 yellow, 2 red)
    const amount = mix(fallenAt(coverMap.g, coverMap.b).mul(1.4).min(1), localFall, inMap).max(under.mul(level.min(1).mul(0.26).add(0.68)));
    const forced = new URLSearchParams(location.search).get('litterkind'); // (debug: one kind everywhere, 0..3)
    const kind = (forced !== null ? float(Number(forced)) : select(inMap.greaterThan(0.5), max(cell.r.mul(255).round().sub(1), float(0)), float(0))).toVar();
    const kindI = int(kind).toVar(); // (the layer: an i32 variable, or the array texture's sample got an f32 index)
    const isNeedle = kind.equal(3);
    const ls = select(isNeedle, float(TILE / LEAF_TILE.pine), float(1)).toVar(); // (the conifer layer's finer tile)

    // up close each leaf by its key, further away (the mips average the keys) by the share
    const far = smoothstep(15, 45, dist);
    // (an explicit mip level: three's WGSL for grad() on an array texture passes the layer as a float, which fails)
    const size = maps.leaves.image.width;
    const leafAt = (q: Vec2, dx: Vec2, dy: Vec2): Vec4 =>
      // (by the footprint's area, not its longest side: at a grazing angle that blurred the needles away; TAA smooths it)
      texture(maps.leaves, q.mul(ls)).depth(kindI).level(log2(max(sqrt(length(dx).mul(length(dy))).mul(ls).mul(size), 1)));
    const lies = (lf: Vec4): Float => select(lf.r.greaterThan(0.003).and(lf.a.sub(0.1).div(0.9).lessThan(amount)), float(1), float(0));
    const sample = (_t: THREE.Texture, q: Vec2, dx: Vec2, dy: Vec2): Float => {
      const lf = leafAt(q, dx, dy);
      return max(texture(maps.height, q).grad(dx, dy).r, lf.r.mul(lies(lf)));
    };
    const uv = reliefUv(maps.height, uv0, duv.x, duv.y, RELIEF, sample, under); // (relief only in the litter)
    const raw = texture(maps.map, uv).grad(dx, dy).rgb.mul(3.4).add(vec3(0.026, 0.019, 0.01)); // (last-stand's colours, for our light: at x 2 the earth between the leaves went black in a wood at evening)
    const baseH = texture(maps.height, uv).grad(dx, dy).r;
    const nmBase = texture(maps.normal, uv).grad(dx, dy).xyz.mul(2).sub(1); // (r: -dh/du, g: +dh/dv, b: up)
    const lf = leafAt(uv, dx, dy);
    const near = lies(lf).mul(select(lf.r.greaterThan(baseH), float(1), float(0)));
    const on = mix(near, amount.mul(0.85), far);

    // the leaf's colour: its kind's, darker in the lower (older) layers, varied per leaf; fresh ones in the tree's colour
    const kindCol = select(kind.equal(0), KIND_COLOUR[0], select(kind.equal(1), KIND_COLOUR[1], select(kind.equal(2), KIND_COLOUR[2], KIND_COLOUR[3])));
    const keyN = mix(lf.a, float(0.6), far);
    const shade = mix(float(0.55), float(1.1), keyN).mul(fract(keyN.mul(37.1)).mul(0.3).add(0.85));
    const lum = dot(kindCol, vec3(0.3, 0.59, 0.11));
    const tint = select(level.lessThan(1), mix(vec3(1.0, 1.5, 0.3), vec3(2.4, 1.75, 0.25), level), mix(vec3(2.4, 1.75, 0.25), vec3(2.5, 0.55, 0.2), level.sub(1)));
    const fresh = fract(keyN.mul(53.7));
    const turn = select(isNeedle, float(0), fresh.mul(0.6).add(0.3).mul(smoothstep(0, 0.5, level).mul(0.5).add(0.5)));
    const leafCol = mix(kindCol, tint.mul(lum), turn).mul(shade);
    // Old leaves pick up soil and lose saturation. Darken the litter
    // under the same patches that carry the broad-leaf understory.
    const dirt = smoothstep(0.12, 0.74, float(1).sub(keyN).add(fresh.mul(0.28)));
    const faded = mix(vec3(0.18, 0.134, 0.092), vec3(0.32, 0.152, 0.038), fresh).mul(shade);
    // The topmost, newly shed leaves still reflect more skylight than the damp layers underneath.
    const freshFall = level.min(1).mul(keyN.mul(1.7).sub(0.55).clamp(0, 1));
    const aged = mix(mix(leafCol, faded, dirt.mul(0.62)), tint.mul(lum).mul(1.65), freshFall);
    const carpet = smoothstep(-0.47, 0.05, noiseAt(p.mul(0.48), 0)).mul(smoothstep(0.08, 0.4, coverMap.r));
    // A raised curl shadows soil and the older leaves underneath.
    const rim = leafAt(uv.add(vec2(0.0011, -0.0008)), dx, dy);
    const occlusion = smoothstep(0.02, 0.26, rim.r.sub(max(baseH, lf.r.mul(near)))).mul(lies(rim));
    const nlShade = lf.g.mul(0.52).add(lf.b.mul(0.32)).add(0.33);
    const litterCol = mix(raw, aged.mul(nlShade), on).mul(float(1).sub(carpet.mul(0.12)).sub(occlusion.mul(0.43)));
    const nl = vec3(lf.g.mul(2).sub(1), lf.b.mul(2).sub(1), 0);
    const nm = mix(nmBase, vec3(nl.x, nl.y, sqrt(max(float(1).sub(dot(nl, nl)), 0))), near.mul(float(1).sub(far)));

    // moss over the litter in world space (large patches: a texture would tile), less where the leaves lie thick
    const mossV = noiseAt(p.mul(0.11), 0).mul(0.3).add(noiseAt(p.mul(0.37).add(7), 0).mul(0.15)).add(0.5);
    const moss = smoothstep(0.21, 0.65, mossV.add(carpet.mul(0.22))).mul(0.88).mul(float(1).sub(on.mul(0.64)));
    // Break the smooth canopy wash into small cushions. Fade the
    // high-frequency flecks before they could shimmer in the distance.
    const fibre = noiseAt(p.mul(128), 0).mul(float(1).sub(smoothstep(1.5, 4, dist)));
    const mossCol = vec3(0.073, 0.145, 0.05).mul(noiseAt(p.mul(3.1), 0).mul(0.49).add(0.83))
      .mul(nmBase.g.mul(0.58).add(fibre.mul(0.39)).add(1).max(0.24));
    return { floor: mix(litterCol, mossCol, moss.max(trunk.mul(0.86))).mul(float(1).sub(trunk.mul(0.66))), nm };
  } };
}
