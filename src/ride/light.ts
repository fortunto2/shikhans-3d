import * as T from 'three/webgpu';
import { atan, positionLocal, vec3, normalWorld, attribute, cameraProjectionMatrix, cameraViewMatrix, modelWorldMatrix, mrt, positionGeometry, uniform, varying, vec2, vec4 } from 'three/tsl';
import type { Vec4 } from '../types.ts';
import { day, lightDirection } from '../sky/hours.ts';
import { dropAt } from '../planet.ts';

// Save rigid transforms and, for the CPU-skinned meshes, the previous articulated positions.
// Project both with today's camera: TAA handles camera movement separately.
export function illuminate(root: T.Group, cover: Vec4) {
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
    const world = modelWorldMatrix.mul(vec4(positionGeometry,1));
    const prior = old.mul(vec4(prev ? attribute<'vec3'>('prior','vec3') : positionGeometry,1));
    const project = cameraProjectionMatrix.mul(cameraViewMatrix);
    const a = varying(project.mul(world)), b = varying(project.mul(prior));
    mat.positionNode = positionGeometry.sub(vec4(0,dropAt(world.xyz),0,0).xyz);
    // Use the same seeded crown-density texture as stones, attenuating only near-ground rigs.
    if (!root.userData.airborne) mat.aoNode = cover.r.min(1).mul(-.3).add(1);
    // The underside of the sail passes a fraction of direct sunlight through its weave.
    if (o.geometry.hasAttribute('fabric')) {
      const back = normalWorld.dot(lightDirection).negate().max(0);
      mat.emissiveNode = attribute<'vec3'>('color','vec3').mul(attribute<'float'>('fabric','float')).mul(back).mul(day).mul(.48);
    }
    mat.mrtNode = mrt({ wind: vec4(a.xy.div(a.w).sub(b.xy.div(b.w)).mul(vec2(.5,-.5)),0,1) });
    o.material = mat;
    saves.push(() => {
      old.value.copy(o.matrixWorld);
      if (prev) { prev.array.set(pos.array); prev.needsUpdate = true; }
    });
  });
  const before = () => { root.updateMatrixWorld(true); for (const save of saves) save(); };
  return before;
}
