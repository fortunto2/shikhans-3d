// Leaves under light: Lambert on the crown's rounded normals, softened a little past the edge, plus what passes through a
// leaf from behind. The light comes with its shadow in it, so a leaf deep in a crown stays dark; the glow is strongest
// looking into the sun. The sky's light is dimmed by the material's own `aoNode`.
import * as THREE from 'three/webgpu';
import { BRDF_Lambert, faceDirection, dFdx, dFdy, clamp, diffuseColor, float, length, mix, normalFlat, normalView, normalViewGeometry, positionView, positionViewDirection, smoothstep, vec3 } from 'three/tsl';
import type { Float, Vec2, Vec3 } from '../types.ts';

/** How much light a leaf passes, by the sky it sees: the crown's thin rim glows, its depth is many leaves thick. */
export const leafThin = (open: Float): Float => mix(0.45, 1.35, smoothstep(0.45, 0.95, open));

const asked = new URLSearchParams(location.search);
const FACET = Number(asked.get('facet') ?? 0.6), SHEEN = Number(asked.get('sheen') ?? 1);
/** 1 where a visitor can tell one spray from the next, 0 where a crown is a mass (and the far trees' pictures were calibrated). */
const near = (): Float => float(1).sub(smoothstep(12, 60, length(positionView)));
/** Every spray has its own face to the light: by the crown's round normals alone the leaves of a side melted into one skin. */
export function sprayNormal(uv: Vec2, slope?: Vec2): Vec3 {
  if (!slope) return mix(normalViewGeometry as unknown as Vec3, normalFlat as unknown as Vec3, near().mul(FACET)).normalize();
  // Invert the UV derivatives without dividing by the determinant. Both
  // tangent directions reverse together when we see the back of a card.
  const dx = dFdx(positionView), dy = dFdy(positionView), u = dFdx(uv), v = dFdy(uv);
  const right = dx.mul(v.y).sub(dy.mul(u.y)).normalize();
  const along = dy.mul(u.x).sub(dx.mul(v.x)).normalize();
  const face = (normalFlat as unknown as Vec3).add(right.mul(slope.x)).add(along.mul(slope.y));
  return mix(normalViewGeometry as unknown as Vec3, face, near().mul(FACET)).normalize();
}
// Pale, less saturated underside, fading back to the measured mean at distance.
export const leafSide = (): Vec3 => vec3(1).add(vec3(.09, .045, .22).mul(near()).mul(faceDirection.negate()));
/** The wax on a leaf: how much of the light it throws back as a glint (0 for the far ones). */
export const leafWax = (): Float => near().mul(SHEEN);

// Roll off only bright direct light on thin foliage. Keep the forward lobe
// monotone (slope coefficient < 1 / knee), with one divisor for all channels.
export function leafDivisor(green: Float, through: Float): Float {
  const rim = through.sub(.75).mul(2).clamp(0, 1);
  return green.sub(.16).max(0).mul(1.5).mul(rim).add(1);
}

interface Direct { lightDirection: Vec3; lightColor: Vec3; reflectedLight: { directDiffuse: Vec3 } }

class FoliageLight extends THREE.PhongLightingModel {
  readonly through: Float;
  readonly toEye: Vec3;
  readonly wax: Float | null;
  constructor(through: Float, toEye: Vec3, wax: Float | null) {
    super(false);
    this.through = through;
    this.toEye = toEye;
    this.wax = wax;
  }

  direct(input: Parameters<THREE.PhongLightingModel['direct']>[0]): void {
    const { lightDirection, lightColor, reflectedLight } = input as unknown as Direct;
    const nl = (normalView as unknown as Vec3).dot(lightDirection).toVar(), t = this.through;
    const front = clamp(nl, 0, 1).mul(float(1).sub(t.mul(0.3))).add(clamp(nl.mul(0.6).add(0.4), 0, 1).mul(t.mul(0.3)));
    // (into the sun: a wide lobe, and a narrow one round the disc)
    const into = clamp(this.toEye.dot(lightDirection).negate(), 0, 1).toVar();
    // (all of it by how far the leaf is turned from the sun: without that a whole crown went one mustard yellow)
    const pass = clamp(nl.mul(-0.5).add(0.5), 0, 1).mul(into.pow(3).mul(0.7).add(into.pow(16).mul(0.45)).add(0.2)).mul(t);
    const lambert = BRDF_Lambert({ diffuseColor: diffuseColor.rgb }) as unknown as Vec3;
    const lit = lightColor.mul(lambert).mul(vec3(front).add(vec3(1.48, 1.42, 0.78).mul(pass))).toVar();
    reflectedLight.directDiffuse.addAssign(lit.div(leafDivisor(lit.g, t)));
    if (!this.wax) return;
    const half = lightDirection.add(this.toEye).normalize(), nh = clamp((normalView as unknown as Vec3).dot(half), 0, 1), graze = float(1).sub(clamp(this.toEye.dot(half), 0, 1)).pow(5);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(nh.pow(22)).mul(graze.mul(0.96).add(0.04)).mul(clamp(nl, 0, 1)).mul(this.wax));
  }
}

/** A Lambert material that lets light through where `through` is 1 (leaves; 0: bark). `toEye`: view space, for full-screen passes. */
export class FoliageMaterial extends THREE.MeshLambertNodeMaterial {
  through: Float = float(1);
  toEye: Vec3 = positionViewDirection as unknown as Vec3;
  /** Glints (0..1), for leaves drawn as triangles. */
  wax: Float | null = null;
  static get type(): string { return 'FoliageMaterial'; }
  setupLightingModel(): THREE.PhongLightingModel { return new FoliageLight(this.through, this.toEye, this.wax); }
}
