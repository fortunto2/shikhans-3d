import * as THREE from 'three/webgpu';
import { bank } from './river/course.ts';
import { touch } from './crew.ts';
import { season } from './autumn.ts';
import { mulberry32 } from './noise.ts';
import { SALT } from './seed.ts';

interface Leaf { x: number; y: number; z: number; height: number; phase: number; level: number }

/** Follow the litter window. Anchor a cycle to the tree, so a rebuild mid-gust cannot reset it. */
export function driftingLeaves() {
  const geometry = new THREE.BufferGeometry();
  // A pointed tip, rolled edges and a petiole keep the silhouette legible on flat water.
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, .007, -.067, -.018, .011, -.035, -.035, .009, -.009, -.031, .014, .017,
    -.016, .008, .033, 0, 0, .037, .019, .013, .031, .032, .009, .01,
    .03, .012, -.015, .016, .004, -.036, 0, -.006, -.01,
    -.002, 0, .032, .002, 0, .032, .008, .006, .068,
  ], 3));
  const faces = [11, 12, 13];
  for (let i = 0; i < 10; i++) faces.push(i, (i + 1) % 10, 10);
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  const material = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geometry, material, 256);
  mesh.name = 'falling leaves';
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.count = 0;
  if (touch) mesh.visible = season.value > 0; // pre.add runs before the first update
  const pose = new THREE.Object3D(), colour = new THREE.Color();
  mesh.setColorAt(0, colour);
  let live: Leaf[] = [], next: Leaf[] = [];

  function place(x: number, y: number, z: number, height: number, level: number) {
    const rand = mulberry32(SALT ^ Math.imul(Math.floor(x * 100), 22349) ^ Math.floor(z * 100));
    next.push({ x, y, z, height: height * (.48 + rand() * .34), phase: rand(), level });
  }

  function publish(cx: number, cz: number) {
    // Windrows just inside the bank. Reuse the folded blade and the same draw.
    for (let i = Math.floor(cx / 3) - 18; i <= Math.floor(cx / 3) + 18; i++) {
      for (let j = Math.floor(cz / 3) - 18; j <= Math.floor(cz / 3) + 18; j++) {
        const x = i * 3, z = j * 3;
        const edge = bank(x, z);
        if (!edge || Math.abs(edge.d) > 4) continue;
        const rand = mulberry32(SALT ^ Math.imul(i, 98443) ^ j);
        const count = 3 + Math.floor(rand() ** 3 * 16);
        for (let k = 0; k < count; k++) {
          const u = x + rand() * 3, v = z + rand() * 3;
          const b = bank(u, v);
          if (!b || b.d > -.12 || b.d < -4.5) continue;
          next.push({ x: u, z: v, y: b.level + .012, height: 0, phase: rand(), level: .85 + rand() * .75 });
        }
      }
    }
    live = next;
    next = [];
  }

  function update(cam: { x: number; z: number }, agl: number) {
    mesh.visible = season.value > 0 && agl < 32;
    if (!mesh.visible) return;
    const t = performance.now() * .001;
    let n = 0;
    for (const leaf of live) {
      const { x, y, z, height, phase, level } = leaf;
      const d2 = (x - cam.x) ** 2 + (z - cam.z) ** 2;
      // Water-level blades disappear into the reflection sooner than silhouettes against the sky.
      const radius2 = height ? 324 : 144;
      if (d2 >= radius2) continue;
      const gust = Math.sin(t * 1.4 + x * .09 + z * .06);
      const angle = t * 3.7 + phase * 50;
      let fade = Math.min(1, (radius2 - d2) * 2.4 / radius2, (32 - agl) / 8);
      if (height > 0) {
        // A travelling gust shakes neighbours loose within a few seconds of one another.
        const cycle = t / 14 - x * .012 - z * .007 + phase * .32;
        const f = (cycle - Math.floor(cycle)) / (.38 + phase * .24);
        if (f >= 1) continue;
        fade = Math.min(fade, Math.min(f, 1 - f) * 12);
        pose.position.set(x + phase * 3 - 1.5 + f * (2 + gust) + .23 * Math.sin(angle),
          y + .25 + height * (1 - f) + .09 * Math.cos(angle),
          z + Math.cos(phase * 17) + .3 * Math.sin(angle * .7));
        pose.rotation.set(.85 * Math.sin(angle), angle * .6, angle + gust);
      } else {
        pose.position.set(x + .04 * Math.sin(t + phase), y, z + .06 * Math.sin(.75 * t + phase));
        pose.rotation.set(.06 * Math.cos(angle), phase * 33 + gust * .19, .08 * Math.sin(angle));
      }
      pose.scale.setScalar(fade * season.value * (height ? .68 + phase * .65 : 1 + phase * .47));
      pose.updateMatrix();
      mesh.setMatrixAt(n, pose.matrix);
      mesh.setColorAt(n++, colour.setRGB(.64, Math.max(.09, .69 - level * .32), .035));
      if (n === mesh.instanceMatrix.count) break;
    }
    mesh.count = n;
    if (!n) return;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }
  return { mesh, place, publish, update };
}

