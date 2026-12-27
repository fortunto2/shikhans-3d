import { screeAt } from '../years/skin.ts';
import { revision, active } from '../years/index.ts';
import { centre } from '../survey.ts';
import { ribAt } from './ribs.ts';
// Rock that stands out of the hill: scattered outcrops, fallen blocks and slabs, chips at the feet. Twelve bodies of our own
// cut from planes, planted in cells of a grid round the viewer from each cell's own seed, so
// the same stone is always in the same place; the shader is the ground's rock, laid by world position: a stone is of the rock it stands on.
import * as THREE from 'three/webgpu';
import { Fn, If, attribute, cameraViewMatrix, cross, float, min, positionGeometry, positionWorld, smoothstep, varying, vec3, vec4 } from 'three/tsl';
import type { Float, Vec3, Vec4 } from '../types.ts';
import { ledge, ledgeShare } from './ledges.ts';
import { groundNode, normalNode, steepness, reliefNode } from '../ground-map.ts';
import { fracture } from './fracture.ts';
import { noiseAt } from '../noise-map.ts';
import { mulberry32 } from '../noise.ts';
import { DETAIL, reliefVersion, maskVersion, masksChanged, fineWeight, heightAt, kindAt, roadDistance, STRIP_REACH as HILL_HALF } from '../valley.ts';
import { asReceivedShadow } from '../nanite-lib/three-gaps.ts';
import { detailPos } from '../planet.ts';
import { inQuarry } from './quarry.ts';
import { SALT } from '../seed.ts';
import { closeVars, layClose, sunward, CLOSE } from './close-stone.ts';
import { bareRock } from './stone.ts';
import { touch } from '../crew.ts';

const shakh = centre('shakhtau'), kush = centre('kushtau');
const PHONE = touch, MANY = Number(new URLSearchParams(location.search).get('stones') ?? 1);
const BODIES = Array.from({ length: PHONE ? 12 : 24 }, (_, i) => fracture(i % 12, i >= 12));
const BLOCKS = [0, 1, 2, 3, 4], SLABS = [5, 6, 7], OUTCROPS = [9, 8, 11, 10];

/** One size of stones: a grid of `step` m, seen to `reach` m, planted again when the viewer has gone `every` m. */
interface Tier { step: number; reach: number; every: number; salt: number; bodies: number[]; size: [number, number]; rock: number; scree: number; turf: number; sink: number; large: boolean }
const TIERS: Tier[] = [
  { step: 5.1, reach: PHONE ? 100 : 138, every: 16, salt: 11, bodies: OUTCROPS, size: [0.8, 2.9], rock: 0.33, scree: 0.03, turf: 0.004, sink: 0.12, large: true },
  { step: 2.8, reach: PHONE ? 38 : 68, every: 5, salt: 23, bodies: [...BLOCKS, ...SLABS], size: [0.6, 1.5], rock: 0.2, scree: 0.42, turf: 0.008, sink: 0.05, large: false },
  { step: 0.75, reach: PHONE ? 11 : 20, every: 2, salt: 37, bodies: [0, 1, 2, 5], size: [0.18, 0.72], rock: 0.18, scree: 0.68, turf: 0.004, sink: 0.02, large: false },
  { step: 0.19, reach: PHONE ? 4 : 8, every: 1, salt: 61, bodies: [0, 2, 3], size: [0.03, 0.18], rock: 0.05, scree: 0.58, turf: 0.001, sink: 0.04, large: false },
];
// A fixed set for the entire Toratau foot. The near tiers cannot show
// blocks from across the valley and should not scan a kilometre per move.
const tora = centre('toratau');
const FOOT: Tier = { step: 9, reach: PHONE ? 450 : 970, every: 40, salt: 97, bodies: BLOCKS,
  size: [.4, 1.7], rock: 0, scree: 0, turf: .42, sink: .035, large: true };
const ROOM = PHONE ? 560 : 1150;

