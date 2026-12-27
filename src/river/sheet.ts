import { sandbed } from '../fields/sand.ts';
import { drift, windClock, windNode } from '../wind/field.ts';
import { ripple } from './ripples.ts';
import { debris } from './detail.ts';
import { reflectBank } from './reflection.ts';
import { filtered } from './map.ts';
import { PHASE2_LAYER } from '../nanite-lib/index.ts';
import { lightDirection, sunPath, stars } from '../sky/hours.ts';
import { noiseAt } from '../noise-map.ts';
import type { Float } from '../types.ts';
import * as THREE from 'three/webgpu';
import { Fn, uniform, smoothstep, attribute, time, vec2, cameraPosition, float, mix, positionLocal, positionWorld, reflect, vec3 } from 'three/tsl';
import { course } from './course.ts';
import { curve } from '../planet.ts';
import type { Sky } from '../ground/floor.ts';

export function river(sky: Sky) {
  const screenMix = uniform(0), airShift = uniform(drift);
  const geo = new THREE.BufferGeometry(), vertices: number[] = [], indices: number[] = [], flows: number[] = [], widths: number[] = [];
  for (const a of course) {
    const i = vertices.length / 3;
    for (const side of [-1, 1]) {
      const r = side * (a.radius + 7);
      vertices.push(a.x - a.dz * r, a.level, a.z + a.dx * r);
      widths.push(a.radius);
      flows.push(a.dx, a.dz, side, a.turn);
    }
    if (i) indices.push(i - 2, i - 1, i, i, i - 1, i + 1);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('radius', new THREE.Float32BufferAttribute(widths, 1));
  geo.setAttribute('current', new THREE.Float32BufferAttribute(flows, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  function material(screen: boolean) {
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: screen, blending: THREE.NoBlending, forceSinglePass: true });
    mat.positionNode = curve(positionLocal);
    mat.colorNode = Fn(() => {
      const v = positionWorld.sub(cameraPosition).normalize(), p = positionWorld.xz;
      const a = attribute<'vec4'>('current', 'vec4'), flow = a.xy.normalize();
      const speed = float(1).sub(a.z.abs().mul(.68)).sub(a.w.mul(a.z).mul(.25)).clamp(.08, 1);
      // A lee pocket behind each small point. Bend the current around the centre
      // and leave a smooth patch between the shear lines.
      const broad = noiseAt(p.mul(.108));
      const pocket = smoothstep(.43, .92, a.z.abs()).mul(smoothstep(.04, .53, broad));
      const eddy = p.mul(.21).fract().sub(.5);
      const spin = vec2(eddy.y, eddy.x.negate()).mul(pocket).mul(float(1).sub(smoothstep(.21, .48, eddy.length())));
      const current = flow.mul(speed).mul(float(1).sub(pocket.mul(.9))).add(spin);
      // Two phases pass through each other before shear can stretch the ripples.
      const advect = (t: Float) => {
        const q = p.sub(current.mul(t.sub(.5)).mul(2.7));
        return ripple(q.add(vec2(broad, pocket).mul(.65)));
      };
      const t = time.mul(.19).fract(), w = mix(advect(t), advect(t.add(.5).fract()), t.mul(2).sub(1).abs());
      const wind = windNode(p.x,p.y,windClock).length().mul(.15).min(1.65);
      const chop = ripple(p.mul(3.7).sub(airShift.mul(.15)));
      const boil = eddy.mul(smoothstep(.36, .56, broad)).mul(eddy.length().mul(29).sub(time.mul(2)).sin())
        .mul(float(1).sub(smoothstep(.22, .47, eddy.length()))).mul(.052);
      const slope = w.mul(.062).add(chop.mul(.077).mul(wind)).mul(float(1).sub(pocket.mul(.58))).add(boil);
      const n = vec3(slope.x, 1, slope.y).normalize(), r = reflect(v, n);
      const f = float(1).add(v.dot(n)).clamp().pow(5).mul(.87).add(.067).add(smoothstep(120, 500, positionWorld.sub(cameraPosition).length()).mul(.061));
      const sun = r.dot(lightDirection).max(0);
      const glitter = sun.pow(4600).mul(13).add(sun.pow(120).mul(.19)).mul(smoothstep(0, .1, sunPath.y));
      const environment = sky(vec3(r.x, r.y.max(.018), r.z).normalize());
      const deep = vec3(.026, .053, .039);
      const b = filtered(p), depth = b.x.negate().max(0).mul(mix(.085, .43, b.y));
      const scene = screen ? reflectBank(r, environment, flow, a.z, attribute<'float'>('radius', 'float'), depth, slope) : null;
      const water = scene ? mix(deep, scene.bottom, depth.mul(-3.8).exp().mul(.84).mul(screenMix)) : deep;
      const mirror = scene ? mix(environment, scene.colour, screenMix) : environment;
      // The bed and suspended sediment receive little light under stars.
      const body = sandbed(p,b.x,water,a.w.mul(a.z)).mul(stars.mul(-.94).add(1));
      return mix(body, mirror.mul(stars.mul(-.28).add(1)), f).add(vec3(1, .77, .45).mul(glitter));
    })();
    return mat;
  }
  const far = material(false), near = material(true);
  const mesh = new THREE.Mesh(geo, far);
  // Write the opaque core before the expensive ground shader, leaving the margins
  // open for refraction. Reuse the sheet vertices for identical projected depth.
  const core = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, alphaTest: .42 });
  core.positionNode = curve(positionLocal);
  core.opacityNode = float(1).sub(attribute<'vec4'>('current', 'vec4').z.abs());
  core.colorNode = vec3(.026, .053, .039);
  const prepass = new THREE.Mesh(geo, core);
  prepass.renderOrder = .5;
  prepass.visible = false;
  mesh.add(prepass);
  const detail = debris();
  mesh.add(detail.group);
  const sphere = new THREE.Sphere();
  mesh.userData.updateRiver = (camera: THREE.Camera, frustum: THREE.Frustum) => {
    detail.update(camera.position);

    let distance2 = Infinity;
    for (const a of course) {
      sphere.center.set(a.x, a.level, a.z);
      sphere.radius = a.radius + 32;
      if (frustum.intersectsSphere(sphere)) distance2 = Math.min(distance2, sphere.center.distanceToSquared(camera.position));
    }
    const close = distance2 < 240 ** 2;
    screenMix.value = 1 - THREE.MathUtils.smoothstep(Math.sqrt(distance2), 140, 240);
    mesh.visible = Number.isFinite(distance2);
    prepass.visible = close;
    mesh.material = close ? near : far;
    mesh.layers.set(close ? PHASE2_LAYER : 0);
  };
  mesh.name = 'Belaya';
  mesh.renderOrder = .5;
  return mesh;
}
