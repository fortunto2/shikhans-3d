// The forest's look in the Nanite renderer (src/nanite-lib/gpu/look.ts's hooks): the planet's curve, the wind, the
// trees' tints and autumn, the leaf textures' tints, and the impostors' colour turned the same way. The WebGL mode's
// near trees (src/webgl/near.ts) share the colours.
import { VARIANTS } from '../variants.ts';
import { SEED } from '../seed.ts';
import { closeSteps } from '../ground/close-stone.ts';
import { closeSprigs, leafMeans } from '../forge/leaves.ts';
import { solar } from '../evening.ts';
import * as THREE from 'three/webgpu';
import { cameraViewMatrix, cameraProjectionMatrixInverse, screenUV, vec4, uniform, uniformArray, uint, float, vec3, select, hash, clamp, sin, cos, mix, dot, max, smoothstep, normalLocal } from 'three/tsl';
import type { UniformArrayNode, UniformNode } from 'three/webgpu';
import type { NaniteLook, NaniteTextures, NaniteUniforms } from '../nanite-lib/index.ts';
import { curve, viewerPos, PLANET_RADIUS } from '../planet.ts';
import { autumnOf, autumnColour } from '../autumn.ts';
import { noiseAt } from '../noise-map.ts';
import { barkNormal, barkTexel } from './bark-look.ts';
import type { Float, Uint, Vec2, Vec3, Vec4 } from '../types.ts';

/** The forest's uniforms: the renderer's, and the wind (0: off; the grass sways with it too). */
export type ForestUniforms = NaniteUniforms & { wind: UniformNode<'float', number> };

/** The leaf pictures are as dark as a leaf in the shade. */
function blade(rgb: Vec3, layer: Float): Vec3 {
  // Constant palette also works for the atlas, which bakes one species at a time.
  let mean: Vec3 = vec3(...leafMeans[0]);
  for (let i = 1; i < leafMeans.length; i++) {
    if (i !== 3) mean = select(layer.equal(i), vec3(...leafMeans[i]), mean);
  }
  return select(layer.equal(3), rgb, mean.mul(rgb.b.div(.32)));
}
const olive = (c: Vec3): Vec3 => c.mul(1.25);

/**
 * A tree's own colour: no two alike. Its hue goes from an old tree's dark blue-green (0) over the kind's own green to a young one's
 * yellow-green (1): by its age (a small one is young), by the place (dry and damp ground, stands of ~100 m) and by its own chance; a few
 * have begun to turn. Packed with a brightness into one number, hue in the whole part, for the varyings carry one.
 */
export const treeTint = (inst: Uint, a: Vec4): Float => {
  const own = hash(inst.add(3)).add(hash(inst.add(17))).mul(0.5), place = noiseAt(a.xz.mul(0.011), 0).mul(0.2).add(noiseAt(a.xz.mul(0.05).add(9), 0).mul(0.12));
  const age = smoothstep(0.7, 1.25, a.w), hue = float(0.5).add(own.sub(0.5).mul(1.25)).add(place).sub(age.sub(0.5).mul(0.28));
  const early = hash(inst.add(41)).greaterThan(0.985);
  return select(early, float(1), hue).clamp(0, 1).mul(63).round().add(hash(inst).mul(0.8).add(0.1));
};
const shadeOf = (tint: Float): Float => tint.fract().sub(0.1).mul(0.5).add(0.78); // (0.78 to 1.18)
const toneOf = (tint: Float): Vec3 => {
  const m = tint.floor().div(31.5).sub(1).toVar();
  const hue = mix(vec3(1), vec3(0.62, 0.86, 1.05), m.negate().max(0)).mul(mix(vec3(1), vec3(1.27, 1.12, 0.66), m.max(0)));
  return hue.mul(vec3(0.96, 1.02, 0.84)).mul(shadeOf(tint));
};
/** Leaves by their place in the crown: the rim's are this summer's, light and warm, the inner ones older, darker, bluer. */
const depthTone = (open: Float): Vec3 => mix(vec3(0.90, 0.99, 1.11), vec3(1.06, 1.06, 1.01), smoothstep(0.35, 0.95, open));

/** Leaf colour before lighting (the hardware draw, the software rasterizer's resolve); `autumn`: the tree's level
 * (src/autumn.ts; pine needles, layer 3, stay green); `open`: the sky it sees. */
export function leafColour(rgb: Vec3, layerI: Float, tint: Float, autumn: Float, open: Float): Vec3 {
  const col = olive(blade(rgb, layerI)).mul(toneOf(tint)).mul(depthTone(open)).mul(0.76 * 1.2); // (0.76: the impostors' colours are calibrated against it)
  return autumnColour(col, autumn, select(layerI.equal(3), float(0), float(1)));
}

