import * as THREE from 'three/webgpu';
import { cameraProjectionMatrix, cameraViewMatrix, float, mix, positionWorld, screenUV, smoothstep, vec2, vec4, viewportTexture } from 'three/tsl';
import { stars } from '../sky/hours.ts';
import type { Float, Vec2, Vec3 } from '../types.ts';

// Intersect the reflected ray with a vertical plane at the opposite shore.
// This single screen lookup avoids marching through sky over a very shallow river.
export function reflectBank(r: Vec3, sky: Vec3, flow: Vec2, offset: Float, radius: Float, depth: Float, slope: Vec2) {
  const frame = new THREE.FramebufferTexture(1, 1);
  frame.type = THREE.HalfFloatType;
  const across = r.xz.dot(vec2(flow.y.negate(), flow.x));
  const reach = radius.sub(offset.mul(radius.add(7)).mul(across.sign())).div(across.abs().max(.22)).clamp(1, 210);
  const point = positionWorld.add(r.mul(reach));
  const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(point, 1)));
  const uv = clip.xy.div(clip.w.max(.001)).mul(vec2(.5, -.5)).add(.5);
  const border = uv.sub(.5).abs(), inside = float(1).sub(smoothstep(.50, .56, border.x).max(smoothstep(.46, .5, border.y)));
  const bank = viewportTexture(uv, float(0), frame);
  // Retain some screen sky above the trees. The fog cube has no star catalogue.
  const fade = smoothstep(7, 19, r.y.mul(reach)).mul(stars.mul(-.65).add(1));
  const weight = inside.mul(float(1).sub(fade)).mul(smoothstep(-.03, .025, r.y));
  return { colour: mix(sky, bank.rgb, weight), bottom: bank.sample(screenUV.add(slope.mul(depth.min(.7)).mul(.24))).rgb };
}
