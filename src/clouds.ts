import * as THREE from 'three/webgpu';
import { cameraNear, cameraFar, cameraViewMatrix, Fn, float, perspectiveDepthToViewZ, positionWorld, screenUV, vec4, viewportDepthTexture } from 'three/tsl';
import { cirrusDrift } from './evening.ts';
import { viewerPos } from './planet.ts';
import { lightDirection, localHour } from './sky/hours.ts';
import { base, clock, cloudStep, extent, footprint, forecast, march, phase, samples, shadowOffset, show, slope, wind } from './sky/banks.ts';
import { starField } from './sky/stars.ts';
import { SEED } from './seed.ts';
import type { Vec3, Float } from './types.ts';

const enabled = new URLSearchParams(location.search).get('clouds') !== '0';
export function transmission(pos: Vec3): Float {
  return enabled ? footprint(pos) : float(1);
}

// Touch and reduced tiers skip the aerial pass. Use the opaque depth here
// instead, so even a hill intersecting the layer has a soft edge.
function reducedClouds() {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthTest: false, depthWrite: false, side: THREE.BackSide, fog: false,
  });
  const depth = viewportDepthTexture(screenUV, float(0));
  depth.value.type = THREE.FloatType;
  mat.colorNode = Fn(() => {
    const dir = positionWorld.sub(viewerPos).normalize();
    const z = perspectiveDepthToViewZ(depth.x, cameraNear, cameraFar);
    const delta = dir.mul(z.div(cameraViewMatrix.mul(vec4(dir, 0)).z));
    const bank = march(viewerPos, delta, true).toVar();
    return vec4(bank.rgb.div(bank.a.max(0.001)), bank.a);
  })();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.name = 'clouds';
  return mesh;
}

export function createClouds() {
  const updateStars = starField();
  const group = new THREE.Group();
  const mesh = reducedClouds();
  group.add(mesh);
  return {
    group,
    update(t: number, cam: THREE.Camera, full: boolean, scene: THREE.Scene, canopy: number) {
      updateStars(t, scene);
      forecast(localHour.value);
      // Under crowns the view consists of tiny gaps. Ease the sample spacing
      // back to full detail as the camera clears the canopy.
      const gap = Math.max(base.value - cam.position.y, cam.position.y - base.value - extent.value, 0);
      const within = 1 - THREE.MathUtils.smoothstep(gap, 0, 400);
      samples.value = THREE.MathUtils.lerp(12 + 6 * within, 4, THREE.MathUtils.smoothstep(canopy, 0, 9));
      mesh.visible = !full;
      group.position.copy(cam.position);
      show.value = group.visible ? 1 : 0;
      clock.value = t;
      cloudStep.value.copy(wind.value);
      wind.value.set(t * 34 + ((SEED - 1) % 97) * 830, t * 14 + ((SEED - 1) % 101) * 1200);
      cloudStep.value.subVectors(wind.value, cloudStep.value);
      phase.value = (phase.value + 0.618034) % 1;
      cirrusDrift.value.set(t * 52, t * -23).multiplyScalar(1 / 6200); // (high up another wind blows)
      // Hoist the common projection out of every shadow receiver.
      const dir = lightDirection.value;
      slope.value.set(dir.x, dir.z).multiplyScalar(1 / (1900 * Math.max(dir.y, 0.06)));
      shadowOffset.value.copy(wind.value).multiplyScalar(1 / 1900).addScaledVector(slope.value, base.value + extent.value * 0.3);
    },
  };
}
