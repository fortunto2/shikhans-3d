// The survey supplies both faces and loose margins. Restrict the
// extra chips to the outer lip, leaving the upper green clay code intact.
import { smoothstep } from 'three/tsl';
import type { Vec2, Vec4 } from '../types.ts';

export function cutGullies(_p: Vec2, g: Vec4) {
  const rim = smoothstep(.11, .32, g.y).mul(smoothstep(.33, .65, g.y).oneMinus());
  g.w.assign(g.w.max(rim.mul(.32)));
  return g.y;
}
