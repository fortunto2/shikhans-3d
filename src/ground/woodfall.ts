import * as THREE from 'three/webgpu';
import { course } from '../river/course.ts';
import { heightAt, roadDistance, coverAt } from '../valley.ts';
import { mulberry32 } from '../noise.ts';
import { SALT } from '../seed.ts';

// Append to free cylinder slots after deadfall publishes its own logs
// and twigs. The same distance fade hides changes at the window edge.
export function woodfall(group: THREE.Group, cx: number, cz: number) {
  const cylinders = group.children.filter((m): m is THREE.InstancedMesh<THREE.CylinderGeometry> =>
    m instanceof THREE.InstancedMesh && m.geometry instanceof THREE.CylinderGeometry);
  const logs = cylinders.find(m => m.geometry.parameters.radialSegments > 8);
  const sticks = cylinders.find(m => m.geometry.parameters.radialSegments <= 8);
  if (!logs || !sticks) return;
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), obj = new THREE.Object3D();
  function place(batch: THREE.InstancedMesh, x: number, y: number, z: number, dx: number, dy: number, dz: number, r: number) {
    if (batch.count >= batch.instanceMatrix.count) return;
    obj.position.set(x + dx / 2, y + dy / 2, z + dz / 2);
    dir.set(dx, dy, dz);
    obj.scale.set(r, dir.length(), r);
    obj.quaternion.setFromUnitVectors(up, dir.normalize());
    obj.updateMatrix();
    batch.setMatrixAt(batch.count++, obj.matrix);
    batch.visible = true;
  }
  // A broken stump per few hundred square metres of older forest,
  // flaring into short ribs at the ground.
  for (let i = Math.floor(cx / 12) - 5; i <= Math.floor(cx / 12) + 5; i++) {
    for (let j = Math.floor(cz / 12) - 5; j <= Math.floor(cz / 12) + 5; j++) {
      const roll = mulberry32(Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ SALT);
      if (roll() > .46) continue;
      const x = (i + roll()) * 12, z = (j + roll()) * 12;
      if (Math.hypot(cx - x, cz - z) > 50 || coverAt(x, z, 0) < 12 || roadDistance(x, z) < 2) continue;
      const y = heightAt(x, z), r = .14 + roll() * .16;
      place(logs, x, y - .1, z, roll() * .08, .34 + roll() * .36, -.04, r);
      for (let k = 0; k < 4; k++) {
        const a = k * 1.57 + roll(), dx = r * Math.cos(a) * 2, dz = r * Math.sin(a) * 2;
        place(sticks, x, y + .18, z, dx, heightAt(x + dx, z + dz) - y - .21, dz, r * .5);
      }
    }
  }
  // A retiring flood leaves broken windrows parallel to the channel.
  for (const q of course) {
    if (Math.hypot(q.x - cx, q.z - cz) > q.radius + 120) continue;
    for (const side of [-1, 1]) {
      const roll = mulberry32(Math.imul(Math.round(q.x * 8), 1103515245) ^ Math.round(q.z * 31) ^ SALT ^ side);
      const offset = side * (q.radius + 14 + roll() * 20);
      for (let k = 0; k < 21; k++) {
        const d = offset + roll() * 2, t = roll() * 14 - 7;
        const x = q.x + t * q.dx + d * q.dz, z = q.z + t * q.dz - d * q.dx;
        const len = .45 + roll() ** 2 * 2.9, skew = (roll() - .5) * .86;
        const dx = len * (q.dx + skew * q.dz), dz = len * (q.dz - skew * q.dx);
        if (Math.hypot(x - cx, z - cz) > 52 || coverAt(x, z, 0) < 5 || roadDistance(x, z) < 4) continue;
        const y = heightAt(x, z), end = heightAt(x + dx, z + dz), r = .014 + len * .018;
        if (Math.min(y, end) < q.level || Math.max(y, end) >= q.level + 3 ||
            Math.abs(heightAt(x + dx / 2, z + dz / 2) - (y + end) / 2) > r) continue;
        place(sticks, x, y + r * .63, z, dx, end - y, dz, r);
      }
    }
  }
}
