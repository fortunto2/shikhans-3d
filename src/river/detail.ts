import * as THREE from 'three/webgpu';
import { bank, course } from './course.ts';
import { heightAt } from '../valley.ts';
import { mulberry32 } from '../noise.ts';
import { SALT } from '../seed.ts';
import { curve } from '../planet.ts';
import { noiseAt } from '../noise-map.ts';
import { uv, vec3, positionWorld, positionLocal } from 'three/tsl';

// Static reaches, generated only by a visitor close enough to distinguish the gravel.
export function debris() {
  const group = new THREE.Group();
  const material = new THREE.MeshLambertNodeMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const q = positionWorld.xz.add(positionWorld.y.mul(.47));
  const grain = noiseAt(q.mul(87)).add(noiseAt(positionWorld.zy.add(positionWorld.x.mul(.28)).mul(24)).mul(.76)), bark = noiseAt(uv().add(grain.mul(.11)));
  material.colorNode = vec3(grain.mul(.47).add(noiseAt(q.mul(7)).mul(.33)).add(.92).add(bark.mul(uv().x.clamp()).mul(.49)));
  material.positionNode = curve(positionLocal);
  const east = course.reduce((max, a) => Math.max(max, a.x + a.radius + 80), -Infinity);
  const reaches = new Map<number, THREE.Mesh>();
  return {
    group, update(eye: THREE.Vector3) {
      for (const [i, m] of reaches) {
        const a = course[i];
        if ((a.x - eye.x) ** 2 + (a.z - eye.z) ** 2 + (eye.y - a.level) ** 2 > Math.max(185, a.radius + 100) ** 2) {
          group.remove(m); m.geometry.dispose(); reaches.delete(i);
        }
      }
      if (eye.x > east || eye.y > 180) return;
      course.forEach((a, i) => {
        if (!i || reaches.has(i) || (a.x - eye.x) ** 2 + (a.z - eye.z) ** 2 + (eye.y - a.level) ** 2 > (a.radius + 80) ** 2) return;
        const m = new THREE.Mesh(reach(i), material);
        m.receiveShadow = true;
        group.add(m); reaches.set(i, m);
      });
    }
  };
}

