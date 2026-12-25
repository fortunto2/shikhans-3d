import { NORTH, SOUTH } from './survey.ts';
import { extent, followBands } from './land-window.ts';
import { fine, weight, followFine } from './terrain-stream.ts';
import { channel, riverMask } from './river/map.ts';
// The valley (valley.ts) for the shaders: height, normal, colour of the summer picture, what the ground is, distance to a
// road, at any world xz. The active hill, the whole strip and the surrounding country share a normal atlas.
import { grab } from './grab.ts';
import * as THREE from 'three/webgpu';
import { Fn, If, vec2, abs, clamp, float, int, ivec2, max, mix, smoothstep, sqrt, texture, textureLoad, vec3, vec4 } from 'three/tsl';
import type { Float, Vec2, Vec3, Vec4 } from './types.ts';
import { COVER, STRIP_HALF, FAR_HALF, HALF, handValley, HILL_HALF, LAND, packedSurface, valleyReady } from './valley.ts';
import { hill } from './hill.ts';
import { SUN_DIR } from './sun.ts';
import type { Surface } from './surface-worker.ts';
import type { Baked, BakeJob } from './terrain-worker.ts';
import { workerError } from './worker-error.ts';

const phone = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).get('touch') === '1';
/** Points a side of each nested square (one size: their normals are layers of one texture, a shader has 16 samplers). */
const N = phone ? 1201 : 2401;
const SQUARES = [HILL_HALF, HALF, FAR_HALF].map((half) => ({ half, n: N, step: (half * 2) / (N - 1), dz: ((half === HALF ? STRIP_HALF : half) * 2) / (N - 1) }));

const heights = SQUARES.map(({ n }) => {
  const t = new THREE.DataTexture(null, n, n, THREE.RedFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
});
const linear = <T extends THREE.Texture>(t: T, wrap: THREE.Wrapping = THREE.ClampToEdgeWrapping): T => {
  t.wrapS = t.wrapT = wrap;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
};
const normals = linear(new THREE.DataArrayTexture(new Uint8Array(N * N * 4 * SQUARES.length), N, N, SQUARES.length));

/** Bakes the squares, a worker each. */
export const groundReady: Promise<void> = Promise.all(
  SQUARES.map(({ n, step, dz }, i) => new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL('./terrain-worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<Baked>) => {
      w.terminate();
      heights[i].image = { data: e.data.h, width: n, height: n };
      (normals.image.data as unknown as Uint8Array).set(e.data.normal, i * N * N * 4);
      heights[i].needsUpdate = normals.needsUpdate = true;
      resolve();
    };
    w.onerror = (e) => reject(workerError('terrain-worker', e));
    handValley(w, true, i === 0).catch(reject);
    w.postMessage({ n, step, dz, x: i === 1 ? -hill.at[0] : 0, z: i === 1 ? -10400 - hill.at[1] : 0, sun: [SUN_DIR.x, SUN_DIR.y, SUN_DIR.z] } satisfies BakeJob);
  })),
).then(async () => {
  const [, data] = await Promise.all([valleyReady, surface]);
  what.image = { data: data.atlas, width: 1282, height: 2962 };
  near.image = { data: data.near, width: NEAR, height: NEAR };
  what.needsUpdate = near.needsUpdate = true;
});

