import * as T from 'three/webgpu';
// @ts-expect-error Shared JS ride builders.
import { personParts } from '../person.js';
// @ts-expect-error Shared JS ride builders.
import { steed } from './steed.js';
// @ts-expect-error Procedural feathers.
import { wings, wingPose } from './wings.js';

const { sin, cos, PI } = Math;
const flat = () => 0;
export interface Flight {
  speed: number;
  air: number; // ground to cruise, 0..1
  climb: number; // signed effort
  work?: number; // 0..1, how hard he beats; without it, as hard as he climbs
  bank: number; // radians
  h?: (x: number, z: number) => number; // local ground offsets
  graze?: number; // 0..1, the head down in the grass
  phase?: number; // absolute filming override in radians
  open?: number;
}

// Bake the loft ranges once per detail level. The scratch pose is copied into each horse's own skeleton before draw.
function template(far: boolean) {
  const p = personParts(T, null, far);
  const ranges: { start: number; bone: T.Object3D }[] = [];
  const make = p.bone;
  p.bone = () => {
    const bone = make();
    ranges.push({ start: p.pos.length / 3, bone });
    return bone;
  };
  const { hair, body, neck, skull, stance, strideSeconds, inverse, blends } = steed(T,p,far);
  const wingStart = p.pos.length / 3;
  const flap = wings(T, p, far);
  p.batch(false);
  const { geometry, material } = p.group.children[0] as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
  // Reverse winding only after batch has computed local normals.
  const index = geometry.index!.array;
  for (let j=p.reflected[0]; j<p.reflected[1]; j+=3)
    [index[j],index[j+1]] = [index[j+1],index[j]];
  material.roughness = .71;
  const count = geometry.attributes.position.count;
  const indices = new Uint16Array(count * 4), weights = new Float32Array(count * 4);
  ranges.forEach(({ start }, i) => {
    for (let j = start; j < (ranges[i+1]?.start ?? count); j++) {
      indices[4*j] = i;
      weights[4*j] = 1;
    }
  });
  blends.forEach(([a,b,w]: number[],i:number)=>{
    indices.set([a,b],4*i);
    weights.set([1-w,w],4*i);
  });
  for (const [j,w] of p.tipWeights) {
    indices[j*4+1]=indices[j*4]+1;
    weights.set([1-w,w],j*4);
  }
  geometry.setAttribute('skinIndex', new T.BufferAttribute(indices, 4));
  geometry.setAttribute('skinWeight', new T.BufferAttribute(weights, 4));
  // The sun behind a wing comes through the vanes (light.ts), as through a sail.
  geometry.setAttribute('fabric', new T.BufferAttribute(new Float32Array(count).fill(.55, wingStart), 1));

  function pose(bones: T.Bone[], t: number, s: Flight, phase: number, beat: number) {
    const { speed, air, climb, h = flat } = s;
    const run = Math.min(1, speed / 12), move = Math.min(1, speed);
    const leap = sin(PI * air), tuck = p.ease((air - .42) / .58);
    const bounce = -.069 * cos(phase * 2*PI) * run * (1-tuck) + .035 * air * sin(beat);
    body.position.y = bounce;
    neck.position.set(0, 1.19+bounce, -.55);
    const graze = s.graze ?? 0;
    neck.rotation.x = bounce - .21*run + .23*leap - 1.25*graze;
    skull.position.set(0, .62, -.47).applyQuaternion(neck.quaternion).add(neck.position);
    skull.rotation.x = bounce + .14*leap - (.35-.05*sin(t*5))*graze;
    hair(t,run,air,bounce);
    stance(phase,4*move,speed,run,move,bounce,0,0,h,tuck);
    const effort = Math.min(1,.33 + .67*leap + .67*(s.work ?? Math.max(0,climb)));
    flap(wingPose(beat,s.open ?? air,effort),bounce);
    ranges.forEach(({bone}, i) => {
      if (!bone.parent) bone.updateMatrixWorld();
      bones[i].matrix.copy(bone.matrixWorld);
      if (inverse[i]) bones[i].matrix.multiply(inverse[i]);
      bones[i].matrixWorldNeedsUpdate = true;
    });
    return bounce;
  }
  return { geometry, material, pose, wingStart, strideSeconds, ranges };
}

const models = new Map<boolean, ReturnType<typeof template>>();
export function akbuzat(far = false, offset = 0) {
  if (!models.has(far)) models.set(far, template(far));
  const { geometry, material, pose, wingStart, strideSeconds, ranges } = models.get(far)!;
  const group = new T.Group();
  const mesh = new T.SkinnedMesh(geometry, material);
  const bones = ranges.map(() => new T.Bone());
  bones.forEach(b => { b.matrixAutoUpdate = false; mesh.add(b); });
  mesh.bind(new T.Skeleton(bones));
  mesh.boundingSphere = new T.Sphere(new T.Vector3(0,1,0),4);
  group.add(mesh);
  let last: number | undefined, gait = offset/(2*PI), beat = offset;
  let airborne: number | undefined;
  function update(t: number, s: Flight) {
    const dt = t-(last ?? t);
    last = t;
    // Runtime may switch air as a boolean. Film samples are absolute and seekable.
    if (s.phase === undefined) {
      const target = Number(s.air);
      airborne = airborne === undefined || dt < 0 ? target
        : airborne + T.MathUtils.clamp(target-airborne, -dt*1.2, dt*1.2);
      s = { ...s, air: airborne };
    }
    gait += dt*(1-.74*s.air)/strideSeconds(4*Math.min(1,s.speed),s.speed);
    beat += dt*(1.14+3.6*Math.min(1,sin(PI*s.air)+(s.work ?? Math.max(0,s.climb))));
    const leap = sin(PI*s.air);
    mesh.position.y = .32*leap;
    mesh.rotation.set(.21*leap+.12*s.climb*s.air,0,s.bank*s.air);
    return pose(bones,t,s,s.phase === undefined ? gait : T.MathUtils.euclideanModulo(s.phase/(2*PI),1),s.phase ?? beat);
  }
  return {group,mesh,update,wingStart};
}