interface Stone { base:number; x: number; y: number; z: number; scale: number; q: THREE.Quaternion; soil: number; tall: number; deep: number; body: number; reach: number; r: number; top: number }

const UP = new THREE.Vector3(0, 1, 0);
/** How a body is stretched, upwards and across: slabs, lumps, cubes and standing shards by their share. With one scale for all three sides and
 * the long side always level, a hillside was one flat stone a hundred times (Rustam, 26 Dec 2026). */
export function proportions(rnd: () => number, large: boolean): { tall: number; deep: number; roll: number } {
  const kind = rnd(), a = rnd(), b = rnd(), c = rnd() - 0.5;
  if (!large) return { tall: 0.75 + a * 0.8, deep: 0.75 + b * 0.6, roll: c * 0.5 };
  if (kind < 0.2) return { tall: 0.42 + a * 0.3, deep: 1.1 + b * 0.75, roll: c * 0.5 }; // a slab, about as the bed lies
  if (kind < 0.5) return { tall: 1.05 + a * 0.5, deep: 0.95 + b * 0.5, roll: c * 1.5 };
  if (kind < 0.8) return { tall: 1.5 + a * 0.7, deep: 1.05 + b * 0.45, roll: c * 1.2 }; // a cube
  return { tall: 1.1 + a * 0.6, deep: 0.55 + b * 0.35, roll: (c < 0 ? -1 : 1) * (0.55 + a * 0.75) }; // a shard on its end
}
const corner = new THREE.Vector3();
/** The stone of cell (i, j) of a tier's grid, if it has one. */
function stoneIn(t: Tier, i: number, j: number): Stone | null {
  const rnd = mulberry32((Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(t.salt, 83492791) ^ SALT) >>> 0);
  const x = (i + rnd()) * t.step + (t === FOOT ? tora.x : 0);
  const z = (j + rnd()) * t.step + (t === FOOT ? tora.z : 0), dice = rnd();
  if (Math.max(Math.abs(x), Math.abs(z)) > HILL_HALF - 20) return null;
  // Reject impossible cells before the terrain probes, especially for chips.
  if (dice > MANY * (Math.max(t.rock, t.scree, t.turf) + (t.large ? 0 : 0.32))) return null;
  const kind = kindAt(x, z), e = 0.8, gx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e), gz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e), steep = Math.hypot(gx, gz);
  // Loose spoil settles on benches and at the foot, never on the blast wall.
  if (steep > (t.large && !inQuarry(x, z) ? 2.4 : 0.78)) return null;
  // A trail of blocks continues down the local gradient from a source
  // outcrop. The old traced runs modulate the density, never the boundary.
  if (t === FOOT) {
    if (kind !== 0 || steep < .055 || steep > .65) return null;
    let trail = 0;
    for (let d = 10; d <= 150; d += 10) {
      const above = kindAt(x + d * gx / steep, z + d * gz / steep);
      if (above === 1 || above === 2) {
        trail = (1 - d / 166) * (.39 + .61 * (1 - ribAt(x - tora.x, z - tora.z, SALT)));
        break;
      }
    }
    if (dice > trail * t.turf * MANY) return null;
  } else {
    const bare = .8 + .2 * ribAt(x - tora.x, z - tora.z, SALT);
    if (dice > MANY * (0.006 + bare * (t.large ? t.rock : 1))) return null;
  }
  // Leave gravel on the shoulder, but never promote steep turf to a slab.
  if (t.size[1] > .75 && kind !== 2 && Math.abs(x - kush.x) < 650
      && z - kush.z > -250 && z - kush.z < 1050 && heightAt(x, z) > 45) return null;
  const chance = kind === 2 || steep > 1.25 ? t.rock : kind === 1 ? t.scree : kind === 0 ? t.turf : 0;
  if (dice > MANY * (chance + 0.32)) return null;
  // Shorter fans of rubble collect immediately below a ledge.
  let fan = 0, runout = 0;
  if (!t.large && steep > 0.13 && (kind === 1 || kind === 2)) {
    const dx = gx / steep, dz = gz / steep, centre = heightAt(x, z);
    for (const side of [-0.35, 0, 0.35]) {
      const u = dx - side * dz, v = dz + side * dx;
      const middle = heightAt(x + u * 5, z + v * 5);
      const lip = heightAt(x + u * 9, z + v * 9) - middle;
      const rise = middle - centre;
      runout = Math.max(runout, Math.min(1, (lip - steep * 4 - 0.18) * 0.85));
      fan = Math.max(fan, runout, Math.min(1, (rise - steep * 5 - 0.25) * 0.58));
    }
  }
  // Broken lobes of debris collect in hollows and on the lee of scrub.
  const pocket = Math.sin(x * 0.68 + Math.sin(z * 0.89)) + Math.sin(z * 0.51 - x * 0.31)
    + Math.sin(x * 1.76 + z * 1.35) * 0.43;
  const held = !t.large && kindAt(x - gx * 3, z - gz * 3) === 3 ? 0.21 : 0;
  const density = Math.min(1.35, Math.max(0, 0.43 + pocket * 0.78 + fan * 0.92 + held));
  if (dice > MANY * (fan * 0.32 + chance) * density || roadDistance(x, z) < 1.5) return null;
  const body = t.bodies[Math.floor(rnd() * t.bodies.length)], b = BODIES[body];
  // Inverse CDF of a truncated power law within this visibility tier.
  const [lo, hi] = t.size;
  let scale = lo / (1 - rnd() ** (1 - runout * 0.58) * (1 - Math.sqrt(lo / hi))) ** 2;
  // Sort mobile chips by elevation above the river plain. The
  // fractured bodies have different radii, so set the diameter first.
  if(active && kind===1 && screeAt(x-shakh.x,z-shakh.z)>.43){
    const foot=Math.max(0,Math.min(1,(68-heightAt(x,z))/48));
    const fine=t.step<.5;
    const min=fine ? .05 : .16, max=fine ? .19 : .60;
    const roll=(scale-lo)/(hi-lo);
    scale=(min+(max-min)*roll**(1.4-foot))/(2*b.radius);
  }
  const n = new THREE.Vector3(-gx, 1, -gz).normalize();
  const yaw = rnd() * Math.PI * 2;
  const pitch = (rnd() - 0.5) * (t.large ? Math.PI * 2 : SLABS.includes(body) ? 0.48 : 1.65);
  const { tall, deep, roll } = proportions(rnd, t.large);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, n)
    .multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tall < 0.75 && t.large ? pitch * 0.08 : pitch));
  // how far the turned and stretched body reaches, all round and off the ground
  let round = 0, top = 0;
  for (let k = 0; k < b.position.length; k += 4) {
    const v = corner.set(b.position[k], b.position[k + 1] * tall, b.position[k + 2] * deep);
    round = Math.max(round, v.length());
    top = Math.max(top, v.applyQuaternion(q).dot(n));
  }
  // Sample the footprint, limiting burial where the slope falls away.
  const r = round * scale;
  const base=heightAt(x,z);
  let y = base, under = y;
  for (let k = 0; k < 6; k++) { const a = k * 1.0472, u = Math.cos(a) * r * 0.7, v = Math.sin(a) * r * 0.7; under = Math.min(under, heightAt(x + u, z + v) - (u * -n.x + v * -n.z) / n.y); }
  y = Math.max(under, y - top * scale * (t.large ? 0.41 : 0.55)) - (t === FOOT ? t.sink : kind === 0 ? 0.14 : t.large ? 0.25 * rnd() : t.sink * rnd() - 0.025) * scale;
  return { base, x, y, z, scale, q, soil: kind === 0 || kind === 3 ? 1 : 0.25, tall, deep, top, body, reach: t.reach * (0.7 + 0.3 * rnd()), r };
}

