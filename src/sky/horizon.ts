import { reference } from './solar.ts';
import { StorageBufferAttribute, MathUtils, Vector4 } from 'three/webgpu';
import { If, float, uint, max, mix, smoothstep, storage, uniform } from 'three/tsl';
import { handValley, HALF, HILL_HALF, FAR_HALF } from '../valley.ts';
import { SUN_DIR } from '../sun.ts';
import { reliefSun } from '../ground-map.ts';
import type { Float, Vec2 } from '../types.ts';

const n = 240, spans = [2*HILL_HALF, 2*HALF, 2*FAR_HALF];
// Pack eight azimuths into two words. The floor uses all 16 samplers.
const attr = new StorageBufferAttribute(new Uint32Array(n*n*6), 1);
const map = storage(attr, 'uint', n*n*6).toReadOnly();
export const horizonReady = new Promise<number>((resolve, reject) => {
  const w = new Worker(new URL('../terrain-worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }: MessageEvent<{ pixels: Uint8Array; ms: number }>) => {
    w.terminate();
    new Uint8Array(attr.array.buffer).set(data.pixels);
    attr.needsUpdate = true;
    resolve(data.ms);
  };
  w.onerror = reject;
  handValley(w, true).catch(reject);
  w.postMessage({ n, spans });
});

const layers = uniform(new Vector4()), original = uniform(1);
const approved = SUN_DIR.clone().fromArray(reference);
export function updateHorizon() {
  const az = (Math.atan2(SUN_DIR.z, SUN_DIR.x)*4/Math.PI + 8) % 8;
  layers.value.set(Math.floor(az), (Math.floor(az)+1)%8, az%1, SUN_DIR.y);
  original.value = MathUtils.smoothstep(approved.dot(SUN_DIR), 0.994, 1);
}

// Inside makeFadeShadow's Fn. The original full-resolution relief still
// wins at the approved angle. Else interpolate the two adjacent horizons.
export function visibility(p: Vec2): Float {
  const result = float(1).toVar();
  If(original.lessThan(1), () => {
    const r = max(p.x.abs(), p.y.abs());
    const sample = (i: Float, span: Float) => {
      const uv = p.div(span).add(0.5).mul(n).sub(0.5).clamp(0, n-1.001).toVar();
      const read = (index: Float) => {
        const base = uint(uv.y.floor().mul(n).add(uv.x.floor()).add(i.mul(n*n)).mul(2)).add(uint(index).shiftRight(2));
        const shift = uint(index).bitAnd(3).mul(8);
        const at = (x: number, z: number) => float(map.element(base.add((z*n+x)*2)).shiftRight(shift).bitAnd(255)).div(255);
        return mix(mix(at(0,0), at(1,0), uv.x.fract()), mix(at(0,1), at(1,1), uv.x.fract()), uv.y.fract());
      };
      return mix(read(layers.x), read(layers.y), layers.z);
    };
    // One lookup for most receivers. Only the two narrow overlap
    // bands fetch a second horizon to hide the change in resolution.
    const near = r.lessThan(HILL_HALF), far = r.greaterThan(HALF*0.84);
    const layer = near.select(float(0), far.select(float(2), float(1)));
    const span = near.select(float(spans[0]), far.select(float(spans[2]), float(spans[1])));
    const h = sample(layer, span).toVar();
    const blend = smoothstep(HILL_HALF*0.84, HILL_HALF, r).sub(smoothstep(HALF*0.84, HALF, r));
    If(blend.greaterThan(0).and(blend.lessThan(1)), () => {
      h.assign(mix(h, sample(float(1), float(spans[1])), blend));
    });
    result.assign(smoothstep(-0.045, 0.035, layers.w.sub(h)));
  });
  If(original.greaterThan(0), () => { result.assign(mix(result, reliefSun(p, 0), original)); });
  return result;
}
