import { woodFloor } from '../ground/wood-floor.ts';
import * as THREE from 'three/webgpu';
import { heightAt, roadDistance } from '../valley.ts';
import { positionLocal, smoothstep, vec2, vec3, uv } from 'three/tsl';
import { curve, detailPos } from '../planet.ts';
import { noiseAt } from '../noise-map.ts';
import { SALT } from '../seed.ts';

// Use the litter buckets so placement follows actual trees. Fill a staging array
// while the map is being sliced, then publish everything together.
export function deadfall() {
  const group = new THREE.Group(), up = new THREE.Vector3(0, 1, 0);
  group.name = 'deadfall';
  const material = new THREE.MeshLambertNodeMaterial({ vertexColors: true });
  // Instances are already in world space here. Sink them before the
  // litter window advances (53 m radius minus 32 m travel and log length).
  material.positionNode = curve(positionLocal.sub(vec3(0,
    smoothstep(10, 15, positionLocal.sub(detailPos).length().sub(woodFloor)).mul(0.78), 0)));
  // The log UV follows the trunk even on a slope. Fine fissures run
  // with the grain but patches of missing bark cut across them.
  const bark = new THREE.MeshLambertNodeMaterial({ vertexColors: true });
  bark.positionNode = material.positionNode;
  const strip = uv().mul(vec2(54, 24));
  const flake = noiseAt(uv().mul(vec2(13, 49)));
  const groove = noiseAt(strip.add(flake.mul(0.68)));
  const grit = noiseAt(uv().mul(vec2(123, 240)));
  const light = smoothstep(-0.42, -0.04, groove.add(grit.mul(0.3))).mul(0.64).add(0.28);
  bark.colorNode = vec3(1, 1.05, 1.14).mul(light).mul(flake.mul(0.51).add(grit.mul(0.42)).add(0.98));
  let state = SALT;
  const roll = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  function batch(geo: THREE.BufferGeometry, capacity: number, wood = false, small = false) {
    const pos = geo.getAttribute('position'), colors = [];
    const normal = geo.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i);
      const ridge = Math.cos(Math.atan2(z, x) * 11 + y * 2);
      // Equal seam and cap vertices need identical displacement or the
      // split end opens into a crack. Leave cones and moss irregular.
      const split = Math.sin(x * 32 + z * 49 + y * 19);
      const r = 1 + ridge * 0.044 + (wood ? split * 0.057 : roll() * 0.08);
      pos.setXYZ(i, x * r, wood ? y + split * y ** 4 * 0.26 : y, z * r);
      if (small) {
        // A stepped profile catches light between scales or beneath the cap.
        const shade = 0.69 + roll() * 0.31 + ridge * 0.17;
        const cap = y > 0.62;
        const tint = geo.userData.cone ? [0.21, 0.101, 0.039] : cap ? [0.52, 0.155, 0.043] : [0.63, 0.52, 0.38];
        colors.push(...tint.map(c => c * shade));
        continue;
      }
      // The break shows the paler heartwood. On the underside little
      // ambient light reaches the bark between the log and the ground.
      const end = wood && Math.abs(normal.getY(i)) > 0.99;
      const moss = !wood || (z > 0.3 && Math.sin(y * 27 + x * 3) > roll() - 0.6);
      const col = end ? [0.36, 0.228, 0.127] : moss ? [0.083, 0.14, 0.031] : [0.18, 0.114, 0.076];
      const light = (0.64 + roll() * 0.48 + ridge * 0.29) * (wood ? 0.72 + Math.min(0.3, z * 0.53) : 0.65 + y * 0.42);
      colors.push(...col.map(c => c * light));
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.InstancedMesh(geo, wood ? bark : material, capacity);
    mesh.count = 0;
    mesh.receiveShadow = true;
    group.add(mesh);
    const data = new Float32Array(capacity * 16);
    let n = 0;
    return {
      put(obj: THREE.Object3D) {
        if (n >= capacity) return;
        obj.updateMatrix();
        obj.matrix.toArray(data, 16 * n++);
      },
      publish() {
        mesh.count = n;
        mesh.visible = n > 0;
        mesh.instanceMatrix.array.set(data.subarray(0, n * 16));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.boundingSphere = null;
        n = 0;
      },
    };
  }
  const logs = batch(new THREE.CylinderGeometry(0.73, 1, 1, 36, 14), 128, true);
  const sticks = batch(new THREE.CylinderGeometry(0.4, 1, 1, 5), 1024, true);
  const pads = batch(new THREE.IcosahedronGeometry(1, 1), 2048);
  const profile = (p: number[][]) => new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), 9);
  const caps = batch(profile([[0.13, 0], [0.08, 0.47], [0.5, 0.61], [0.41, 0.82], [0.21, 0.96], [0, 1]]), 128, false, true);
  const cone = profile([[0, 0], [0.27, 0.12], [0.16, 0.16], [0.31, 0.3], [0.15, 0.34],
    [0.28, 0.5], [0.14, 0.56], [0.24, 0.72], [0.12, 0.73], [0.16, 0.88], [0, 1]]);
  cone.userData.cone = true;
  const cones = batch(cone, 512, false, true);
  const obj = new THREE.Object3D(), dir = new THREE.Vector3();
  function place(x: number, z: number, scale: number) {
    state = Math.imul(Math.round(x * 100), 73856093) ^ Math.imul(Math.round(z * 100), 19349663) ^ SALT;
    roll();
    const turn = roll() * Math.PI * 2;
    for (let i = 0; i < 3; i++) {
      const a = turn + i * 1.9, r = scale * (0.14 + roll() * 0.27);
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      obj.position.set(px, heightAt(px, pz) - 0.018, pz);
      obj.rotation.set(0, a, 0);
      obj.scale.set(r, r * 0.27, r * 0.75);
      pads.put(obj);
    }
    const large = roll() < 0.105;
    const len = large ? 2.4 + roll() * 2.4 : 0.44 + roll() * 0.85;
    const radius = large ? 0.105 + roll() * 0.12 : 0.012 + roll() * 0.017;
    const dx = Math.cos(turn), dz = Math.sin(turn);
    const px = x + dx * 0.58, pz = z + dz * 0.58;
    const mx = px + dx * len / 2, mz = pz + dz * len / 2;
    const h = heightAt(px, pz), end = heightAt(px + dx * len, pz + dz * len);
    if (!large && roll() < 0.48) {
      const mushroom = roll() < 0.16;
      const size = 0.075 + roll() * 0.075;
      obj.scale.setScalar(size);
      obj.position.set(px, h + size * (mushroom ? -0.1 : 0.17), pz);
      obj.rotation.set(mushroom ? 0.08 : 1.49, turn, 0, 'YXZ');
      (mushroom ? caps : cones).put(obj);
    }
    if (Math.abs(heightAt(mx, mz) - (h + end) / 2) > radius || roadDistance(mx, mz) < len / 2) return;
    dir.set(dx * len, end - h, dz * len);
    obj.position.set(mx, (h + end) / 2 + radius * 0.59, mz);
    obj.scale.set(radius, dir.length(), radius);
    obj.quaternion.setFromUnitVectors(up, dir.normalize());
    // Roll each trunk so the mossy side of its profile faces the sky.
    obj.rotateY(Math.atan2(-dir.x, -dir.z));
    (large ? logs : sticks).put(obj);
    if (!large) return;

    // Broken limbs start inside the heartwood. Their bases stay
    // attached even on a slope and on the narrow end of the trunk.
    for (let j = 0; j < 3; j++) {
      const t = (j + 0.25 + roll() * 0.52) / 3;
      const x1 = px + dx * len * t, z1 = pz + dz * len * t;
      const y1 = h + (end - h) * t + radius * 0.59;
      const side = roll() > 0.5 ? 1 : -1;
      const length = radius * (1.23 + roll() * 1.34);
      dir.set(dx * 0.43 - side * dz, roll() * 1.35 + 0.16, dz * 0.43 + side * dx).normalize();
      obj.position.set(x1, y1, z1).addScaledVector(dir, length / 2);
      obj.quaternion.setFromUnitVectors(up, dir);
      obj.scale.set(radius * 0.37, length, radius * 0.37);
      sticks.put(obj);

      const x2 = x1 + side * dz * radius * 0.75, z2 = z1 - side * dx * radius * 0.75;
      obj.position.set(x2, heightAt(x2, z2) - 0.013, z2);
      obj.rotation.set(0, -turn, 0);
      obj.scale.set(radius * 2.46, radius * 0.41, radius * 0.77);
      pads.put(obj);
    }
  }
  return { group, place, publish() { logs.publish(); pads.publish(); sticks.publish(); caps.publish(); cones.publish(); } };
}