/** Bark colour before lighting. */
export const barkColour = (rgb: Vec3): Vec3 => rgb.mul(vec3(1.03, 1, 0.95));

/**
 * A model's paint (the Lucy scene's statues, src/scene.ts): `value` is 1 + its hue (b.w, planted by tryStatue), 0
 * unpainted (the plaza's ring, the trees' bark). The marble in that hue at 3/4 saturation, times the brightness tint.
 */
export const paintOf = (windOf: UniformArrayNode<'float'>) => (_inst: Uint, b: Vec4, type: Uint): Float =>
  select(windOf.element(type).equal(0).and(b.w.greaterThanEqual(1)), b.w, float(0));
const painted = (rgb: Vec3, tint: Float, value: Float): Vec3 => {
  const hue = value.fract().mul(Math.PI * 2);
  const paint = vec3(cos(hue), cos(hue.sub((Math.PI * 2) / 3)), cos(hue.add((Math.PI * 2) / 3))).mul(0.5).add(0.5);
  return rgb.mul(mix(vec3(1), paint, 0.75)).mul(tint).mul(1.1);
};
/** Solid triangles' colour: the bark's (each tree's a little darker or paler), or a painted statue's. */
export const solidColour = (rgb: Vec3, tint: Float, value: Float): Vec3 => select(value.greaterThanEqual(1), painted(rgb, shadeOf(tint), value), barkColour(rgb).mul(shadeOf(tint).mul(1.3).sub(0.27)));

/** The leaves' colour baked into the impostor atlas: the leaf colour without the per-tree tint (applied at runtime). */
export function bakeCardColour(rgb: Vec3, layer: number): Vec3 {
  // (a uniform: every tree's materials compile to the same shaders, see bakeImpostors)
  const layerTint = uniform(new THREE.Vector3(1, 1, 1));
  const inner = smoothstep(-0.6, 0.8, normalLocal.y).mul(0.4).add(0.6);
  return olive(blade(rgb, float(layer)).mul(layerTint)).mul(inner).mul(1.2);
}

/** What the impostor bake takes of the look (the WebGL mode bakes without a NaniteForest). */
export const forestBakeLook = { solidColour: barkColour, solidTexel: barkTexel, bakeCardColour };

/**
 * How far the wind can push a tree's part (m), added to its sphere in the occlusion tests: `top` is the part's highest
 * point and `height` the tree's (local units), `s` its scale, `sway` the wind (u.wind x windOf: 0 for none). Never under the motion
 * below: the trunk's TRUNK x 1.35 x (top / height)^2 x height, a bough's BOUGH x 1.05 x height (from half the height up), a leaf's TREMBLE.
 */
const TRUNK = 0.018, BOUGH = 0.013, TREMBLE = 0.05;
export const windMargin = (height: Float, top: Float, s: Float, sway: Float): Float =>
  clamp(top.div(height), 0, 1).mul(height).mul(TRUNK * 1.35 + BOUGH * 2.1).add(TREMBLE * 1.2).mul(s).mul(sway);

/**
 * No two trees of one shape: from the place it stands on a tree gets its own lean, a wider or narrower crown, lower or higher on one side and
 * pushed over to it. Straight limbs stay straight (a first version waved them: "the branches are crooked", Rustam, 2026-12-25). An offset in
 * the tree's own frame (local units), nothing at the foot. A few stems lean strongly, most stay upright.
 */
const bent = (p: Vec3, height: Float, a: Vec4): Vec3 => {
  const r = vec3(a.x.mul(0.731), a.z.mul(0.517), a.x.sub(a.z).mul(0.379)).fract().toVar(), t = r.mul(6.283).toVar(), q = p.div(height).toVar(), h = clamp(q.y, 0, 1);
  const wide = r.y.sub(0.53).mul(0.46).mul(smoothstep(0, 0.3, h)), lean = h.mul(r.x).mul(r.x).mul(r.x).mul(0.127);
  // Compress one sector in the lee. A linear taper keeps the branches
  // straight up to their forks and the root stays on its planting point.
  const side = sin(t.z).mul(q.x).add(cos(t.z).mul(q.z));
  const lee = side.max(0).mul(r.x).mul(smoothstep(4, 14, height).mul(-.27).add(.30));
  return vec3(q.x.mul(wide).add(sin(t.y).mul(lean)).sub(sin(t.z).mul(lee)),
    side.mul(.20).mul(smoothstep(0, .3, h)),
    q.z.mul(wide).add(cos(t.y).mul(lean)).sub(cos(t.z).mul(lee))).mul(height);
};

/**
 * The forest's hooks. `wind`: the wind's strength (u.wind); `windOf`: per type 1, or 0 for models (statues don't
 * sway); `textures`: for the pines' layer (their needles and impostors stay green in autumn).
 */
