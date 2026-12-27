import { identity } from './heads.ts';
import { SEED } from '../seed.ts';
import * as T from 'three/webgpu';
import { type Look, looks, Person } from './pose.ts';
import { limit, stride, wardrobe } from './gpu.ts';
import type { Ground } from './walk.ts';

export async function createPeople(scene: T.Object3D, height: Ground) {
  const { groups, palette } = await wardrobe();
  for (const { mesh } of groups) scene.add(mesh);
  const people: Person[] = [];
  const dyes: T.Color[] = [];
  function add(look: Look, x: number, z: number, yaw = 0, scale = 1, width = 1, dye = 0xffffff) {
    if (people.length === limit) throw Error('People palette full');
    const person = new Person(look, x, z, yaw, height, scale, width);
    people.push(person);
    dyes.push(new T.Color(dye));
    return person;
  }
  let frames = 0;
  const elapsed = new Float64Array(limit);
  const pending = new Uint8Array(limit);
  const frustum = new T.Frustum(), clip = new T.Matrix4(), bounds = new T.Sphere(new T.Vector3(), 2.2);
  function update(dt: number, camera: T.Camera) {
    // Only the shadow of an offscreen actor can reach the visible ground.
    // Keep the cheap silhouette there, with room for an arm and one frame of motion.
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
    );
    frames++;
    for (const { g } of groups) g.instanceCount = 0;
    for (const [i, p] of people.entries()) {
      // Avoid a terrain lookup for the far crowd. Inside the cylinder,
      // use true eye distance so an overhead pass fades like a walk.
      let distance = Math.hypot(camera.position.x - p.x, camera.position.z - p.z);
      if (distance < 30) {
        bounds.center.set(p.x, height(p.x, p.z) + p.k, p.z);
        distance = bounds.center.distanceTo(camera.position);
      }
      const far = distance >= 30 || !frustum.intersectsSphere(bounds);
      const level = far ? 2 : distance >= 9 ? 1 : 0;
      const blend = level === 2
        ? 0
        : level === 1
        ? T.MathUtils.smoothstep(distance, 24, 30)
        : T.MathUtils.smoothstep(distance, 5, 9);
      for (let j = 0; j <= (blend > 0 ? 1 : 0); j++) {
        const { g, actor, dye, identity: shape } = groups[p.id + (level + j) * looks.length];
        const colour = dyes[i], slot = g.instanceCount++;
        dye.setXYZ(slot, colour.r, colour.g, colour.b);
        shape.array.set(identity(SEED, i), slot * 4);
        actor.setXYZ(slot, i, blend, j);
      }
      elapsed[i] += dt;
      const interval = far ? 12 : distance > 8 ? 3 : 1;
      if (
        frames > 1 && pending[i] === interval && !p.moving && !p.goal && p.action === 'stand' &&
        p.yaw === p.facing && !p.seat && !p.kneel && !p.mount && (frames + i) % interval !== 0
      ) continue;
      pending[i] = interval;
      p.update(elapsed[i]);
      elapsed[i] = 0;
      for (const [j, m] of p.matrices.entries()) m.toArray(palette.array, (stride * i + j) * 16);
    }
    for (const { actor, mesh, g, dye, identity: shape } of groups) {
      mesh.visible = g.instanceCount !== 0;
      shape.needsUpdate = actor.needsUpdate = dye.needsUpdate = true;
    }
    palette.needsUpdate = true;
  }
  function dispose() {
    for (const { mesh, g } of groups) {
      scene.remove(mesh);
      g.dispose();
    }
    groups[0].mesh.material.dispose();
  }
  return { add, update, dispose };
}
export { looks };
