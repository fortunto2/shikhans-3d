import { sunPath } from '../sky/hours.ts';
// Compress bright values together before ACES so warm rims keep their colour.
// Very dark greens lose chroma as the eye adjusts under the canopy.
import { vec3, mix, smoothstep, uniform } from 'three/tsl';
import type { Vec3 } from '../types.ts';

/** 0..1: how much of the sky the crowns over the camera hide, eased (webgpu-frame.ts). */
export const canopy = uniform(0);

export function film(rgb: Vec3): Vec3 {
  // Stop down as the sun climbs above the evening range; under the crowns the eye opens again.
  const exposure = smoothstep(0.25, 0.63, sunPath.y).mul(mix(-0.37, 0.12, canopy)).add(1);
  const colour = rgb.max(0).mul(exposure).toVar();
  const luminance = colour.dot(vec3(0.2126, 0.7152, 0.0722)).toVar();
  const excess = luminance.sub(0.35).max(0);
  const shoulder = excess.mul(0.36).div(excess.mul(0.32).add(1)).add(1);
  const saturation = smoothstep(0.02, 0.65, luminance).mul(0.14).add(0.82);
  // Keep a toe in deep shade even after leaving the open meadow.
  const toe = smoothstep(0.005, 0.16, luminance).oneMinus().mul(0.34);
  return mix(vec3(luminance), colour, saturation).mul(toe.add(1)).div(shoulder);
}