export interface Stones {
  group: THREE.Group;
  /** Plants round `eye` when it has moved far enough. */
  update(eye: THREE.Vector3): void;
  /** The ground with the stones on it: what a walker stands on. */
  standAt(x: number, z: number): number;
  ready: Promise<void>;
  material: THREE.MeshStandardNodeMaterial;
}

/** `shadow`: the ground's shadow node fading to the average one (lighting.ts makeFadeShadow); `cover`: the canopy over a point. */
export function createStones(shadow: (far: Float) => () => THREE.Node, cover: Vec4): Stones {
  const group = new THREE.Group(), mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  group.name = 'stones';
  const place = attribute<'vec4'>('place', 'vec4') as unknown as Vec4, turn = attribute<'vec4'>('turn', 'vec4') as unknown as Vec4, spread = attribute<'vec4'>('spread', 'vec4') as unknown as Vec4;
  // reach (m), how much soil clings to the foot, the stretch upwards and across
  const stretch = vec3(1, spread.z, spread.w);
  const about = (q: Vec4, v: Vec3): Vec3 => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2)) as Vec3;
  // (they grow out of the ground over the last tenth of their reach: none pops up)
  const grown = smoothstep(spread.x, spread.x.mul(0.86), place.xyz.sub(detailPos).length());
  // Small chips would otherwise hover above the carved-out side of a bed.
  mat.positionNode = Fn(() => {
    const near = smoothstep(7, 3, place.xyz.sub(detailPos).length()).mul(smoothstep(0.38, 0.68, place.w));
    const local = PHONE ? positionGeometry : positionGeometry.add(attribute<'vec3'>('offset', 'vec3').mul(near));
    const pos = place.xyz.add(about(turn, local.mul(stretch).mul(place.w).mul(grown))).toVar();
    If(place.w.lessThan(1.51).and(place.xyz.sub(detailPos).length().lessThan(43)), () => {
      const p = place.xz, slope = steepness(normalNode(p, 0)).toVar(), y = reliefNode(p).toVar();
      const share = ledgeShare(p, groundNode(p, 0, false).y, slope, place.xyz.sub(detailPos).length());
      // Loose blocks follow the displaced bed. Ease out on embedded ribs.
      pos.y.addAssign(ledge(p, y, share, slope).mul(smoothstep(1.51, 1.18, place.w)));
    });
    return pos;
  })();
  const n = varying(about(turn, attribute<'vec4'>('facing', 'vec4').xyz.div(stretch).normalize() as unknown as Vec3));
  const above = about(turn, positionGeometry.mul(stretch) as unknown as Vec3).y;
  const stained = varying(spread.y);
  const shade = varying(above.mul(2.3).add(0.49).clamp(0.13, 1));
  const exposed = varying(attribute<'vec4'>('position', 'vec4').w as unknown as Float);
  const close = closeVars(), normal = vec3(0, 1, 0).toVar();
  mat.colorNode = Fn(() => {
    close.moss.assign(0); close.garden.assign(vec4(0)); close.on.assign(0); close.lean.assign(vec3(0)); close.colour.assign(vec3(1)); close.height.assign(0.5); close.sun.assign(1); close.open.assign(1);
    const w = positionWorld.toVar(), dx = w.dFdx().toVar(), dy = w.dFdy().toVar(), p = w.xz, round = n.normalize().toVar(), face = dy.cross(dx).normalize().toVar(),
      // the broken face's own plane, turned outwards whichever way the screen's y runs (inwards it left every stone dark)
      base = round.add(face.mul(face.dot(round).sign()).mul(1.5)).normalize().toVar(), dist = w.sub(detailPos).length().toVar();
    const n1 = noiseAt(p.mul(0.21)).mul(0.5).toVar(), n3 = noiseAt(p.mul(0.045)).mul(0.5).toVar(), lean = vec3(0).toVar();
    If(dist.lessThan(CLOSE), () => { layClose(close, w, dx, dy, base, float(0), dist, float(0.35).add(shade.oneMinus().mul(0.35))); });
    const slope = base.xz.length().div(base.y.abs().max(0.1)).min(3).toVar();
    const colour = bareRock({ w, dx, dy, n: base, slope, n1, n3, dist, share: float(1), lean, close }).toVar();
    // Fresh breaks stay chalky. Older faces collect a mottled rind and dark pits.
    const grain = noiseAt(w.xz.add(w.y.mul(0.73)).mul(26), 0).toVar();
    const rind = smoothstep(-0.35, 0.6, base.x.sub(base.z).add(n1).add(grain.mul(0.6))).mul(close.on);
    const pits = smoothstep(0.32, 0.54, float(0.65).sub(close.height).add(grain.mul(0.32))).mul(close.on);
    colour.mulAssign(vec3(1).sub(vec3(0.37, 0.35, 0.39).mul(rind)).mul(pits.mul(-0.7).add(1)));
    normal.assign(base.add(lean.mul(1.18)).normalize());
    close.sun.mulAssign(sunward(base));
    // A warm soil stain clings to the lowest exposed edge.
    const soil = smoothstep(0.8, 0.31, shade.add(grain.mul(0.15)));
    return colour.mul(exposed.mul(0.16).add(0.96)).mul(vec3(1).sub(vec3(0.35, 0.44, 0.53).mul(soil).mul(stained)));
  })();
  mat.normalNode = cameraViewMatrix.mul(vec4(normal, 0)).xyz.normalize();
  mat.aoNode = shade.mul(close.open).mul(float(1).sub(min(cover.r, 1).mul(0.3)));
  const fade = shadow(float(1).sub(cover.r.add(cover.a).mul(0.82))) as unknown as (s: Float) => Float;
  mat.receivedShadowNode = asReceivedShadow(Fn(([s]: [Float]) => fade(s).mul(close.sun)));

  interface Level { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; place: THREE.InstancedBufferAttribute; turn: THREE.InstancedBufferAttribute; spread: THREE.InstancedBufferAttribute }
  // Only nearby stones need the extra triangles.
  const levels: Level[] = BODIES.map((body, index) => {
    const capacity = index >= 12 ? 180 : ROOM;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(body.position, 4));
    geo.setAttribute('facing', new THREE.Float32BufferAttribute(body.facing, 4));
    if (!PHONE) geo.setAttribute('offset', new THREE.Float32BufferAttribute(body.offset, 3));
    geo.setIndex(body.indices);
    const make = (name: string, size: number): THREE.InstancedBufferAttribute => { const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; };
    const place = make('place', 4), turn = make('turn', 4), spread = make('spread', 4), mesh = new THREE.Mesh(geo, mat);
    geo.instanceCount = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.layers.enable(1); // (the shadow camera's)
    mesh.renderOrder = 0;
    mesh.visible = false;
    group.add(mesh);
    return { mesh, geo, place, turn, spread };
  });
  const ready = Promise.resolve();

  const cells = TIERS.map(() => new Map<number, Stone | null>()), near: Stone[][] = TIERS.map(() => []), last = TIERS.map(() => new THREE.Vector3(1e9, 0, 0));
  function gather(k: number, eye: THREE.Vector3): void {
    const t = TIERS[k], keep = cells[k], out: Stone[] = near[k] = [], R = t.reach + t.every, m = Math.ceil(R / t.step), ci = Math.floor(eye.x / t.step), cj = Math.floor(eye.z / t.step);
    if (Math.max(Math.abs(eye.x), Math.abs(eye.z)) > HILL_HALF + R) return;
    if (keep.size > (k === 3 ? 18000 : 60000)) keep.clear();
    for (let j = cj - m; j <= cj + m; j++) for (let i = ci - m; i <= ci + m; i++) {
      if (((i + 0.5) * t.step - eye.x) ** 2 + ((j + 0.5) * t.step - eye.z) ** 2 > R * R) continue;
      const key = (i + 8192) * 16384 + j + 8192;
      let s = keep.get(key);
      if (s === undefined) keep.set(key, (s = stoneIn(t, i, j)));
      if (s) out.push(s);
    }
  }
  let foot: Stone[] | undefined;
  let reliefSeen = -1, masksSeen = -1;
  let stamp=revision;
  function anchored(s:Stone) {
    if(revision && inQuarry(s.x,s.z)){
      const floor=heightAt(s.x,s.z);
      s.y+=floor-s.base;
      s.base=floor;
    }
    return s.y;
  }
  let sorted = new THREE.Vector3(1e9, 0, 0);
  return {
    group, ready, material: mat,
    update(eye) {
      if (!levels.length || fineWeight !== 1) return;
      if (reliefSeen !== reliefVersion || masksSeen !== maskVersion) {
        cells.forEach((cache, k) => {
          cache.clear(); // includes misses as well as old elevations
          if (reliefSeen !== reliefVersion || masksChanged(eye.z, TIERS[k].reach + 2 * TIERS[k].every + 32, masksSeen))
            last[k].setScalar(Infinity);
        });
        if (reliefSeen !== reliefVersion || masksChanged(tora.z, 700, masksSeen)) foot = undefined;
        reliefSeen = reliefVersion;
        masksSeen = maskVersion;
      }
      let fresh = stamp!==revision && inQuarry(eye.x,eye.z);
      stamp=revision;
      TIERS.forEach((t, k) => {
        if (last[k].distanceTo(eye) < t.every) return;
        last[k].copy(eye);
        gather(k, eye);
        fresh = true;
      });
      if (!fresh && sorted.distanceTo(eye) < 1) return;
      sorted = eye.clone();
      const count = levels.map(() => 0);
      if (!foot && DETAIL.d.length && Math.hypot(eye.x - tora.x, eye.z - tora.z) < FOOT.reach + 650) {
        foot = [];
        const cellsAcross = Math.ceil(580 / FOOT.step);
        for (let j = -cellsAcross; j < cellsAcross; j++) for (let i = -cellsAcross; i < cellsAcross; i++) {
          const r = Math.hypot(i, j) * FOOT.step;
          if (r < 215 || r > 580) continue;
          const block = stoneIn(FOOT, i, j);
          if (block) foot.push(block);
        }
      }
      for (const list of foot ? [...near, foot] : near) for (const s of list) {
        const d = Math.hypot(s.x - eye.x, anchored(s) - eye.y, s.z - eye.z);
        if (d > s.reach + 1.5) continue; // (listed before its reach: the list is made again only after a metre's walk, and a stone must start at nothing)
        const body = s.body + (!PHONE && d < 8 && s.scale > 0.38 ? 12 : 0);
        const i = count[body]++, to = levels[body];
        if (i >= to.place.count) continue;
        to.place.array.set([s.x, s.y, s.z, s.scale], i * 4);
        to.turn.array.set([s.q.x, s.q.y, s.q.z, s.q.w], i * 4);
        to.spread.array.set([s.reach, s.soil, s.tall, s.deep], i * 4);
      }
      levels.forEach((l, b) => {
        l.geo.instanceCount = Math.min(l.place.count, count[b]);
        l.mesh.visible = l.geo.instanceCount > 0;
        if (l.mesh.visible) l.place.needsUpdate = l.turn.needsUpdate = l.spread.needsUpdate = true;
      });
    },
    standAt(x, z) {
      const g = heightAt(x, z);
      let y = g;
      for (const list of [near[0], near[1], foot ?? []]) for (const s of list) {
        const d2 = ((s.x - x) ** 2 + (s.z - z) ** 2) / (s.r * s.r);
        if (d2 < 1) y = Math.max(y, g + (anchored(s) + s.top * s.scale - g) * (1 - d2) ** 0.5 * 0.92);
      }
      return y;
    },
  };
}
