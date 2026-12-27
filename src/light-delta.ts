import type { Vec3, Vec4 } from './types.ts';

// Share half-resolution effects across TAA taps, never the centre's colour loss.
export const lightDelta = (colour: Vec3, fx: Vec4): Vec3 => fx.rgb.sub(colour.mul(fx.a));
