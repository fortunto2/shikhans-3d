import { SALT } from './seed.ts';
import { datedGround, moreWood, quarryColour, pastRoad } from './years/pigment.ts';
import { yearFrame } from './years/index.ts';
import { yearUploads } from './years/upload.ts';
import { sink } from './built/sink.ts';
import { release } from './free-memory.ts';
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
import { COVER, PARCELS, STRIP_HALF, FAR_HALF, HALF, handValley, HILL_HALF, LAND, packedSurface, unpack, useCountryStep, valleyReady } from './valley.ts';
import { hill } from './hill.ts';
import { SUN_DIR } from './sun.ts';
import type { Surface } from './surface-worker.ts';
import type { Baked, BakeJob } from './terrain-worker.ts';
import { workerError } from './worker-error.ts';
import { touch } from './crew.ts';

const phone = touch;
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
  if (t.image) t.needsUpdate = true; // (a picture still on its way: three.js asks it whether it is complete, and there is nobody to ask)
  return t;
};
const normals = linear(new THREE.DataArrayTexture(new Uint8Array(N * N * 4 * SQUARES.length), N, N, SQUARES.length));

/** Bakes the squares, a worker each. */
const squaresReady = Promise.all(
  SQUARES.map(({ n, step, dz }, i) => new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL('./terrain-worker.ts', import.meta.url), { type: 'module' });
    // (no deadline: these wait for downloads, a slow line must not become a failure)
    const fail = (error: unknown) => { w.terminate(); reject(error); };
    w.onmessage = (e: MessageEvent<Baked | { error: string }>) => {
      if ('error' in e.data) return fail(new Error(e.data.error));
      w.terminate();
      if (e.data.strip) sendStrip(e.data.strip);
      heights[i].image = { data: e.data.h, width: n, height: n };
      (normals.image.data as unknown as Uint8Array).set(e.data.normal, i * N * N * 4);
      release(e.data.normal);
      heights[i].needsUpdate = normals.needsUpdate = true;
      resolve();
    };
    w.onerror = e => fail(workerError('terrain-worker', e));
    w.onmessageerror = e => fail(workerError('terrain-worker', e));
    handValley(w, true, i === 0, i !== 0).catch(fail);
    w.postMessage({ returnStrip: i === 1, n, step, dz, x: i === 0 ? 0 : -hill.at[0], z: i === 0 ? 0 : (i === 1 ? -10400 : 0) - hill.at[1], sun: [SUN_DIR.x, SUN_DIR.y, SUN_DIR.z] } satisfies BakeJob);
  })),
);

const surveyed = (p: Vec2) => max(float(NORTH - hill.at[1]).sub(p.y), p.y.add(hill.at[1] - SOUTH)).add(HALF);
const windowEdge = (p: Vec2) => max(surveyed(p), max(abs(p.x), max(extent.x.sub(p.y), p.y.sub(extent.y)).add(HALF)));
const worldPoint = (p: Vec2) => p.add(vec2(hill.at[0], hill.at[1]));
const stripPoint = (p: Vec2) => p.add(vec2(hill.at[0], hill.at[1] + 10400));
const stripEdge = (p: Vec2) => max(abs(stripPoint(p).x), surveyed(p));
const heightIn = (i: number, p: Vec2): Float => {
  const { n, step, dz } = SQUARES[i], g = (i === 0 ? p.sub(fine.xy).div(fine.z).mul((n - 1) / 2) : (i === 1 ? stripPoint(p) : worldPoint(p)).div(vec2(step, dz))).add((n - 1) / 2), c = clamp(g.floor(), 0, n - 2).toVar(), f = g.sub(c).clamp(0, 1).toVar();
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
  return sink(worldPoint(p),y);
}) as unknown as (p: Vec2) => Float;

// The terrain workers provide unmodified relief. Apply the same profile as valley.heightAt
// here, after interpolation, so a metre-wide bank survives the five-metre grid.
export const heightNode = Fn(([p]: [Vec2]) => {
  const y = reliefNode(p).toVar();
  channel(p, y);
  return y;
}) as unknown as (p: Vec2) => Float;