const surveyed = (p: Vec2) => max(float(NORTH - hill.at[1]).sub(p.y), p.y.add(hill.at[1] - SOUTH)).add(HALF);
const windowEdge = (p: Vec2) => max(surveyed(p), max(abs(p.x), max(extent.x.sub(p.y), p.y.sub(extent.y)).add(HALF)));
const stripPoint = (p: Vec2) => p.add(vec2(hill.at[0], hill.at[1] + 10400));
const stripEdge = (p: Vec2) => max(abs(stripPoint(p).x), surveyed(p));
const heightIn = (i: number, p: Vec2): Float => {
  const { n, step, dz } = SQUARES[i], g = (i === 0 ? p.sub(fine.xy).div(fine.z).mul((n - 1) / 2) : (i === 1 ? stripPoint(p) : p).div(vec2(step, dz))).add((n - 1) / 2), c = clamp(g.floor(), 0, n - 2).toVar(), f = g.sub(c).clamp(0, 1).toVar();
  const at = (x: number, z: number): Float => textureLoad(heights[i], ivec2(int(c.x).add(x), int(c.y).add(z))).x;
  return mix(mix(at(0, 0), at(1, 0), f.x), mix(at(0, 1), at(1, 1), f.x), f.y);
};
const reach = (p: Vec2): Float => max(abs(p.x), abs(p.y));
/** Ground height (m) at world xz `p`. */
export const reliefNode = Fn(([p]: [Vec2]) => {
  const e = reach(p.sub(fine.xy)).sub(fine.z).toVar(), y = float(0).toVar();
  If(e.lessThan(-40).and(weight.equal(1)), () => { y.assign(heightIn(0, p)); })
    .ElseIf(e.lessThan(0), () => { y.assign(mix(heightIn(0, p), heightIn(1, p), smoothstep(-40, 0, e).max(weight.oneMinus()))); })
    .ElseIf(stripEdge(p).lessThan(HALF - 40), () => { y.assign(heightIn(1, p)); })
    .ElseIf(stripEdge(p).lessThan(HALF), () => { y.assign(mix(heightIn(1, p), heightIn(2, p), smoothstep(HALF - 40, HALF, stripEdge(p)))); })
    .Else(() => { y.assign(heightIn(2, p)); });
  return y;
}) as unknown as (p: Vec2) => Float;

// The terrain workers provide unmodified relief. Apply the same profile as valley.heightAt
// here, after interpolation, so a metre-wide bank survives the five-metre grid.
export const heightNode = Fn(([p]: [Vec2]) => {
  const y = reliefNode(p).toVar();
  channel(p, y);
  return y;
}) as unknown as (p: Vec2) => Float;

/** Normal and shade at `p` from the finest square there, eased into the next at its edge; `level`: a mip level where there are no derivatives (compute). */
const facing = (p: Vec2, level?: number): Vec4 => Fn(() => {
  const e = reach(p.sub(fine.xy)).sub(fine.z).toVar(), dx = level === undefined ? p.dFdx().toVar() : null, dy = level === undefined ? p.dFdy().toVar() : null;
  const at = (i: number): Vec4 => {
    const { n, step, dz } = SQUARES[i], size = i === 0 ? vec2(fine.z.mul(2 * n / (n - 1))) : vec2(n * step, n * dz), t = texture(normals, (i === 0 ? p.sub(fine.xy) : i === 1 ? stripPoint(p) : p).div(size).add(0.5)).depth(int(i));
    return (dx && dy ? t.grad(dx.div(size), dy.div(size)) : t.level(float(level ?? 0))) as unknown as Vec4;
  };
  const v = vec4(0.5, 1, 0.5, 0).toVar();
  If(e.lessThan(-60).and(weight.equal(1)), () => { v.assign(at(0)); })
    .ElseIf(e.lessThan(-20), () => { v.assign(mix(at(0), at(1), smoothstep(-60, -20, e).max(weight.oneMinus()))); })
    .ElseIf(stripEdge(p).lessThan(HALF - 200), () => { v.assign(at(1)); })
    .ElseIf(stripEdge(p).lessThan(HALF - 10), () => { v.assign(mix(at(1), at(2), smoothstep(HALF - 200, HALF - 10, stripEdge(p)))); })
    .Else(() => { v.assign(at(2)); });
  return v;
})() as unknown as Vec4;
/** The ground's normal (world) at `p`. */
export function normalNode(p: Vec2, level?: number): Vec3 {
  const v = facing(p, level);
  return vec3(v.x.mul(2).sub(1), max(v.y, 0.05), v.z.mul(2).sub(1)).normalize();
}
/** How much of the sun the relief lets through at `p` (0: in a hill's shadow). */
export const reliefSun = (p: Vec2, level?: number): Float => float(1).sub(smoothstep(0.06, 0.4, facing(p, level).w));
/** Rise over run from a normal. */
export const steepness = (n: Vec3): Float => sqrt(max(float(1).sub(n.y.mul(n.y)), 0)).div(n.y);