function primitives(a: typeof course[number], rand: () => number) {
  const fibres: number[] = [], pos: number[] = [], rgb: number[] = [], index: number[] = [];
  const vertex = (x: number, y: number, z: number, c: number, k: number, u = 0, v = 0) => {
    fibres.push(u, v);
    pos.push(x, y, z);
    rgb.push((c >> 16) * k / 255, ((c >> 8) & 255) * k / 255, (c & 255) * k / 255);
  };
  // Thin, broken wake on the downstream shoulder. Only place one if the
  // obstacle actually crosses the water plane. The inside remains clear.
  function wake(x: number, y: number, z: number, r: number) {
    for (const side of [-1, 1]) {
      const length = r * (1 + rand() * 3.5);
      for (let j = 0; j < 7; j++) {
        if (rand() < .28) continue;
        const base = pos.length / 3;
        for (const f of [j / 7, (j + .92) / 7]) {
          const across = side * r * (1.06 - .28 * f + .13 * Math.sin(5 * f));
          for (const width of [0, .012 * (1 - f) + .004]) {
            vertex(x + a.dx * length * f - a.dz * (across + width), y + .018, z + a.dz * length * f + a.dx * (across + width), 0xc9c7ad, .92);
          }
        }
        index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }
  }
  function block(x: number, y: number, z: number, r: number, h: number, c: number) {
    const start = pos.length / 3, phase = rand() * 6;
    for (let j = 0; j < 6; j++) {
      const angle = phase + j * Math.PI / 3, size = r * (.7 + rand() * .5), dx = size * Math.cos(angle), dz = size * Math.sin(angle);
      vertex(x + dx, y - h * .35, z + dz, c, .42);
      vertex(x + dx * .72, y + h * (.48 + rand() * .4), z + dz * .74, c, .9 + rand() * .24);
      const m = start + 2 * j, n = start + (2 * j + 2) % 12;
      index.push(m, m + 1, n, n, m + 1, n + 1);
    }
    // Close the underside where a clod hangs over the water.
    for (let j = 1; j < 5; j++) index.push(start, start + j * 2, start + j * 2 + 2);
    vertex(x, y + h, z, c, 1.13);
    for (let j = 0; j < 6; j++) index.push(start + 12, start + (2 * j + 3) % 12, start + 2 * j + 1);
  }
  // A tapered cylinder oriented along a branch or exposed root.
  function stick(x: number, y: number, z: number, dx: number, dy: number, dz: number, r: number, c: number, taper = .62) {
    const axis = new THREE.Vector3(dx, dy, dz).normalize();
    const u = new THREE.Vector3(1, 0, 0);
    if (Math.abs(axis.x) > .9) u.set(0, 0, 1);
    u.cross(axis).normalize();
    const v = new THREE.Vector3().crossVectors(axis, u);
    const base = pos.length / 3;
    for (let k = 0; k < 5; k++) {
      const angle = k * 2 * Math.PI / 5;
      const p = u.clone().multiplyScalar(Math.cos(angle) * r).addScaledVector(v, Math.sin(angle) * r);
      vertex(x + p.x, y + p.y, z + p.z, c, .62 + .36 * rand());
      vertex(x + dx + p.x * taper, y + dy + p.y * taper, z + dz + p.z * taper, c, 1);
      const m = base + 2 * k, n = base + (2 * k + 2) % 10;
      index.push(m, n, m + 1, n, n + 1, m + 1);
    }
    for (let k = 1; k < 4; k++) index.push(base, base + 2 * k + 2, base + 2 * k, base + 1, base + 2 * k + 1, base + 2 * k + 3);
  }
  return { fibres, pos, rgb, index, vertex, wake, block, stick };
}

// Young willow whips on the dry shoulder, in place of some sedge fans.
function shoot(mesh: ReturnType<typeof primitives>, rand: () => number, x: number, y: number, z: number) {
  const { vertex, pos, index, stick } = mesh;
  const h = .42 + rand() * .65, dx = rand() * .45 - .22, dz = rand() * .45 - .22;
  stick(x, y - .08, z, dx, h, dz, .013, 0x52412a, .18);
  for (let l = 0; l < 10; l++) {
    const f = .31 + l * .062, a = l * 2.4 + x, u = Math.cos(a), v = Math.sin(a);
    const b = pos.length / 3, c = l % 3 ? 0x49591b : 0x748039;
    const px = x + dx * f, py = y - .08 + h * f, pz = z + dz * f;
    vertex(px, py, pz, c, .42);
    for (const w of [-.019, .019]) vertex(px + u * .069 + v * w, py + .059 + w * .35, pz + v * .069 - u * w, c, .82);
    vertex(px + u * .15, py + .02 + rand() * .08, pz + v * .15, c, 1.12);
    index.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
  }
}

function reach(i: number) {
  const a = course[i - 1], b = course[i], rand = mulberry32(SALT ^ Math.imul(i, 139873));
  const mesh = primitives(a, rand);
  const { fibres, pos, rgb, index, vertex, wake, block, stick } = mesh;
  for (const side of [-1, 1]) populate(side);
  function populate(side: number) {
    function site(t: number, d: number) {
      const nx = -a.dz * side, nz = a.dx * side;
      let x = a.x + (b.x - a.x) * t + nx * (a.radius + d), z = a.z + (b.z - a.z) * t + nz * (a.radius + d);
      for (let j = 0; j < 2; j++) {
        const delta = d - (bank(x, z)?.d ?? d);
        x += nx * delta; z += nz * delta;
      }
      return { x, z, y: heightAt(x, z), nx, nz, cut: bank(x, z)?.cut ?? 0 };
    }
    // Colonies nest below the root mat, above flood level. A recessed dark opening
    // with a light lower lip follows the slope of the actual carved surface.
    for (let j = 0; j < 44; j++) {
      const t = rand(), s = site(t, 1.61);
      if (s.cut < .54) continue;
      const { x, y, z, nx, nz } = s, length = .29 + rand() ** 2 * 1.08;
      // A torn lip hides the root attachment. Reuse the blade budget for sod.
      const sod = .15 + rand() * .22;
      block(x - nx * .072, y - .124, z - nz * .072, sod, .15 + rand() * .069, 0x29200e);
      const ux = -nx * .38 + a.dx * (rand() - .5) * .16, uz = -nz * .38 + a.dz * (rand() - .5) * .16;
      const r = .006 + rand() ** 2 * .022;
      stick(x, y - .04, z, ux, -.12, uz, r, 0x281706);
      const drift = (rand() - .5) * .18;
      stick(x + ux, y - .16, z + uz, -nx * length * .39 + drift * a.dx, -length * .61, -nz * length * .39 + drift * a.dz, r * .72, 0x211605, .52);
      stick(x + ux - nx * length * .39 + drift * a.dx, y - .16 - length * .61, z + uz - nz * length * .39 + drift * a.dz,
        -nx * length * .15 - drift * a.dx, -length * .39, -nz * length * .15 - drift * a.dz, r * .38, 0x271606, .08);
      // Torn sod: thin arched leaves and fine dangling rootlets, not upright cones.
      for (let k = 0; k < 10; k++) {
        const v = rand() - .5, reach = .19 + rand() * .37;
        const rise = .04 + rand() * .12, hang = rand() * rand() * .72;
        const start = pos.length / 3, tone = rand() < .28 ? 0x897039 : 0x59691e;
        for (let l = 0; l <= 3; l++) {
          const f = l / 3, width = (.021 - f * .02), out = reach * (f * 1.12);
          const h = y - .022 + Math.sin(f * 2.6) * rise - f * f * hang;
          for (const u of [-width, width]) {
            const along = v * (.21 + .46 * f) + u;
            vertex(x - nx * out + a.dx * along, h, z - nz * out + a.dz * along, tone, .38 + f * .63);
          }
          const m = start + 2 * l;
          if (l) index.push(m - 2, m - 1, m, m, m - 1, m + 1);
        }
      }
      if (s.cut < .9 || Math.sin(i * .7 + t * 7) < .26) continue;
      const o = site(t, .94 + rand() * .38);
      const start = pos.length / 3;
      vertex(o.x - nx * .044, o.y, o.z - nz * .044, 0x030201, 1);
      for (let k = 0; k < 9; k++) {
        const q = k * Math.PI * 2 / 9, w = Math.cos(q) * .085, h = Math.sin(q) * .058;
        vertex(o.x + a.dx * w + nx * (h * .44 - .038), o.y + h, o.z + a.dz * w + nz * (h * .44 - .038), 0x110902, k > 4 ? .85 : .32);
        index.push(start, start + k + 1, start + 1 + (k + 1) % 9);
      }
    }
    reeds();
    function reeds() {
      // Sheltered strips only. Sedge fans and emergent reed panicles share a rhizome.
      for (let j = 0; j < 4; j++) {
        const t = rand();
        if (site(t, 0).cut > .45 || Math.sin(i * .93 + t * 3) < .12) continue;
        for (let k = 0; k < 23; k++) {
          const s = site(Math.min(1, t + rand() * .116), rand() ** 2 * 1.65 - .48);
          if (k % 5 === 0 && s.y > a.level + .045) {
            const shoulder = site(Math.min(1, t + k * .005), 1.6 + (k * .89) % 2.7);
            shoot(mesh, rand, shoulder.x, shoulder.y, shoulder.z);
            continue;
          }
          const h = .28 + rand() * .59;
          for (let l = 0; l < 10; l++) {
            const angle = rand() * Math.PI * 2, dx = Math.cos(angle), dz = Math.sin(angle);
            const w = .009 + rand() * .015, len = h * (.53 + .55 * rand()), bend = rand() * .42;
            const b = pos.length / 3, c = rand() < .17 ? 0x877036 : 0x626722;
            for (const f of [0, .54, 1]) {
              const r = .018 + f * f * bend, x = s.x + r * dx, z = s.z + r * dz;
              const y = s.y + f * len - .065 - f ** 3 * bend * .5;
              for (const sign of [-1, 1]) {
                if (f === 1 && sign === 1) break;
                vertex(x + dz * w * sign * (1 - f * f), y, z - dx * w * sign * (1 - f * f), c, .07 + f * .81);
              }
            }
            index.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4);
          }
          if (k % 4 === 0) {
            stick(s.x, s.y - .04, s.z, .08, h * 1.4, .03, .008, 0x68632a);
            stick(s.x + .08, s.y + h * 1.4 - .04, s.z + .03, .012, .14, .004, .019, 0x462812);
          }
        }
      }
    }
    driftwood();
    function driftwood() {
      for (let j = 0; j < 11; j++) {
        const t = rand(), s = site(t, -.16 + rand() ** 2 * 3.6);
        if (s.cut > .5) continue;
        const length = .4 + rand() ** 3 * 3, r = .012 + length * .024;
        const skew = (rand() - .5) * .58, dx = (a.dx + s.nx * skew) * length, dz = (a.dz + s.nz * skew) * length;
        const dy = heightAt(s.x + dx, s.z + dz) - s.y;
        if (s.y < a.level && s.y + r > a.level) wake(s.x, a.level, s.z, r);
        // Split ends, eroded bark ribs and a crooked spine. The fibre direction follows
        // the centreline, even where the log has bent.
        const root = pos.length / 3, tone = rand() < .35 ? 0x422e1c : 0x281a0f;
        const curve = (rand() - .5) * 3.8, knots = rand() * 5 + 3;
        const fade = .28 + rand() * .36, rib = rand() * 5;
        const point = (f: number) => {
          const bend = (Math.sin(f * knots) * curve + Math.sin(f * 12 + rib) * .42) * r;
          return { x: s.x + dx * f + s.nx * bend, y: s.y + dy * f + r * (.49 + .36 * Math.sin(f * 8)), z: s.z + dz * f + s.nz * bend };
        };
        for (let k = 0; k <= 9; k++) {
          for (let l = 0; l < 10; l++) {
            const phase = l * Math.PI / 5, f = k / 9 + (k === 9 || k === 0 ? Math.sin(l * 13 + rib) * .029 : 0);
            const p = point(f), size = r * (1 - fade * f) * (.95 + .17 * Math.sin(k + l) + .21 * Math.sin(l * 7 + rib) + .23 * Math.cos(f * 16 + rib));
            const w = Math.cos(phase) * size;
            vertex(p.x + s.nx * w, p.y + Math.sin(phase) * size, p.z + s.nz * w, tone, .83 + Math.sin(rib + l * 4) * .21 + Math.sin(phase) * .36, 1 + f * length * 2.8, l * size * 58);
            if (!k) continue;
            const m = root + k * 10 + l, n = root + k * 10 + (l + 1) % 10;
            index.push(m - 10, n - 10, m, m, n - 10, n);
          }
        }
        for (let l = 1; l < 9; l++) index.push(root, root + l, root + l + 1, root + 90, root + 91 + l, root + 90 + l);
        for (let l = 0; l < 3; l++) {
          const f = rand() * .8;
          const p = point(f);
          stick(p.x, p.y, p.z, dx * (.08 + .06 * l) + s.nx * r * 5 * (l - 1), r * (1 + 3 * rand()), dz * (.08 + .06 * l) + s.nz * r * 5 * (l - 1), r * .48, 0x362519, .33);
        }
      }
    }
    for (let j = 0; j < 175; j++) {
      const t = rand(), bar = site(t, 0).cut < .52;
      const d = bar ? (j % 3 === 0 ? rand() * 8 : .75 + Math.sin(13 * t) * .58 + rand() * 1.7) - .45 : rand() * .94 - .36;
      const { x, y, z } = site(t, d);
      const r = bar ? .015 + rand() ** 3 * (.038 + .099 * Math.max(0, 1 - Math.abs(d - 1.2 - Math.sin(t * 13) * .58) * .63)) : .055 + rand() ** 6 * .32;
      if (r > .14 && y < a.level && y + r * .7 > a.level && rand() < .3) wake(x, a.level, z, r);
      block(x, y, z, r, r * (bar ? .57 : .87), bar ? [0x564536, 0x37312b, 0x231f1b, 0x73675b][j % 4] : 0x311d10);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(fibres, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

