import * as T from 'three/webgpu';
import { atan, buffer, positionLocal, vec3, normalWorld, attribute, cameraProjectionMatrix, cameraViewMatrix, bool, modelWorldMatrix, mrt, positionGeometry, positionWorld, smoothstep, uniform, varying, vec2, vec4 } from 'three/tsl';
import type { Float, Uint, Vec4 } from '../types.ts';
import { dither } from '../nanite-lib/gpu/shading.ts';
import { day, lightDirection } from '../sky/hours.ts';
import { dropAt, viewerPos } from '../planet.ts';

const uncut = bool(true); // (one node for all, or every material builds its own shadow shader)

/** What of a rider or a vehicle is drawn before the lens: nothing nearer than `gone` metres, all of it from `whole` on. On his way out of a
 * saddle or through a sail the picture crossed the inside of the helmet and the cloth (walk 4, 26 Dec 2026): they melt away instead. */
export const beforeLens = (gone = .8, whole = 1.45): Float => smoothstep(gone,whole,positionWorld.sub(viewerPos).length());

/** A vertex of a skinned mesh in the world under the matrices in `list`; two bones a vertex, as Akbuzat is bound. */
function skinned(list: Float32Array, count: number) {
  const all = buffer(list,'mat4',count) as unknown as { element(i: Uint): T.Node<'mat4'> }, joint = attribute<'uvec4'>('skinIndex','uvec4'), weight = attribute<'vec4'>('skinWeight','vec4');
  const by = (i: 'x' | 'y'): Vec4 => all.element(joint[i]).mul(vec4(positionGeometry,1)).mul(weight[i]);
  return by('x').add(by('y'));
}

// Save rigid transforms and, for the CPU-skinned meshes, the previous articulated positions.
// Project both with today's camera: TAA handles camera movement separately.
export function illuminate(root: T.Group, cover: Vec4, gone?: number, whole?: number) {
  const saves: (()=>void)[] = [];
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!(o instanceof T.Mesh)) return;
    const source = o.material;
    if (!(source instanceof T.MeshStandardMaterial)) return;
    o.castShadow = o.receiveShadow = true;
    o.layers.enable(1);
    const mat = new T.MeshStandardNodeMaterial();
    mat.color.copy(source.color);
    mat.transparent = source.transparent;
    mat.opacity = source.opacity;
    mat.depthWrite = source.depthWrite;
    if (source.transparent) o.castShadow = false;
    if (o.geometry.hasAttribute('surface')) {
      const part = attribute<'float'>('surface','float');
      const amber = vec3(1,.42,.09).mul(part.equal(2).select(1.4,0));
      const blue = vec3(.25,.84,1).mul(part.greaterThan(2.5).select(1.8,0));
      // Break up the rotor band into lamps and leave fine seams between hull panels.
      const angle = atan(positionLocal.z,positionLocal.x);
      const seam = angle.mul(12).sin().abs().smoothstep(.008,.04);
      const lamps = angle.mul(18).sin().abs().smoothstep(.1,.3);
      mat.emissiveNode = amber.add(blue.mul(part.equal(4).select(lamps,1)));
      mat.roughnessNode = seam.mul(-.25).add(.65);
    }
    mat.vertexColors = source.vertexColors;
    mat.side = source.side;
    mat.roughness = source.roughness;
    mat.metalness = source.metalness;
    mat.map = source.map;
    mat.emissive.copy(source.emissive);
    mat.emissiveIntensity = source.emissiveIntensity;
    const old = uniform(o.matrixWorld.clone());
    const pos = o.geometry.getAttribute('position');
    const prev = o.userData.deform ? pos.clone() : undefined;
    if (prev) o.geometry.setAttribute('prior',prev);
    // Bones on the card (Akbuzat): the material has moved positionLocal by them already; the last frame's matrices give where the feather was.
    const bones = o instanceof T.SkinnedMesh ? o.skeleton : undefined, last = bones && new Float32Array(bones.boneMatrices!.length);
    const here = bones ? positionLocal : positionGeometry;
    const world = modelWorldMatrix.mul(vec4(here,1));
    const prior = bones ? skinned(last!,bones.bones.length) : old.mul(vec4(prev ? attribute<'vec3'>('prior','vec3') : positionGeometry,1));
    const project = cameraProjectionMatrix.mul(cameraViewMatrix);
    const a = varying(project.mul(world)), b = varying(project.mul(prior));
    mat.positionNode = here.sub(vec4(0,dropAt(world.xyz),0,0).xyz);
    // Use the same seeded crown-density texture as stones, attenuating only near-ground rigs.
    if (!root.userData.airborne) mat.aoNode = cover.r.min(1).mul(-.3).add(1);
    // The underside of the sail passes a fraction of direct sunlight through its weave.
    if (o.geometry.hasAttribute('fabric')) {
      const back = normalWorld.dot(lightDirection).negate().max(0);
      mat.emissiveNode = attribute<'vec3'>('color','vec3').mul(attribute<'float'>('fabric','float')).mul(back).mul(day).mul(.48);
    }
    mat.maskNode = dither().lessThan(beforeLens(gone,whole));
    mat.maskShadowNode = uncut; // (his shadow stays whole)
    mat.mrtNode = mrt({ wind: vec4(a.xy.div(a.w).sub(b.xy.div(b.w)).mul(vec2(.5,-.5)),0,1) });
    o.material = mat;
    saves.push(() => {
      old.value.copy(o.matrixWorld);
      if (bones) { bones.update(); last!.set(bones.boneMatrices!); }
      if (prev) { prev.array.set(pos.array); prev.needsUpdate = true; }
    });
  });
  const before = () => { root.updateMatrixWorld(true); for (const save of saves) save(); };
  return before;
}