export function forestLook(wind: UniformNode<'float', number>, windOf: UniformArrayNode<'float'>, textures: NaniteTextures): NaniteLook {
  // Only these generated broadleaf layers carry RG slopes.
  textures.leaf.userData.slopeLayersExcept = 3;
  const sway = (type: Uint): Float => wind.mul(windOf.element(type));
  return {
    sprigs: nearSprigs(wind),
    curve,
    curveRadius: PLANET_RADIUS,
    viewer: viewerPos.value,
    // wind: the trunk hardly gives, every bough swings in its own time, every spray of leaves trembles by itself (one sine through the
    // whole crown moved it as a sheet of paper: Rustam, 2026-12-25)
    motion: ({ local, height, a, b, type, card, part }) => {
      const s = a.w, h = clamp(local.y.div(height), 0, 1).toVar(), sw = sway(type).mul(s); // (0 for models)
      const turned = (v: Vec3): Vec3 => vec3(v.x.mul(b.x).sub(v.z.mul(b.y)), v.y, v.x.mul(b.y).add(v.z.mul(b.x)));
      const shape = turned(bent(local, height, a).mul(s).mul(windOf.element(type)).toVar());
      // the bough: by the side of the crown and the height it grows at, more at its end; its phases are fields without a seam
      const r = local.xz.length().max(0.001), side = local.xz.div(r).toVar(), seed = b.w.mod(Math.PI * 2).toVar(); // Strip the packed level before non-periodic gust harmonics.
      const swing = r.div(height.mul(0.3)).clamp(0, 1).mul(h.mul(2).min(1)).mul(height).mul(BOUGH).toVar();
      const one = sin(side.x.mul(3.1).add(side.y.mul(2.3)).add(local.y.mul(1.7)).add(seed)).mul(3.4).add(seed.mul(1.7)).toVar();
      const two = sin(side.y.mul(3.7).sub(side.x.mul(1.9)).sub(local.y.mul(2.3)).add(seed.mul(2.1))).mul(3.1).toVar();
      const along = turned(vec3(side.x.mul(0.25), 0.8, side.y.mul(0.25))), across = turned(vec3(side.y.negate().mul(0.55), 0.1, side.x.mul(0.55)));
      const own = vec3(hash(part), hash(part.add(7919)), hash(part.add(15887))).toVar(), way = own.sub(0.5).mul(vec3(1.6, 1.1, 1.6));
      return (time) => {
        const t = time.mul(0.8).add(seed);
        const gust = sin(t.mul(0.31).add(a.x.mul(0.013))).mul(0.3).add(sin(t.mul(0.83).add(a.z.mul(0.021))).mul(0.2)).add(0.5).toVar(); // (0 to 1)
        const bend = h.mul(h).mul(sin(t.mul(0.9)).mul(0.35).add(gust)).mul(TRUNK).mul(height);
        const lift = sin(time.mul(1.9).add(one)).mul(gust.mul(0.7).add(0.3)), drift = sin(time.mul(1.27).add(two)).mul(gust.mul(0.7).add(0.3));
        const off = vec3(bend.mul(0.8), bend.mul(-0.15), bend.mul(0.6)).add(along.mul(lift).add(across.mul(drift)).mul(swing));
        if (card === false) return off.mul(sw).add(shape);
        // (two beats of its own, not one for all: a leaf shivers in fits)
        const beat = sin(time.mul(own.x.mul(3.5).add(4.5)).add(own.y.mul(6.28))).mul(sin(time.mul(own.z.mul(0.9).add(0.7)).add(own.x.mul(6.28))).mul(0.5).add(0.5));
        const tremble = way.mul(beat).mul(gust.mul(0.75).add(0.25)).mul(TREMBLE);
        // (a sum, not an assignment: the software rasterizer calls this outside a Fn, where an assignment is lost)
        return off.add(card === true ? tremble : select(card, tremble, vec3(0))).mul(sw).add(shape);
      };
    },
    shape: (local, height, a, type) => bent(local, height, a).mul(windOf.element(uint(type))),
    motionOutput: 'wind', // (the scene target's second output: the TAA's wind motion vectors)
    motionMargin: (height, top, s, type) => windMargin(height, top, s, sway(uint(type))),
    open: openSky,
    tint: treeTint,
    cardValue: (_inst, b) => autumnOf(b.w),
    // (pines stay green; a model's: minus its paint, apart from the autumn levels, 0 to 2)
    impostorValue: (inst, b, type) => select(windOf.element(type).equal(0), paintOf(windOf)(inst, b, type).negate(), select(textures.leafLayerOf(type).equal(3), float(0), autumnOf(b.w))),
    solidValue: paintOf(windOf),
    solidColour, solidTexel: barkTexel, solidNormal: barkNormal,
    cardColour: leafColour,
    impostorColour: (albedo, gain, tint, value, open) => {
      // (autumn on the leaf texels only: the atlas has bark too, and leaves are the green ones)
      // A flat atlas loses the bright rims of overlapping backlit sprays.
      // Reconstruct the same ray for the billboard and full-screen splat passes.
      const ray = cameraProjectionMatrixInverse.mul(vec4(screenUV.x.mul(2).sub(1), screenUV.y.mul(-2).add(1), .5, 1)).xyz.normalize();
      const forward = ray.dot(cameraViewMatrix.mul(vec4(solar, 0)).xyz);
      const transmission = smoothstep(.02, .78, forward).mul(.62).add(1.09);
      const green = albedo.mul(toneOf(tint)).mul(depthTone(open)).mul(gain).mul(transmission);
      // (a painted statue: its marble, baked as bark, painted as its geometry is)
      const statue = painted(albedo.div(vec3(1.03, 1, 0.95)).mul(gain), shadeOf(tint), value.negate());
      return select(value.lessThanEqual(-1), statue, autumnColour(green, value, smoothstep(0, 0.03, green.g.sub(max(green.r, green.b)))));
    },
    bakeCardColour,
  };
}

