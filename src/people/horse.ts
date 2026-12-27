import { gripCentre } from './curl.ts';
import * as T from 'three/webgpu';
// @ts-expect-error The existing procedural horse is plain JavaScript.
import { mount } from '../ride/mount.js';
// @ts-expect-error The loft builder is shared with the existing ride.
import { personParts } from '../ride/person.js';
import type { Person } from './pose.ts';
export function horse(scene: T.Object3D, rider: Person) {
  const parts = personParts(T, null, true);
  const { body, neck, skull, ears, tail, legs } = mount(T, parts, true, 1);
  const straps = [-1, 1].map((s) => {
    const strap = parts.bone();
    parts.rod(0x513423, [0, 0, 0], [0, 1, 0], .008);
    return { s, strap, grip: gripCentre(s) };
  });
  const deform = parts.batch(true);
  const group: T.Group = parts.group;
  scene.add(group);
  const tmp = new T.Vector3();
  return (t: number) => {
    const phase = t * .76, walking = rider.action === 'ride', beat = walking ? Math.sin(phase * Math.PI * 4) : 0;
    const { x, z, yaw, h } = rider;
    group.position.set(x, h(x, z), z);
    group.rotation.y = yaw + Math.PI;
    body.position.y = .043 * beat;
    neck.position.set(0, 1.191 + body.position.y, -.557);
    neck.rotation.x = .093 * beat;
    skull.position.set(0, .49, -.316).applyQuaternion(neck.quaternion).add(neck.position);
    skull.rotation.x = .132 * beat;
    for (const [i, e] of ears.entries()) {
      e.position.set(i ? .079 : -.079, .084, -.042).applyQuaternion(skull.quaternion).add(skull.position);
      e.rotation.z = i ? -.26 : .26;
    }
    tmp.set(0, 1.31 + body.position.y, .771);
    for (const [i, b] of tail.entries()) {
      b.position.copy(tmp);
      b.rotation.set(i ? -.16 : -.67, 0, .15 * Math.sin(4 * t - i));
      tmp.set(0, -.287, 0).applyQuaternion(b.quaternion).add(b.position);
    }
    for (const [i, l] of legs.entries()) {
      const { A, B, C, D, front, r, foot } = l;
      const u = (phase + 1 - i / 4) % 1, v = Math.max(0, (u - .65) / .35), lift = walking ? Math.sin(Math.PI * v) ** 2 : 0;
      const travel = walking ? (u <= .65 ? u - .325 : .325 * Math.cos(Math.PI * v)) * 1.32 : 0;
      foot.position.set(.185 * r, 0, (front ? -.554 : .55) + travel);
      tmp.copy(foot.position).applyQuaternion(group.quaternion).add(group.position);
      foot.position.y = h(tmp.x, tmp.z) - group.position.y + .18 * lift;
      A.set(r * .19, 1.075 + body.position.y, front ? -.548 : .518);
      D.copy(foot.position).add(new T.Vector3(0, .167, .054));
      C.lerpVectors(D, A, .34);
      C.z += front ? -.026 - .265 * lift : .124 + .116 * lift;
      B.lerpVectors(A, C, .48);
      B.z += front ? .123 + .093 * lift : -.181 - .092 * lift;
      parts.segment(l.upper, A, B, 1);
      parts.segment(l.lower, B, C, 1);
      parts.segment(l.cannon, C, D, 1);
      tmp.copy(foot.position);
      tmp.y += .084;
      parts.segment(l.pastern, D, tmp, 1);
    }
    group.updateMatrixWorld();
    for (const { s, strap, grip } of straps) {
      tmp.copy(grip).applyMatrix4(rider.matrices[s < 0 ? 18 : 19]);
      group.worldToLocal(tmp);
      const bit = new T.Vector3(-s * .106, -.23, -.272).applyQuaternion(skull.quaternion).add(skull.position);
      parts.segment(strap, bit, rider.mount > .78 ? tmp : new T.Vector3(-s * .115, 1.423, -.225), 1);
    }
    deform();
  };
}
