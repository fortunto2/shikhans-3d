import { sin } from 'three/tsl';
import type { Float, Vec2 } from '../types.ts';

// Crosswind ripples bow the gust front. Evaluate at the root for both
// frames of the velocity pass so petals and leaves follow their stems.
export function gust(p: Vec2, time: Float): Float {
  const cross = sin(p.x.mul(0.39).sub(p.y.mul(0.56)).add(time.mul(0.68)));
  const phase = time.mul(1.6).sub(p.x.mul(0.21)).sub(p.y.mul(0.14));
  return sin(phase.add(cross.mul(0.94))).mul(0.5).add(0.5);
}