// ---------------------------------------------------------------- pictures and masks
const picture = (f: string, space: THREE.ColorSpace = THREE.SRGBColorSpace): THREE.Texture => {
  const t = new THREE.Texture();
  void grab(LAND + f).then((r) => r.blob()).then((b) => (phone && f === 'kind.jpg' ? createImageBitmap(b, { resizeWidth: 1201, resizeHeight: 1201, resizeQuality: 'high' }) : createImageBitmap(b))).then((image) => {
    t.image = image;
    t.needsUpdate = true;
  });
  t.colorSpace = space;
  t.flipY = false;
  return linear(t, THREE.MirroredRepeatWrapping);
};
const NEAR = phone ? 2048 : 4096;
const near = linear(new THREE.DataTexture(null, NEAR, NEAR), THREE.RepeatWrapping), far = picture('farColour.jpg');
near.colorSpace = THREE.SRGBColorSpace;
/** The summer picture's colour. */
export function pictureNode(p: Vec2, level?: number): Vec3 {
  const at = (t: THREE.Texture, half: number): Vec3 => {
    const s = texture(t, p.add(half).div(half * 2));
    return (level === undefined ? s : s.level(float(level))).rgb;
  };
  const colour = mid(p, 641, level).rgb.pow(2.2);
  const country = mix(at(far, FAR_HALF), colour, smoothstep(HALF - 5, HALF - 400, stripEdge(p)));
  return mix(country, at(near, HALF), smoothstep(HALF - 5, HALF - 400, windowEdge(p)));
}
// One sampler for all three fields. The near ground already uses all sixteen.
const what = linear(new THREE.DataTexture(null, 1282, 2962));
const surface = new Promise<Surface>((resolve, reject) => {
  const worker = new Worker(new URL('./surface-worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<Surface | { error: string }>) => {
    worker.terminate();
    if ('error' in data) reject(new Error(data.error));
    else resolve(data);
  };
  worker.onerror = e => reject(workerError('surface', e));
  packedSurface().then(([cover, road]) => worker.postMessage({
    url: new URL(LAND, document.baseURI).href, root: new URL('./valley/', document.baseURI).href, size: NEAR, cover, road,
  })).catch(reject);
});
function mid(p: Vec2, offset: number, level?: number): Vec4 {
  const uv = stripPoint(p).div(20).add(vec2(320.5 + offset, 2121.5)).div(vec2(1282, 2962));
  const t = texture(what, uv);
  return vec4(level === undefined ? t : t.level(float(level)));
}
/** What the ground is at `p`: canopy height / 25.5 m, rock, water, scree (0..1 each, soft over 10 m). */
export function groundNode(p: Vec2, level?: number, planting = true): Vec4 {
  const { step } = COVER, size = vec2(1282, 2962).mul(step);
  const uv = vec2(p.x.add(HALF), p.y.add(HALF).div(12800).fract().mul(12800)).add(step / 2).div(size);
  const s = texture(what, uv);
  const local = level === undefined ? s.grad(p.dFdx().div(size), p.dFdy().div(size)) : s.level(float(level));
  const known = smoothstep(HALF - 5, HALF - 60, windowEdge(p)), g = mix(mid(p, 0, level).mul(smoothstep(HALF - 5, HALF - 400, stripEdge(p))), vec4(local), known);
  const h = hillKind(p, level), on = smoothstep(-10, -80, reach(p.sub(fine.xy)).sub(fine.z)).mul(weight);
  return vec4(g.x, mix(g.y, h.x, on), planting ? riverMask(p, g.z) : g.z, mix(g.w, h.y, on)) as unknown as Vec4;
}
const kinds = picture('kind.jpg', THREE.NoColorSpace);
/** The hill to the metre: bare rock, scree and blocks, how open to the sky (0: deep in a crack). */
function hillKind(p: Vec2, level?: number): Vec3 {
  const t = texture(kinds, p.sub(fine.xy).div(fine.z.mul(2).add(fine.w)).add(0.5));
  return (level === undefined ? t : t.level(float(level))).rgb;
}
export const openness = (p: Vec2): Float => mix(float(1), hillKind(p).z, smoothstep(-10, -80, reach(p.sub(fine.xy)).sub(fine.z)).mul(weight));
/** Metres past the nearest road's edge (below 0: on it; 27.8 = that or more). */
export function roadDistanceNode(p: Vec2, level?: number): Float {
  const s = texture(near, p.add(HALF).div(HALF * 2)), d = (level === undefined ? s : s.level(float(level))).w.mul(255).sub(32).div(8);
  return mix(float(27.8), d, smoothstep(HALF - 2, HALF - 20, windowEdge(p)));
}

export function followLand(renderer: THREE.WebGPURenderer, canopy: THREE.Texture) {
  followFine(renderer, N, heights[0], normals, kinds);
  followBands(renderer, near, what, canopy);
}