const softenRibs = !phone && new URLSearchParams(location.search).get('scree') !== '0';
/** Normal and shade at `p` from the finest square there, eased into the next at its edge; `level`: a mip level where there are no derivatives (compute). */
const facing = (p: Vec2, level?: number): Vec4 => Fn(() => {
  const e = reach(p.sub(fine.xy)).sub(fine.z).toVar(), dx = level === undefined ? p.dFdx().toVar() : null, dy = level === undefined ? p.dFdy().toVar() : null;
  const at = (i: number): Vec4 => {
    const { n, step, dz } = SQUARES[i], size = i === 0 ? vec2(fine.z.mul(2 * n / (n - 1))) : vec2(n * step, n * dz), t = texture(normals, (i === 0 ? p.sub(fine.xy) : i === 1 ? stripPoint(p) : worldPoint(p)).div(size).add(0.5)).depth(int(i));
    // Filter the carved metre grid across adjacent ledges in distant
    // fragments. Explicit samples used for placement keep their true scale.
    const span = softenRibs && i === 0 ? size.div(fine.z.equal(1200).select(float(2.1), float(1))) : size;
    return (dx && dy ? t.grad(dx.div(span), dy.div(span)) : t.level(float(level ?? 0))) as unknown as Vec4;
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
const picture = (f: string, space: THREE.ColorSpace = THREE.SRGBColorSpace) => {
  const t = new THREE.Texture();
  const ready = grab(LAND + f, 'blob').then((b) => (phone && f === 'kind.jpg' ? createImageBitmap(b, { resizeWidth: 1201, resizeHeight: 1201, resizeQuality: 'high' }) : createImageBitmap(b))).then((image) => {
    t.image = image;
    t.needsUpdate = true;
  });
  t.colorSpace = space;
  t.flipY = false;
  ready.catch(error => console.warn(f, error));
  return { texture: linear(t, THREE.MirroredRepeatWrapping), ready };
};
const NEAR = phone ? 2048 : 4096;
const COUNTRY = phone ? 1024 : 2048;
const near = linear(new THREE.DataTexture(null, NEAR, NEAR), THREE.RepeatWrapping);
export const countryPicture = linear(new THREE.DataTexture(null, COUNTRY, COUNTRY));
const far = countryPicture;
// No oblique multi-tap filtering for the 39 m parcel map.
far.anisotropy = 1;
far.colorSpace = THREE.SRGBColorSpace;
const countryReady = grab('./valley/countryCover.bin').then(unpack).then(buffer => {
  if (buffer.byteLength !== 1024 + 2048 ** 2) throw new Error('Bad country palette');
  const palette = new Uint32Array(buffer, 0, 256), pixels = new Uint32Array(COUNTRY ** 2);
  const parcels = PARCELS.d = new Uint8Array(buffer, 1024);
  if (phone) {
    // Average pairs of byte lanes separately. Keep the high resolution
    // indices for scattering without a 16 MB phone-side RGBA staging copy.
    const lanes = 0x00ff00ff;
    for (let i = 0; i < pixels.length; i++) {
      const j = (i & 1023) * 2 + (i >> 10) * 4096;
      const a = palette[parcels[j]], b = palette[parcels[j+1]], c = palette[parcels[j+2048]], d = palette[parcels[j+2049]];
      const lo = (a & lanes) + (b & lanes) + (c & lanes) + (d & lanes);
      const hi = ((a >>> 8) & lanes) + ((b >>> 8) & lanes) + ((c >>> 8) & lanes) + ((d >>> 8) & lanes);
      pixels[i] = ((lo >>> 2) & lanes) | (((hi >>> 2) & lanes) << 8);
    }
  } else for (let i = 0; i < pixels.length; i++) pixels[i] = palette[parcels[i]];
  far.image = { data: new Uint8Array(pixels.buffer), width: COUNTRY, height: COUNTRY };
  far.needsUpdate = true;
});
// Signed coverage survives filtering; neutral field alpha is 128.
export function countryMask(p: Vec2, level?: number): Float {
  const t = texture(far, worldPoint(p).div(80000).add(0.5));
  return (level === undefined ? t : t.level(float(level))).a.mul(2).sub(1).mul(countryShare(p));
}
export const pastStrip = (p: Vec2) => stripEdge(p).sub(HALF);
export const countryShare = (p: Vec2) => smoothstep(HALF - 400, HALF, stripEdge(p));
near.colorSpace = THREE.SRGBColorSpace;
/** Summer pigment and the distant woodland coverage in alpha. */
export function pictureNode(p: Vec2, level?: number): Vec4 {
  // Skip both large surveys in the interior of the local picture. Gradients
  // are taken outside the branch for WebGPU's uniform control flow rule.
  return Fn(() => {
    const local = windowEdge(p).toVar(), edge = stripEdge(p).toVar();
    const dx = level === undefined ? p.dFdx().toVar() : null, dy = level === undefined ? p.dFdy().toVar() : null;
    const read = (map: THREE.Texture, uv: Vec2, size: Vec2) => {
      const t = texture(map, uv);
      return vec4(dx && dy ? t.grad(dx.div(size), dy.div(size)) : t.level(float(level ?? 0)));
    };
    const colour = vec4(0).toVar();
    If(local.greaterThan(HALF - 400), () => {
      If(edge.lessThan(HALF), () => {
        const uv = stripPoint(p).div(20).add(vec2(961.5, 2121.5)).div(vec2(1282, 2962));
        colour.rgb.assign(read(what, uv, vec2(1282*20, 2962*20)).rgb.pow(2.2));
      });
      If(edge.greaterThan(HALF - 400), () => {
        const survey = read(far, worldPoint(p).div(80000).add(.5), vec2(80000)).toVar();
        colour.assign(vec4(mix(colour.rgb, survey.rgb, countryShare(p)), survey.a.mul(2).sub(1).max(0)));
      });
    });
    If(local.lessThan(HALF - 5), () => {
      const rgb = read(near, p.add(HALF).div(2*HALF), vec2(2*HALF)).rgb;
      colour.rgb.assign(mix(colour.rgb, rgb, smoothstep(HALF - 5, HALF - 400, local)));
    });
    return colour;
  })() as unknown as Vec4;
}
// One sampler for all three fields. The near ground already uses all sixteen.
const what = linear(new THREE.DataTexture(null, 1282, 2962));
// The strip photo shares its low RGB bits with colony slots. Years owns alpha.
export function colonyKind(p: Vec2, warp: Vec2, own: Float = float(0)): Float {
  const q = stripPoint(p).div(20).add(vec2(320.5, 840.5));
  const uv = q.add(warp.mul(.34)).add(vec2(own, own.mul(-1)).mul(.58));
  const cell = ivec2(clamp(uv, vec2(0), vec2(640, 1680))).add(ivec2(641, 1281));
  const rgb = textureLoad(what, cell, 0).rgb.mul(255).round().toVar();
  return rgb.r.mod(2).add(rgb.g.mod(2).mul(2)).add(rgb.b.mod(4).mul(4));
}
let sendStrip: (strip: Uint16Array) => void;
const surface = new Promise<Surface>((resolve, reject) => {
  const worker = new Worker(new URL('./surface-worker.ts', import.meta.url), { type: 'module' });
  sendStrip = strip => {
    try { worker.postMessage(strip, [strip.buffer as ArrayBuffer]); }
    catch (error) { fail(error); }
  };
  worker.onmessage = ({ data }: MessageEvent<Surface | { error: string }>) => {
    worker.terminate();
    if (!data || typeof data !== 'object') reject(new Error('Invalid surface reply'));
    else if ('error' in data) reject(new Error(data.error));
    else if (!(data.atlas instanceof Uint8Array) || data.atlas.length !== 1282*2962*4 ||
             !(data.near instanceof Uint8Array) || data.near.length !== NEAR*NEAR*4)
      reject(new Error('Invalid surface dimensions'));
    else resolve(data);
  };
  const fail = (error: unknown) => { worker.terminate(); reject(error); };
  worker.onerror = e => fail(workerError('surface', e));
  worker.onmessageerror = e => fail(workerError('surface', e));
  packedSurface().then(([cover, road]) => worker.postMessage({
    salt: SALT,
    url: new URL(LAND, document.baseURI).href, root: new URL('./valley/', document.baseURI).href, size: NEAR, cover, road,
  })).catch(fail);
});
function mid(p: Vec2, offset: number, level?: number): Vec4 {
  const uv = stripPoint(p).div(20).add(vec2(320.5 + offset, 2121.5)).div(vec2(1282, 2962));
  const t = texture(what, uv);
  return vec4(level === undefined ? t : t.level(float(level)));
}
/** The moving canopy is valid only over installed bands. The strip stores
 * height / 25.5 m. Use the same height thresholds as its baked colour. */
export function canopyNode(cover: { texture: THREE.Texture; extent: number }, p: Vec2, level?: number): Vec4 {
  const t = texture(cover.texture, p.div(cover.extent * 2).add(0.5));
  const known = smoothstep(HALF - 5, HALF - 60, windowEdge(p));
  const shade = smoothstep(20 / 255, 110 / 255, mid(p, 0, level).r).mul(smoothstep(HALF - 5, HALF - 400, stripEdge(p)));
  return moreWood(what,p,mix(vec4(shade, 0, 0, 0), vec4(level === undefined ? t : t.level(float(level))), known));
}
/** What the ground is at `p`: canopy height / 25.5 m, rock, water, scree (0..1 each, soft over 10 m). */
export function groundNode(p: Vec2, level?: number, planting = true): Vec4 {
  const { step } = COVER, size = vec2(1282, 2962).mul(step);
  const uv = vec2(p.x.add(HALF), p.y.add(HALF).div(12800).fract().mul(12800)).add(step / 2).div(size);
  const s = texture(what, uv);
  const local = level === undefined ? s.grad(p.dFdx().div(size), p.dFdy().div(size)) : s.level(float(level));
  const known = smoothstep(HALF - 5, HALF - 60, windowEdge(p)), g = mix(mid(p, 0, level).mul(smoothstep(HALF - 5, HALF - 400, stripEdge(p))), vec4(local), known);
  const h = hillKind(p, level), on = smoothstep(-10, -80, reach(p.sub(fine.xy)).sub(fine.z)).mul(weight);
  // Most explicit-LOD reads are grass, stones and fog within the strip.
  // Avoid a second survey lookup for those. Fragment derivatives stay uniform.
  const wet = level === undefined ? countryMask(p).negate() : Fn(() => {
    const v = float(0).toVar();
    If(pastStrip(p).greaterThan(-400), () => { v.assign(countryMask(p, level).negate()); });
    return v;
  })();
  const water = g.z.max(wet);
  const result=datedGround(what,p,vec4(g.x,mix(g.y,h.x,on),water,mix(g.w,h.y,on)));
  return planting ? vec4(result.xy,riverMask(p,result.z),result.w) : result;
}
export function paintYear(p:Vec2,slope:Float,dist:Float,colour:Vec3,paved:Float,g:Vec4,lean:Vec3,tone:Vec3) {
  quarryColour(what,p,slope,dist,colour,paved,g,lean,tone);
}
const kind = picture('kind.jpg', THREE.NoColorSpace), kinds = kind.texture;
// Observe the surface timeout even while the terrain worker owes us the strip.
export const groundReady: Promise<void> = Promise.all([
  surface, squaresReady, valleyReady, kind.ready, countryReady,
]).then(([data]) => {
  useCountryStep(SQUARES[2].step);
  what.image = { data: data.atlas, width: 1282, height: 2962 };
  near.image = { data: data.near, width: NEAR, height: NEAR };
  what.needsUpdate = near.needsUpdate = true;
});
/** The hill to the metre: bare rock, scree and blocks, how open to the sky (0: deep in a crack). */
function hillKind(p: Vec2, level?: number): Vec3 {
  const t = texture(kinds, p.sub(fine.xy).div(fine.z.mul(2).add(fine.w)).add(0.5));
  return (level === undefined ? t : t.level(float(level))).rgb;
}
export const openness = (p: Vec2): Float => mix(float(1), hillKind(p).z, smoothstep(-10, -80, reach(p.sub(fine.xy)).sub(fine.z)).mul(weight));
/** Metres past the nearest road's edge (below 0: on it; 27.8 = that or more). */
export function roadDistanceNode(p: Vec2, level?: number): Float {
  const s = texture(near, p.add(HALF).div(HALF * 2)), d = (level === undefined ? s : s.level(float(level))).w.mul(255).sub(32).div(8);
  return pastRoad(what,p,mix(float(27.8), d, smoothstep(HALF - 2, HALF - 20, windowEdge(p))));
}

export let uploadYears: (()=>void) | undefined;
export function followLand(renderer: THREE.WebGPURenderer, canopy: THREE.Texture) {
  renderer.initTexture(kinds);
  if(uploadYears)yearFrame.delete(uploadYears);
  uploadYears=yearUploads(renderer,N,heights,normals,what);
  yearFrame.add(uploadYears);
  followFine(renderer, N, heights[0], normals, kinds, phone ? 1201 : 1 + 2 * hill.half / hill.kindStep);
  followBands(renderer, near, what, canopy);
}
