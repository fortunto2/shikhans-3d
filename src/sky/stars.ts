import { grab } from '../grab.ts';
import * as THREE from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, Fn, positionGeometry, screenSize, smoothstep, uniform, uv, varying, vec4 } from 'three/tsl';
import { PHASE2_LAYER } from '../nanite-lib/index.ts';
import { record } from './astronomy.ts';
import { moon, skyRotation, stars } from './hours.ts';

const seconds = uniform(0), cssWidth = uniform(1);
const count = 9096;

function points(data: DataView) {
  if (data.byteLength !== 7 * count) throw new Error('Invalid BSC5 length');
  const positions = new Float32Array(count * 3), colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const { direction, magnitude, bv } = record(data, i);
    positions.set(direction, i * 3);
    // Pogson flux with a display exponent to retain sixth-magnitude stars.
    const flux = 10 ** (-0.4 * magnitude);
    const power = 8.6 * flux ** 0.84;
    // B−V, from blue-white B stars through solar to cool red giants.
    const warm = THREE.MathUtils.smoothstep(bv, 0.32, 1.8);
    const blue = 1 - THREE.MathUtils.smoothstep(bv, -0.32, 0.55);
    colours.set([power * (1 - 0.43 * blue), power * (1 - 0.19 * blue - 0.42 * warm), power * (1 - 0.73 * warm)], i * 3);
  }
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(6, 6);
  geo.index = quad.index;
  geo.attributes = quad.attributes;
  geo.setAttribute('equatorial', new THREE.InstancedBufferAttribute(positions, 3));
  geo.setAttribute('radiance', new THREE.InstancedBufferAttribute(colours, 3));
  geo.instanceCount = count;
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const direction = skyRotation.mul(attribute('equatorial', 'vec3'));
  const altitude = varying(direction.y);
  const colour = varying(attribute('radiance', 'vec3').mul(smoothstep(.010, .011, direction.sub(moon).length())));
  const phase = varying(attribute('equatorial', 'vec3').x.mul(4173));
  mat.vertexNode = Fn(() => {
    const clip = cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(direction.mul(45000), 0)).xyz, 1));
    // Expand in pixels after projection so binoculars only change separation.
    // Keep the apparent diameter stable as scene resolution rises.
    const scale = screenSize.x.div(cssWidth).mul(1.4).max(1);
    const offset = positionGeometry.xy.mul(scale).mul(2).div(screenSize).mul(clip.w);
    return vec4(clip.xy.add(offset), clip.z, clip.w);
  })();
  mat.colorNode = Fn(() => {
    const p = uv().sub(0.5).mul(6);
    const r2 = p.dot(p);
    const halo = r2.mul(-0.48).exp().mul(0.12).mul(smoothstep(0.25, 1.1, colour.g));
    const spot = r2.mul(-1.33).exp().add(halo);
    const low = smoothstep(0.05, 0.32, altitude).oneMinus();
    const twinkle = seconds.mul(9).add(phase).sin().mul(low).mul(0.19).add(1);
    return vec4(colour.mul(stars).mul(spot).mul(twinkle).mul(smoothstep(0.02, 0.17, altitude)), 1);
  })();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'Yale BSC5';
  mesh.layers.set(PHASE2_LAYER);
  mesh.frustumCulled = false;
  mesh.renderOrder = .4; // Before the near river (.5) copies the viewport.
  return mesh;
}

export function starField() {
  let mesh: ReturnType<typeof points> | undefined;
  let requested = false;
  return (t: number, scene: THREE.Object3D) => {
    cssWidth.value = Math.max(1, window.innerWidth);
    seconds.value = t;
    if (mesh) mesh.visible = stars.value > 0;
    if (requested || stars.value <= 0) return;
    requested = true;
    grab(import.meta.env.BASE_URL + 'sky/bsc5.bin').then(async response => {
      mesh = points(new DataView(await response.arrayBuffer()));
      scene.add(mesh);
    }).catch(error => console.warn('Star catalogue unavailable', error));
  };
}

