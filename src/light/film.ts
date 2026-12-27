import { sunPath } from '../sky/hours.ts';
// Compress bright values together before ACES so warm rims keep their colour.
// Very dark greens lose chroma as the eye adjusts under the canopy.
import { vec3, mix, smoothstep, uniform } from 'three/tsl';
import type { Vec3 } from '../types.ts';

/** 0..1: how much of the sky the crowns over the camera hide, eased (webgpu-frame.ts). */
export const canopy = uniform(0);

/** 0..1: how much of the picture a low sun's sky fills (webgpu-frame.ts): its light is held back like behind a photographer's graded filter, the ground keeps its own. */
export const glare = uniform(0);

/** 0..1: how much of what one sees lies in a hill's shade, eased (webgpu-frame.ts, light/lee.ts). */
export const lee = uniform(0);
/** How far the eye opens there. */
const params = new URLSearchParams(globalThis.location?.search ?? '');
const OPEN = Number(params.get('lee') ?? 1.1);
/** Under a high sun open shade gets an eighth of the light, and the film's own curve printed it a fifteenth as bright: a slope behind trees was black
 * at five in the afternoon. This power opens what lies under PIVOT, the sunlit ground; 1: as the curve has it, 0.6: a wood at noon turned milky. */
const SHADE = Number(params.get('shade') ?? 0.75), PIVOT = 0.1;

export function film(rgb: Vec3): Vec3 {
  // Stop down as the sun climbs above the evening range; under the crowns the eye opens again.
  const exposure = smoothstep(0.25, 0.63, sunPath.y).mul(mix(-0.37, 0.12, canopy)).add(1);
  const metered = rgb.max(0).mul(exposure).toVar();
  const depth = metered.dot(vec3(0.2126, 0.7152, 0.0722)).clamp(0.003, PIVOT).div(PIVOT); // (floored: no gain without end in the black)
  const colour = metered.mul(depth.pow(smoothstep(0.25, 0.63, sunPath.y).mul(SHADE - 1))).toVar();
  const luminance = colour.dot(vec3(0.2126, 0.7152, 0.0722)).toVar();
  const excess = luminance.sub(0.35).max(0);
  const shoulder = excess.mul(glare.mul(1.25).add(0.36)).div(excess.mul(0.32).add(1)).add(1);
  const saturation = smoothstep(0.02, 0.65, luminance).mul(0.14).add(0.82);
  // Keep a toe in deep shade even after leaving the open meadow.
  // In a hill's shade it opens for the ground, never for the bright sky over it (and never so that a brighter tone comes out darker: lee.test.mjs).
  const toe = smoothstep(0.005, 0.16, luminance).oneMinus().mul(0.34).add(smoothstep(0.03, 0.35, luminance).oneMinus().mul(lee.mul(OPEN)));
  return mix(vec3(luminance), colour, saturation).mul(toe.add(1)).div(shoulder);
}