/** The canopy's cover (0..1) at a world xz: set once the cover map exists (webgpu-forest.ts), read by the shaders built after. */
export const canopy: { at: ((p: Vec2) => Float) | null } = { at: null };

/**
 * The share of the sky a part of a tree sees. Its own crown: open on the outside and on top, a third in the middle and
 * underneath. Its neighbours: in a closed wood what stands low is dark, the treetops are free.
 */
const openSky: NaniteLook['open'] = ({ local, height, half, a, card }) => {
  const e = vec3(local.x.div(half), local.y.div(height).sub(0.6).div(0.42), local.z.div(half)).toVar();
  const shell = smoothstep(0.3, 1, e.length()), up = smoothstep(-0.9, 0.7, e.y);
  const leaf = mix(0.36, 1, shell).mul(mix(0.72, 1, up));
  const own = card === true ? leaf : card === false ? mix(0.55, 1, shell) : select(card, leaf, mix(0.55, 1, shell));
  // boughs: leaves stand in clumps of a metre or two with dark gaps between them, another way in every tree
  const q = local.mul(vec3(2.3, 2.7, 2.3)).add(vec3(a.x, a.z, a.x.add(a.z)).fract().mul(6.28));
  const clump = card === true ? float(1) : smoothstep(-0.55, 0.5, sin(q.x.add(sin(q.y).mul(1.3))).mul(sin(q.z.add(sin(q.x.mul(0.7)).mul(1.1)))).add(sin(q.y.mul(1.2).add(q.z)).mul(0.45))).mul(0.5).add(0.62);
  const crowd = canopy.at ? canopy.at(a.xz) : float(0);
  const low = smoothstep(1, 15, local.y.mul(a.w)).oneMinus();
  const bounce = crowd.mul(crowd.oneMinus()).mul(low).mul(.48);
  return own.mul(clump).mul(low.mul(crowd).mul(-.24).add(1)).add(bounce).min(1);
};

/** The wind's strength and which types sway (1, models 0), for forestLook. */
export function forestWind(isModel: boolean[]): { wind: UniformNode<'float', number>; windOf: UniformArrayNode<'float'> } {
  return { wind: uniform(1), windOf: uniformArray<'float'>(isModel.map((m) => (m ? 0 : 1)), 'float') };
}

// The tier switches cap closeSteps at six from tier 3 onward. Respect the
// same budget as close rock, even when auto quality changes during flight.
function nearSprigs(wind: Float): NaniteLook['sprigs'] {
  const params = new URLSearchParams(location.search);
  if (matchMedia('(pointer: coarse)').matches || params.get('touch') === '1' || params.get('sprigs') === '0') return;
  const { n, rows, width, pixels, layout, groups } = closeSprigs(SEED);
  const blades = new THREE.DataArrayTexture(pixels,n,n,rows);
  blades.generateMipmaps = true;
  blades.minFilter = THREE.LinearMipmapLinearFilter;
  blades.magFilter = THREE.LinearFilter;
  blades.needsUpdate = true;
  const table = new THREE.DataTexture(layout,width,rows,THREE.RGBAFormat,THREE.FloatType);
  table.needsUpdate = true;
  return {
    blades, layout: table, wind, enabled: closeSteps.greaterThan(6),
    groups: uniformArray<'float'>(groups,'float'),
    stride: uniformArray<'float'>(VARIANTS.map(v => v.preset.startsWith('Bush') ? 8 : 4),'float'),
  };
}
