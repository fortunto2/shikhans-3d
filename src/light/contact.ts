// Obscurance from opposite depth slopes. A tilted plane cancels in the pair,
// while a concave corner survives. Reject depth breaks larger than the radius.
import * as THREE from 'three/webgpu';
import { float, int, ivec2, textureLoad, vec2, smoothstep, sin, cos } from 'three/tsl';
import type { Float, Vec2 } from '../types.ts';

export function contact(depth: THREE.DepthTexture, size: Vec2, depthToW: Vec2, uv: Vec2, distance: Float, jitter: Float): Float {
  const pixel = uv.mul(size).floor().add(0.5);
  const radius = size.y.mul(0.19).div(distance).clamp(2, 22);
  const total = float(0).toVar();
  for (let i = 0; i < 4; i++) {
    const angle = jitter.mul(3.14159).add(i * 2.4);
    const r = radius.mul((i+1)/4).max(1);
    const offset = vec2(cos(angle), sin(angle)).mul(r);
    const slope = (sign: number) => {
      const p = pixel.add(offset.mul(sign)).clamp(vec2(0), size.sub(1));
      const z = textureLoad(depth, ivec2(p), int(0)).x;
      const dz = distance.sub(z.mul(depthToW.x).add(depthToW.y).max(1e-6).reciprocal());
      const lateral = distance.mul(r).mul(1.4).div(size.y);
      return dz.div(lateral.add(dz.abs())).mul(smoothstep(0.18, 0.75, dz.abs()).oneMinus());
    };
    total.addAssign(slope(1).add(slope(-1)).sub(0.12).max(0));
  }
  return total.mul(0.14).min(0.4).mul(smoothstep(12, 48, distance).oneMinus());
}
