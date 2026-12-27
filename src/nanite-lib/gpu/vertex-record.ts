// Five words with no vec3 padding. Keep positions exact for shared edges
// and use the same octahedral fold as the model file for the normal.
import { DataUtils } from 'three/webgpu';
import { float, select, vec3, vec4 } from 'three/tsl';
import type { StorageBufferNode } from 'three/webgpu';
import type { Uint } from '../types.ts';
import { uintAsFloat, unpackHalf } from '../three-gaps.ts';

export function storeVertices(dst: Uint32Array, vo: number, src: Float32Array) {
  const f = new Float32Array(dst.buffer, dst.byteOffset, dst.length);
  for (let i = 0, j = vo * 5; i < src.length; i += 8, j += 5) {
    f[j] = src[i]; f[j+1] = src[i+1]; f[j+2] = src[i+2];
    // V covers many repeats (over 74 on a pine). A half near 64
    // misses up to 64 texels. Put a coarse V offset in the bottom
    // three and two bits of oct X and Y, leaving a small residual.
    const band = Math.min(31, Math.max(0, Math.round(src[i+7] / 3)));
    dst[j+3] = DataUtils.toHalfFloat(src[i+3]) | DataUtils.toHalfFloat(src[i+7] - 3 * band) << 16;
    const x = src[i+4], y = src[i+5], z = src[i+6];
    const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
    let u = x / l, v = y / l;
    if (z < 0) [u, v] = [(1 - Math.abs(v)) * Math.sign(u || 1), (1 - Math.abs(u)) * Math.sign(v || 1)];
    const nx = (Math.round(u * 4095) << 3) | (band & 7);
    const ny = (Math.round(v * 8191) << 2) | (band >>> 3);
    dst[j+4] = (nx & 65535) | (ny << 16);
  }
}

export function vertex(data: StorageBufferNode<'uint'>, vi: Uint, k: number) {
  const at = vi.mul(5);
  const uv = unpackHalf(data.element(at.add(3)));
  if (k === 0) return vec4(uintAsFloat(data.element(at)), uintAsFloat(data.element(at.add(1))), uintAsFloat(data.element(at.add(2))), uv.x);
  const n = data.element(at.add(4));
  const signed = (v: Uint) => float(v.bitXor(32768)).sub(32768);
  const hi = n.shiftRight(16), band = n.bitAnd(7).bitOr(hi.bitAnd(3).shiftLeft(3));
  const x = signed(n.bitAnd(65528)).div(32760), y = signed(hi.bitAnd(65532)).div(32764);
  const z = float(1).sub(x.abs()).sub(y.abs()), t = z.negate().max(0);
  const normal = vec3(x.add(select(x.lessThan(0), t, t.negate())), y.add(select(y.lessThan(0), t, t.negate())), z);
  return vec4(normal.normalize(), uv.y.add(float(band).mul(3)));
}
