// What an application's meshes add to the renderer's shaders: the hooks (TSL functions) the renderer calls where its
// own look comes in. Every one has a default (defaultLook: no curvature, no motion, the textures' own colours), so a
// plain scene passes nothing; the demo's forest passes its planet curve, wind, tints and autumn (src/forest/look.ts).
//
// Hooks get nodes and may add uniforms and textures, never storage buffers: the renderer's shaders already bind up to
// WebGPU's guaranteed 8 (see the merged buffers in buffers.ts). Per-instance data of the application's own is the
// instance's 4th `b` float (b.w; the forest's wind phase and autumn level), which the hooks read.
import * as THREE from 'three/webgpu';
import { float } from 'three/tsl';
import type { Bool, Float, Uint, Vec2, Vec3, Vec4 } from '../types.ts';

/** A cluster vertex as the motion hook sees it (see NaniteLook.motion). */
export interface MotionInput {
  /** The vertex in its mesh (unrotated, unscaled) and the mesh's height (local units). */
  local: Vec3;
  height: Float;
  /** The instance's a = (x, y, z, scale) and b = (cos, sin, type, user). */
  a: Vec4;
  b: Vec4;
  type: Uint;
  /** A card (alpha-tested quad) vertex: true / false, or a bool node when it's only known per cluster. */
  card: boolean | Bool;
}

export interface NaniteLook {
  /** Optional close card replacement, in batches of eight patches. */
  sprigs?: {
    layout: THREE.DataTexture;
    blades: THREE.DataArrayTexture;
    groups: THREE.UniformArrayNode<'float'>;
    stride: THREE.UniformArrayNode<'float'>;
    wind: Float;
    enabled: Bool;
  };
  /**
   * A world-space transform after instancing (the demo's planet: points drop by d^2 / 2R from the viewer), applied to
   * everything drawn and culled alike; `radius` is the R the CPU's chunk test drops boxes by (Infinity: none) and
   * `viewer` whom from (a vector updated per frame).
   */
  curve: (p: Vec3) => Vec3;
  curveRadius: number;
  viewer: THREE.Vector3;
  /**
   * Per-vertex motion (the forest's wind): for a vertex, a function of time giving its offset in world units (called
   * with this and last frame's time: the motion vectors). `part`: which card of the mesh it belongs to (a number to hash; nothing on
   * solid triangles). None: still.
   */
  motion?: (v: MotionInput & { part: Uint }) => (time: Float) => Vec3;
  /**
   * The scene's MRT output (by name) that the clusters write their screen motion to (this minus last frame's clip
   * position, uv units, y down; the demo's TAA subtracts it from its camera reprojection): none, not written.
   */
  motionOutput?: string;
  /** The still part of `motion`: an instance's own shape, as an offset in the mesh's frame (local units). The culling moves its spheres by it. */
  shape?: (local: Vec3, height: Float, a: Vec4, type: Float) => Vec3;
  /** How far `motion` can move a part whose top is `top` (local units) of a mesh `height` tall at scale `s` (the culling spheres grow by it). */
  motionMargin?: (height: Float, top: Float, s: Float, type: Float) => Float;
  /**
   * How much of the sky a vertex sees, 0..1: less inside its own crown and under its neighbours' (`half`: the crown's half
   * width, local units). It dims the sky's light only; the sun has its shadow map.
   */
  open: (v: MotionInput & { half: Float }) => Float;
  /** A per-instance number for the colour hooks (a brightness, or the forest's packed hue and brightness), the same on all of the instance. */
  tint: (inst: Uint, a: Vec4, b: Vec4) => Float;
  /** A per-instance value the card colour hook gets (interpolated from the vertices; the forest's autumn level). */
  cardValue: (inst: Uint, b: Vec4) => Float;
  /** The same for the impostors' colour hook. */
  impostorValue: (inst: Uint, b: Vec4, type: Uint) => Float;
  /** A per-instance value the solid colour hook gets (none: 0; the demo's painted statues). */
  solidValue?: (inst: Uint, b: Vec4, type: Uint) => Float;
  /** Solid triangles' colour before lighting: the texture's, the instance's tint and solidValue (the bake: 1 and 0). */
  solidColour: (rgb: Vec3, tint: Float, value: Float) => Vec3;
  /** The solid texture's colour by its place (texture coordinates, array layer), before solidColour; none: as it is.
   * `normal`: the world's, where the draw has no geometry of its own (the software rasterizer's full-screen resolve). */
  solidTexel?: (rgb: Vec3, uv: Vec2, layer: Float, normal?: Vec3) => Vec3;
  /** Solid triangles' view-space normal, bent by a relief of the texture's (none: the mesh's own). */
  solidNormal?: (tex: THREE.Texture, uv: Vec2, layer: Float, bias: Float) => Vec3;
  /** Cards' colour before lighting: the texture's, its array layer, the instance's tint and cardValue, the sky it sees (`open`). */
  cardColour: (rgb: Vec3, layer: Float, tint: Float, value: Float, open: Float) => Vec3;
  /** An impostor's colour before lighting: the baked albedo, its type's colour gain, the tint, impostorValue and `open`. */
  impostorColour: (albedo: Vec3, gain: Vec3, tint: Float, value: Float, open: Float) => Vec3;
  /** The cards' colour baked into the impostor atlas (layer: the cards' texture layer; no per-instance tint). */
  bakeCardColour: (rgb: Vec3, layer: number) => Vec3;
}

/** No curvature, no motion, the textures' own colours. */
export function defaultLook(): NaniteLook {
  return {
    curve: (p) => p,
    curveRadius: Infinity,
    viewer: new THREE.Vector3(),
    open: () => float(1),
    tint: () => float(1),
    cardValue: () => float(0),
    impostorValue: () => float(0),
    solidColour: (rgb) => rgb,
    cardColour: (rgb) => rgb,
    impostorColour: (albedo, gain, tint) => albedo.mul(gain).mul(tint),
    bakeCardColour: (rgb) => rgb,
  };
}
