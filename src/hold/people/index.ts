import * as T from 'three/webgpu';
import { type Look, looks, Person } from './pose.ts';
import { limit, stride, wardrobe } from './gpu.ts';
import type { Ground } from '../../people/walk.ts';

export async function createPeople(scene: T.Object3D, height: Ground, hold = false) {
  const { groups, palette } = await wardrobe(hold);
  for (const { mesh } of groups) scene.add(mesh);
  const people: Person[] = [];
  const dyes: T.Color[] = [];
  function add(look: Look, x: number, z: number, yaw = 0, scale = 1, width = 1, dye = 0xffffff) {
    if (people.length === limit) throw Error('People palette full');
    const person = new Person(look, x, z, yaw, height, scale, width);
    person.riderCut=hold;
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
      if (p.hidden) continue;
      const distance = Math.hypot(camera.position.x - p.x, camera.position.z - p.z);
      if (distance <= 27) bounds.center.set(p.x, height(p.x, p.z) + 1, p.z);
      const far = distance > 27 || !frustum.intersectsSphere(bounds);
      const { g, actor, dye } = groups[p.id + (far ? 7 : 0)];
      const colour = dyes[i];
      dye.setXYZ(g.instanceCount, colour.r, colour.g, colour.b);
      actor.setX(g.instanceCount++, i);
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
    for (const { actor, mesh, g, dye } of groups) {
      mesh.visible = g.instanceCount !== 0;
      actor.needsUpdate = dye.needsUpdate = true;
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
