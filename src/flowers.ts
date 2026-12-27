import { pitFloor } from './lake/chalk.ts';
import { dither } from './nanite-lib/gpu/shading.ts';
import { gpuOnly } from './nanite-lib/gpu/gpu-only.ts';
import { verge } from './road.ts';
import { trampled } from './lake/ford.ts';
import { riverMask } from './river/map.ts';
import { pad, pads } from './lake/pads.ts';
// The flowers of the meadow, drawn round the viewer as the grass is (src/grass.ts runs these rings with its own): a compute pass keeps the
// plants of a grid of cells in the world, an indirect draw stands them up. A plant is a stem, a few leaves and a head of florets (small
// petals) set out by the plant's form: up a spike, on an umbel, round a daisy's heart, over a ball, in a froth. Close by 16 sprays, further
// off a few big ones that cover as much, then two; past the last ring the flowers are a tint of the ground (meadowColourAt).
import { pressed } from './life/bugs-nod.ts';
import { rememberFlowers } from './life/bugs-flowers.ts';
import { crownLight } from './light/crowns.ts';
import { floretAtlas } from './ground/floret-atlas.ts';
import { stem as stalkWind } from './meadow/wind.ts';
import * as THREE from 'three/webgpu';
import {
  Fn, If, uniform, instanceIndex, attribute, float, vec2, vec3, vec4, uint, uvec4, int, sin, cos, mix, smoothstep, select, sqrt, hash, texture, varying, storage, mrt, cross,
  normalLocal, normalViewGeometry, cameraProjectionMatrix, cameraViewMatrix, atomicAdd,
} from 'three/tsl';
import { curve, detailPos, viewerPos } from './planet.ts';
import { risen, ARGS, BLADE, bladeSeed, isRep, ringInputs, type KeepContext, type KeepRing } from './grass-keep.ts';
import { canopyNode, groundNode, heightNode, normalNode, steepness } from './ground-map.ts';
import { noiseAt } from './noise-map.ts';
import { rootable } from './ground/stone.ts';
import { vetchAt, VETCH, DAISY, bloomAt, hearts, petals, shapes, speciesAt } from './bloom.ts';
import { floatAsUint, packHalf, uintAsFloat, unpackHalf } from './three-gaps.ts';
import type { Float, Vec2, Vec3, Vec4 } from './types.ts';
import type { ForestUniforms } from './forest/look.ts';

/** The rings: cell (m), radius (m), florets a head; the last has a quarter of the plants, each twice as big. */
export const FLOWER_RINGS = [
  { cell: 0.2, radius: 7, florets: 16, level: 0, thins: false },
  { cell: 0.2, radius: 32, florets: 7, level: 0, thins: true },
  { cell: 0.4, radius: 82, florets: 2, level: 1, thins: false },
];
/** The share of the cells that hold a plant where the flowers stand thickest (25 cells a square metre); as many again are herbs with leaves only, close by. */
const THICK = Number(new URLSearchParams(location.search).get('flowers') ?? 0.94);
// The close mesh has four-card forks, leaves and a cutout atlas.
// Touch uses three forks instead of four.
export const detailedHead = (count: number) => count >= 12;
// Stay within the tile test in grass.ts. Both grids address the same rooted
// plant through leafOf, so the complementary masks can use its true distance.
const OVERLAP = .8;
export type FlowerRing = KeepRing & { florets: number; thins: boolean };

/** Lists the ring's plants: root, half(height, size), half(lean), half(species + 0.5, seed), half(flutter, sky). */
export function buildFlowerPass(ctx: KeepContext, r: FlowerRing, cap: number) {
  const inp = ringInputs(r), listAttr = gpuOnly(cap * BLADE * 4, 4), list = storage(listAttr, 'uvec4', cap * BLADE);
  const ctr = ctx.counters.atomic.element(r.k * ARGS + 1);
  const pass = Fn(() => {
    If(instanceIndex.lessThan(inp.count), () => {
      const { ci, rnd, at, share } = bladeSeed(r, inp, instanceIndex);
      If(rnd(21).lessThan(share.mul(THICK)), () => { // (the rest is settled before any lookup)
        const base = vec3(at.x, heightNode(at).sub(0.02), at.y).toVar(), d = base.sub(detailPos).length().toVar();
        const cv = canopyNode(ctx.cover, at, 0).r, soilMap = groundNode(at, 0, false).toVar(), kind = vec4(soilMap.xy, riverMask(at, soilMap.z), soilMap.w).toVar(), slope = steepness(normalNode(at, 0));
        // (none on the road, in the water and on bare rock; a few between the stones of a scree; hardly any in the wood's shade)
        const stony = smoothstep(0.12, 0.3, kind.w).max(smoothstep(0.55, 0.8, slope)).toVar();
        let soil = rootable(at, kind, slope).max(stony.mul(0.22).mul(float(1).sub(smoothstep(0.3, 0.5, kind.y)))).mul(float(1).sub(smoothstep(0.3, 0.5, kind.z)))
          .mul(float(1).sub(trampled(at, rnd(22).sub(0.5)))).mul(smoothstep(.15, .72, verge(at).gap)).mul(float(1).sub(smoothstep(1, 1.5, slope)));
        const patchEdge = globalThis.window?.pastureAt?.(at).short;
        if (patchEdge) soil = soil.mul(smoothstep(0, 3, patchEdge));
        const shade = smoothstep(0.08, 0.4, cv);
        const room = soil.mul(float(1).sub(shade.mul(0.92)));
        const damp = noiseAt(at.mul(0.48), 0);
        const carpet = detailedHead(r.florets) ? soil.mul(shade).mul(smoothstep(-0.47, 0.05, damp))
          .mul(float(1).sub(smoothstep(0.75, 1, cv).mul(0.54))) : float(0);
        const m = r.thins ? mix(1, 2, smoothstep(r.radius * 0.5, r.radius * 0.92, d)).toVar() : float(r.level ? 2 : 1);
        const stays = r.thins ? select(isRep(ci, 0), float(1), float(4).div(m.mul(m)).sub(1).div(3).clamp(0, 1)) : float(1);
        // Root colonies interrupt an even wash of blooms at walking
        // distance. The same patch controls vigour across all three rings.
        const colony = smoothstep(-0.41, 0.31, damp);
        const patch = vetchAt(at, 0).toVar(), bloom = bloomAt(at, 0, patch);
        // Keep sparse places sparse on the finer grid. Spend the extra
        // plants on the heart of a colony where neighbours overlap.
        const keep = bloom.mul(room).mul(stays).mul(mix(0.48, 1.18, colony))
          .mul(mix(0.64, 1.15, smoothstep(0.44, 0.92, bloom)));
        const behind = inp.view.mul(vec4(curve(base), 1)).z.greaterThan(1);
        const herb = rnd(23).greaterThanEqual(keep).toVar(), leafy = detailedHead(r.florets) ? room.mul(0.18).add(carpet) : float(0);
        const floating = r.level ? float(0) : pads(kind.z.min(soilMap.z), damp, noiseAt(at.mul(0.071).add(95), 0), d).mul(stays).mul(pitFloor(at).oneMinus());
        If(rnd(23).lessThan(keep.add(leafy).max(floating)).and(d.lessThan(r.radius)).and(d.greaterThanEqual(r.inner*OVERLAP)).and(behind.not()), () => {
          const s = speciesAt(at, rnd(24).sub(0.5), stony, patch).toVar(), shape = shapes.element(int(s));
          const age = rnd(25), grown = r.thins || !r.level ? float(1) : float(1).sub(smoothstep(r.radius * 0.7, r.radius, d));
          const woodland = rnd(23).greaterThanEqual(keep.add(room.mul(0.18)));
          const seedling = rnd(29).lessThan(0.095);
          const understory = select(seedling, mix(0.42, 0.77, rnd(26)), select(age.lessThan(0.31), mix(0.09, 0.18, rnd(26)), mix(0.26, 0.52, rnd(26)))).mul(float(1).sub(smoothstep(r.radius * 0.69, r.radius, d)));
          const height = select(woodland, understory, mix(shape.x, shape.y, rnd(26)).mul(mix(0.84, 1.06, colony)).mul(mix(0.75, 1, smoothstep(0, 0.3, age))));
          // Shrink individual heads as the quality share or ring drops them.
          const chance = share.mul(THICK);
          const fade = smoothstep(0, 0.16, chance.sub(rnd(21))).mul(smoothstep(0, 0.13, keep.sub(rnd(23))));
          const size = select(herb, float(0), fade.mul(m).mul(mix(0.26, 1.16, smoothstep(0.04, 0.34, age))).mul(grown));
          const yaw = rnd(27).mul(6.2832), slot = atomicAdd(ctr, uint(1)).toVar(), bits = floatAsUint;
          If(slot.lessThan(uint(cap)), () => {
            list.element(slot.mul(BLADE)).assign(uvec4(bits(base.x), bits(base.y), bits(base.z), packHalf(vec2(height, size))));
            // Zero denotes meadow. Shift moisture out of [-1,1] for woodland herbs.
            const life = packHalf(vec2(select(floating.greaterThan(0), float(-1), select(woodland, damp.add(2), float(0))), age));
            list.element(slot.mul(BLADE).add(1)).assign(uvec4(
              packHalf(vec2(sin(yaw), cos(yaw)).mul(rnd(28).mul(select(woodland, float(1), float(1.45))))), packHalf(vec2(s.add(0.5), rnd(29))),
              packHalf(vec2(rnd(30), float(1).sub(cv.mul(0.3)))), life));
          });
        });
      });
    });
  })().compute(r.tiles * r.tiles * r.S * r.S, [64]);
  if (!r.inner) rememberFlowers(listAttr, r.k);
  return { pass, listAttr, ...inp };
}

/** A plant's vertices: (part: -2 branch, -1 pedicel, 0 stem, 1 leaf, 2 floret, 3 basal strip, 4 petiole; where along it or which one, 0..1; across; along). */
export function flowerGeometry(florets: number): THREE.BufferGeometry {
  const v: number[] = [], idx: number[] = [], stem = detailedHead(florets) ? 8 : florets > 4 ? 2 : 1, leaves = detailedHead(florets) ? 27 : 0;
  for (let i = 0; i <= stem; i++) v.push(0, i / stem, -1, 0, 0, i / stem, 1, 0);
  for (let i = 0; i < stem; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const quad = (part: number, u: number, k: [number, number][]) => {
    const at = v.length / 4;
    for (const [x, y] of k) v.push(part, u, x, y);
    idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  for (let i = 0; i < leaves; i++) {
    // Three segments suffice below the upper nine leaves. The atlas
    // supplies the margin and veins independently of this strip.
    const basal = i >= 9, widths = basal ? [0.36, 1, 1, 0.36] : [0.36, 0.94, 1, 0.94, 0.36];
    for (let j = 0; j < widths.length; j++) {
      const w = widths[j], a = v.length / 4, part = basal ? 3 : 1, t = j / (widths.length - 1);
      v.push(part, i / 9, -w, t, part, i / 9, w, t);
      if (j) idx.push(a - 2, a - 1, a, a - 1, a + 1, a);
    }
  }
  for (let i = 0; i < florets; i++) quad(2, (i + 0.5) / florets, detailedHead(florets) ? [[-1, -1], [1, -1], [1, 1], [-1, 1]] : [[0, -0.95], [0.85, 0.1], [0, 1], [-0.85, 0.1]]);
  if (detailedHead(florets)) for (let i = 0; i < florets; i++) {
    if (i < 3) quad(4, i / 3, [[-1, 0], [1, 0], [1, 1], [-1, 1]]);
    if (i % 4 === 0) quad(-2, (i + 0.5) / florets, [[-1, 0], [1, 0], [1, 1], [-1, 1]]);
    quad(-1, (i + 0.5) / florets, [[-1, 0], [1, 0], [1, 1], [-1, 1]]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('fl', new THREE.Float32BufferAttribute(v, 4));
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((v.length / 4) * 3), 3)); // (unused)
  g.setIndex(idx);
  return g;
}

export function flowerMaterial(r: FlowerRing, listAttr: THREE.StorageBufferAttribute, cap: number, u: Pick<ForestUniforms, 'time' | 'prevTime' | 'wind'>, receivedShadow: unknown, sunDir: THREE.Vector3): THREE.MeshLambertNodeMaterial {
  const sun = uniform(sunDir);
  const share = varying(vec2(0), 'vFlowerShare');
  const tangent = varying(vec3(0), 'vPetalTangent');
  const blade = varying(vec4(0), 'vLeafDetail');
  const vColour = varying(vec3(0), 'vFlower'), vSky = varying(float(1), 'vFlowerSky');
  const vClip = varying(vec4(0, 0, 0, 1), 'vFlowerClip'), vPrev = varying(vec4(0, 0, 0, 1), 'vFlowerPrev');
  const list = storage(listAttr, 'uvec4', cap * BLADE).toReadOnly(), N = r.florets, close = detailedHead(N), up = vec3(0, 1, 0), grow = Math.sqrt(40 / N) * (close ? 1 : 0.85);
  const position = Fn(() => {
    const fl = attribute<'vec4'>('fl', 'vec4'), low = fl.x.equal(3), petiole = fl.x.equal(4), part = select(low, float(1), select(petiole, float(0), fl.x)), along = select(low, fl.y.fract(), fl.y), x = fl.z, y = fl.w;
    const b0 = list.element(instanceIndex.mul(BLADE)), b1 = list.element(instanceIndex.mul(BLADE).add(1)), hs = unpackHalf(b0.w), lean2 = unpackHalf(b1.x), who = unpackHalf(b1.y), misc = unpackHalf(b1.z);
    const base = vec3(uintAsFloat(b0.x), uintAsFloat(b0.y), uintAsFloat(b0.z)).toVar(), height = hs.x.mul(risen.max(0.001)).toVar(), size = hs.y.mul(risen.max(0.001)).toVar(), seed = who.y.toVar();
    const distance = base.sub(detailPos).length();
    const inside = (radius:number) => smoothstep(radius*OVERLAP,radius,distance).oneMinus();
    share.assign(vec2(r.inner ? inside(r.inner) : float(0), inside(r.radius)));
    const i = int(who.x), petal = petals.element(i), heart = hearts.element(i), shape = shapes.element(i), form = petal.w, R = shape.z.mul(size).toVar(), L = shape.w.toVar();
    const axis = (t: Float): Vec3 => vec3(lean2.x, 0, lean2.y).mul(t.mul(t).mul(height).mul(0.28)).add(up.mul(t.mul(height)));
    const eye = viewerPos.sub(base).toVar(), far = eye.length().toVar(), side = vec3(eye.z, 0, eye.x.negate()).normalize();
    // the stem, thin, never under a third of a pixel; the leaves round its lower half
    const life = unpackHalf(b1.w), wood = life.x.greaterThan(0.5);
    const seedling = wood.and(seed.lessThan(0.095));
    const own2 = hash(uint(seed.mul(65535)).add(11));
    // Damp patches favour wood sedge, clearings have a mix of
    // upright lily leaves, paired nettles and low, spreading elder.
    const habit = select(wood, select(life.x.greaterThan(2.32), own2.mul(0.21), own2),
      select(form.equal(1), float(0.1), select(form.equal(0), float(0.34), float(0.61))));
    const formKey = select(seedling, float(0.68), habit);
    blade.assign(vec4(x, y, part, select(part.greaterThan(1.5), form.add(along.mul(0.99)), formKey)));
    const lily = wood.and(formKey.greaterThan(0.83)), sedge = wood.and(formKey.lessThan(0.2));
    const elder = wood.and(formKey.greaterThanEqual(0.2)).and(formKey.lessThan(0.57));
    const nettle = wood.and(elder.or(lily).or(sedge).not());
    const index = along.mul(9).round(), pair = index.div(2).floor(), group = index.div(3).floor();
    const az = select(elder, group.mul(2.4).add(index.mod(3).sub(1).mul(0.91)),
      select(nettle.or(lily), pair.mul(1.57).add(index.mod(2).mul(3.14)), along.mul(21.6)));
    const turn = select(low, fl.y.mul(21.6), az).add(seed.mul(6.2832)), out = vec3(cos(turn), 0, sin(turn));
    const jitter = hash(uint(seed.mul(65535)).add(uint(fl.y.mul(90))));
    const long = mix(0.15, 0.06, along).mul(height.mul(1.6).min(1.2)).mul(seed.mul(0.6).add(0.7));
    const bladeSize = mix(0.039, 0.14, jitter).mul(select(lily.or(sedge), float(1.65), float(1))).min(height.mul(0.88));
    const taper = select(nettle, float(1.1).sub(along.mul(0.38)), float(1));
    const length = select(wood, select(lily.and(index.greaterThan(1)), float(0), bladeSize.mul(taper)), long);
    // Leaf-only stems end at the last occupied node, including opposite pairs.
    const last = select(lily.or(sedge), float(0.09), select(wood, float(0.88), float(0.46444)));
    const stem = axis(select(size.equal(0), along.mul(last), along)).add(side.mul(x.mul(far.mul(0.00035).max(0.0016))));
    const node = select(wood, select(elder, group.mul(0.22).add(0.44),
      select(nettle, pair.mul(0.17).add(0.2), last)), along.mul(0.5).add(0.02));
    const arch = select(wood, select(lily, float(1.8), mix(0.55, 1.45, jitter)), float(0.8));
    const droop = select(lily, float(0.37), select(wood, mix(0.62, 1.22, jitter), float(0.94)));
    const halfWidth = select(wood, select(sedge, float(0.047), select(lily, float(0.155), float(0.29))), mix(0.08, 0.2, formKey));
    // Each triad shares a short petiole at one of three heights.
    const branchTurn = group.mul(2.4).add(seed.mul(6.2832));
    const arm = vec3(cos(branchTurn), 0.46, sin(branchTurn)).mul(height.mul(0.22));
    const elbow = select(elder, arm, vec3(0));
    const fold = x.abs().mul(halfWidth).mul(length).mul(jitter.mul(0.54).sub(0.36));
    const upper = axis(node).add(elbow).add(up.mul(fold)).add(out.mul(y.mul(length).mul(select(lily, float(0.56), float(1)))))
      .add(up.mul(y.mul(float(1).sub(y.mul(droop))).mul(length).mul(arch)))
      .add(vec3(out.z.negate(), 0, out.x).mul(x.mul(length).mul(halfWidth)));
    const span = select(wood, mix(0.084, 0.165, jitter).min(height.mul(1.5)), mix(0.075, 0.24, jitter).mul(float(1).sub(smoothstep(4, 8.5, far))));
    const rosette = out.mul(y.mul(span)).add(vec3(out.z.negate(), 0, out.x).mul(x.mul(span).mul(select(wood, float(0.24), float(0.0085)))))
      .add(up.mul(span.mul(y).mul(select(wood, fl.y.floor().mul(0.52).add(0.55), jitter.mul(0.39).add(0.51)).sub(y.mul(0.78)))));
    // A few blades have a kink past the shoulder. Roll the two
    // margins in opposite directions instead of rotating the whole leaf.
    const twist = jitter.sub(0.5).mul(select(low.and(wood.not()), float(0.013), float(0.41)));
    const crease = smoothstep(0.79, 0.99, jitter).mul(y.sub(0.48).max(0));
    const reach = select(low, span, length);
    const leaf = select(low, rosette, upper).add(up.mul(x.mul(y).mul(twist).sub(crease.mul(0.73)).mul(reach)))
      .sub(out.mul(crease.mul(reach).mul(0.68)));
    // the florets: `n` where one faces, `c` where it sits; `tan` is square to both n and the way out for every form
    const own = hash(uint(along.mul(N)).add(uint(seed.mul(65535)).mul(97))).toVar();
    const daisyRay = form.equal(DAISY).and(along.lessThan(0.55)), a = select(daisyRay, along.mul(11.424), along.mul(N * 2.39996)).add(seed.mul(6.2832)).toVar();
    const rad = vec3(cos(a), 0, sin(a)).toVar(), tan = vec3(a.sin().negate(), 0, a.cos()).toVar();
    const whorl = close ? select(form.equal(0), along.mul(N / 2).floor().add(0.5).div(N / 2), along) : along;
    const top = axis(float(1)).toVar(), climb = float(1).sub(L.div(height.max(0.001)).min(0.8).mul(float(1).sub(whorl))), on = axis(climb).toVar();
    const s = heart.w.mul(size).mul(grow).mul(own.mul(0.5).add(0.75)).toVar();
    const spikeR = R.mul(float(1).sub(along.mul(0.7)));
    // Each four-spray crown needs a rim and a raised centre.
    const row = select(i.equal(VETCH), along.mul(N / 4).fract(), along);
    const ballY = close ? row.mul(0.82).add(0.08) : float(1).sub(along.mul(1.5)), ball = rad.mul(sqrt(float(1).sub(ballY.mul(ballY)).max(0))).add(up.mul(ballY));
    const cloud = R.mul(float(1.15).sub(along)).mul(sqrt(own));
    const n = select(form.equal(0), rad.add(up.mul(0.67)), select(form.equal(3), ball, select(form.equal(4), rad.mul(mix(0.24, 0.83, own)).add(up.mul(0.85)), rad.mul(0.3).add(up)))).normalize().toVar();
    const spoke = along.mul(N / 5).floor().mul(2.4).add(seed.mul(6.28));
    const umbel = close ? vec3(cos(spoke), 0, sin(spoke)).mul(R.mul(0.72)).add(rad.mul(R.mul(0.31)))
      : rad.mul(R.mul(sqrt(along)));
    // Four sprays share a fork. The final fork crowns the main stem.
    const fork = along.mul(N / 4).floor(), level = fork.div(Math.max(1, N / 4 - 1));
    const heading = fork.mul(2.4).add(seed.mul(6.28)), lower = float(1).sub(level);
    const junction = axis(float(1).sub(L.div(height.max(0.001)).min(0.8).mul(lower)));
    const hub = junction.add(vec3(cos(heading), 1.03, sin(heading)).mul(R.mul(lower).mul(0.82)));
    const spray = close ? hub.add(rad.mul(s.mul(1.29))).add(up.mul(s.mul(own.mul(1.92).add(0.26))))
      : on.add(rad.mul(cloud)).add(up.mul(cloud.mul(0.4)));
    // The four existing forks carry separate little crowns. Keep their
    // centres inside the envelope of the coarser seven-spray head.
    const vetch = i.equal(VETCH);
    const crown = close ? hub.add(ball.mul(s.mul(1.48))) : top.add(ball.mul(R)).sub(up.mul(L.mul(0.34)));
    const c = select(vetch, crown, select(form.equal(0), on.add(rad.mul(spikeR)),
      select(form.equal(1), top.add(umbel).sub(up.mul(L.mul(along))),
        select(form.equal(DAISY), top.add(rad.mul(select(daisyRay, R.mul(0.58), R.mul(0.3).mul(sqrt(along.sub(0.55).max(0).div(0.45)))))).add(up.mul(select(daisyRay, float(0), float(0.003)))),
          select(form.equal(3), top.add(ball.mul(R).mul(close ? 0.7 : 1)), spray))))).toVar();
    const half = select(daisyRay, vec2(R.mul(close ? 0.15 : 0.5), R.mul(0.52)), vec2(s, s).mul(select(form.equal(4), float(1.42), select(form.equal(0), float(1.4).sub(along.mul(along).mul(0.55)), float(0.82))))).mul(select(form.equal(0).and(!close), vec2(1, 1.7), vec2(1, 1)));
    const away = cross(tan, n).normalize(); // (out along the floret: a ray's length)
    // Positive V points to the hood on upright flowers. Keep relief
    // attached to the card when the camera orbits it.
    if (close) tangent.assign(cameraViewMatrix.mul(vec4(select(part.equal(1), vec3(out.z.negate(), 0, out.x), tan), 0)).xyz);
    const floret = c.add(tan.mul(x.mul(half.x))).add(away.mul(select(form.equal(DAISY), y.negate(), y).mul(half.y)));
    // A tapered pedicel joins each floret to the main axis, even in the wind.
    const branch = part.lessThan(-1.5);
    const root = select(form.equal(1), top.sub(up.mul(L.mul(1.4))), select(form.equal(3).or(form.equal(DAISY)), top, on));
    const forked = form.equal(4).or(vetch);
    const joint = select(forked, select(branch, junction, hub), root);
    const end = select(branch, select(forked, hub, root), c);
    const stalk = close ? pedicel(joint, end, eye, x, y, size) : stem;
    const plant = close ? select(part.lessThan(0.5), select(part.lessThan(0), stalk, stem), select(part.lessThan(1.5), leaf, floret))
      : select(part.lessThan(1.5), stem, floret);
    const twig = axis(node).add(elbow.mul(y)).add(side.mul(x.mul(select(elder, float(0.00105), float(0)))));
    const local = (close ? select(petiole, twig, plant) : plant).toVar();
    const fallen = wood.and(low).and(fl.y.greaterThan(2.5));
    if (close) If(fallen, () => { local.assign(curledLeaf(base, out, height, jitter, x, y, twist)); });
    const floating = life.x.lessThan(0), padTint = vec3(0).toVar();
    if (!r.level) If(floating, () => {
      pad(fl, N, seed, life.y, local, padTint);
      blade.assign(vec4(0));
    });
    const t = select(fallen.or(floating), float(0), local.y.div(height.max(0.001)).clamp(0, 1.2));
    const windAt = (time: Float): Vec3 => {
      const sway = stalkWind(base.xz, time, misc.x.fract(), float(.82), u.wind.mul(seed.mul(.52).add(.7)), height, true);
      const bend = sway.mul(t.mul(t).mul(height));
      if (!close) return bend;
      // The centre stays pinned to the pedicel, only the rim flicks up.
      const rim = select(part.greaterThan(1.5), x.mul(x).add(y.mul(y)), float(0));
      const flutter = sin(time.mul(23).add(seed.mul(31)).add(along.mul(37))).mul(rim);
      return bend.add(n.mul(flutter.mul(half.y).mul(sway.x.abs().add(u.wind.mul(.035))).mul(.42)));
    };
    if (close) {
      const weight = pressed.z.mul(float(1).sub(smoothstep(0.001, 0.012, base.xz.sub(pressed.xy).length())));
      local.y.subAssign(weight.mul(t).mul(t));
    }
    const world = curve(base.add(local).add(windAt(u.time)));
    normalLocal.assign(select(part.lessThan(1.5), up.add(out.mul(y.sub(0.44).mul(part).mul(1.6))).add(vec3(out.z.negate(), 0, out.x).mul(x.mul(0.38).sub(twist.mul(y)))), mix(n, up, 0.35)).normalize());
    // a floret darkens into its base and differs from its neighbour; a daisy's disc is its heart
    const disc = form.equal(DAISY).and(along.greaterThan(0.55)).and(part.greaterThan(1.5));
    const fresh = mix(heart.rgb, petal.rgb, select(disc, float(0), smoothstep(-0.9, 0.1, y))).mul(own.mul(0.4).add(0.8)).mul(seed.mul(0.3).add(0.85));
    const pink = mix(fresh, vec3(1, 0.84, 0.92), own.mul(0.32)).mul(vec3(1.57, 1.24, 1.14));
    const bloom = bloomColour(select(vetch, pink, fresh), form, along, life.y, own);
    const green = mix(vec3(0.12, 0.2, 0.06), vec3(0.3, 0.38, 0.13), part.max(0).mul(0.5).add(along.mul(0.6))).mul(seed.mul(0.4).add(0.8));
    const foliageTint = mix(vec3(0.098, 0.215, 0.047), vec3(0.235, 0.395, 0.088), seed)
      .mul(along.add(0.47)).mul(jitter.mul(0.38).add(0.8));
    const young = select(part.lessThan(0.5), vec3(0.22, 0.14, 0.072), vec3(0.17, 0.38, 0.055).mul(along.add(0.51)));
    const albedo = select(part.lessThan(1.5), select(seedling, young, select(wood, foliageTint.mul(select(low, float(0.72), float(1))), green)), bloom);
    const fading = smoothstep(0.956, 1, jitter).mul(float(1).sub(along));
    const senescent = mix(albedo, vec3(0.34, 0.255, 0.058), fading);
    const dry = mix(vec3(0.125, 0.096, 0.069), vec3(0.29, 0.128, 0.029), jitter);
    const straw = mix(vec3(0.087, 0.115, 0.038), vec3(0.245, 0.188, 0.104), own);
    const live = select(wood.and(part.equal(1)), senescent, albedo);
    const tint = select(fallen, dry, select(low.and(wood.not()), straw, live));
    vColour.assign(scatter(tint, eye, sun, part));
    if (!r.level) If(floating, () => {
      normalLocal.assign(up);
      vColour.assign(padTint);
    });
    vSky.assign(misc.y);
    vColour.mulAssign(crownLight(misc.y));
    const seen = cameraProjectionMatrix.mul(cameraViewMatrix); // (the TAA's motion vectors)
    vClip.assign(seen.mul(vec4(world, 1)));
    vPrev.assign(seen.mul(vec4(curve(base.add(local).add(windAt(u.prevTime))), 1)));
    return world;
  })();
  const mat = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  mat.positionNode = position;
  const sample = dither();
  mat.maskNode = sample.greaterThanEqual(share.x).and(sample.lessThan(share.y));
  mat.colorNode = vColour;
  if (close) shadeClose(mat, blade, tangent, vColour);
  mat.aoNode = vSky;
  if (!close) mat.normalNode = normalViewGeometry; // (the same light on both faces: a petal lets it through)
  mat.receivedShadowNode = receivedShadow as typeof mat.receivedShadowNode;
  mat.mrtNode = mrt({ wind: vec4(vClip.xy.div(vClip.w).sub(vPrev.xy.div(vPrev.w)).mul(vec2(0.5, -0.5)), 0, 1) });
  return mat;
}


function shadeClose(mat: THREE.MeshLambertNodeMaterial, blade: Vec4, tangent: Vec3, vColour: Vec3) {
  const x = blade.x.abs(), y = blade.y, leaf = blade.z.sub(1).abs().lessThan(0.4);
  mat.alphaTest = 0.5;
  const petal = blade.z.greaterThan(1.5);
  const notch = float(1).sub(smoothstep(0, 0.23, x)).mul(smoothstep(0.57, 0.92, y)).mul(0.42);
  const outside = x.mul(x).add(y.mul(y)).add(notch).greaterThan(y.mul(0.32).add(0.76));
  const kind = blade.w.floor(), pea = kind.equal(3);
  const spray = petal.and(kind.notEqual(DAISY));
  const flowerUV = vec2(blade.w.fract().mul(4).floor(), select(pea, float(1), select(kind.equal(0), float(2), float(0)))).add(blade.xy.mul(0.5).add(0.5)).mul(0.25);
  const leafUV = vec2(blade.w.mul(4).floor().min(3).add(blade.x.mul(0.5).add(0.5)), y.add(3)).mul(0.25);
  const tex = texture(floretAtlas(), select(leaf, leafUV, flowerUV)).toVar();
  const ink = tex.rgb.div(tex.a.max(0.03));
  const masked = spray.or(leaf);
  mat.opacityNode = select(masked, tex.a.mul(select(leaf, float(1), float(1.85))), select(petal.and(outside), float(0), float(1)));
  const slope = ink.xy.sub(0.5).mul(select(masked, float(1.08), float(0)));
  mat.normalNode = normalViewGeometry.add(tangent.mul(slope.x)).add(cross(tangent, normalViewGeometry).mul(slope.y)).normalize();
  const underside = normalViewGeometry.z.lessThan(0);
  const shade = ink.z.mul(1.42).mul(y.mul(0.39).add(blade.x.mul(0.12)).add(0.71));
  const guide = smoothstep(0.88, 0.99, ink.z).mul(select(spray.and(kind.equal(0)), float(0.56), float(0)));
  const corolla = ink.z.mul(select(underside, float(1.34), float(1.56)));
  const folds = sin(x.mul(17).sub(y.mul(3))).mul(0.09).add(y.mul(0.23)).add(0.9);
  mat.colorNode = mix(vColour, vec3(0.82, 0.75, 0.63), guide)
    .mul(mix(1, corolla, select(spray, float(1), float(0))))
    .mul(select(leaf, shade, select(petal, folds, float(1))));
}

function bloomColour(fresh: Vec3, form: Float, along: Float, age: Float, own: Float): Vec3 {
  // Spikes open from below. A pale growing tip and spent lower
  // lips break up the column before the whole plant dries out.
  const bud = smoothstep(0.69, 1, along).mul(float(1).sub(age.mul(0.54)));
  const open = select(form.equal(0), mix(fresh, vec3(0.41, 0.4, 0.185), bud), fresh);
  return mix(open, vec3(0.35, 0.235, 0.093), smoothstep(0.77, 1.04, age.add(own.sub(0.5).mul(0.17))));
}

function pedicel(joint: Vec3, end: Vec3, eye: Vec3, x: Float, y: Float, size: Float): Vec3 {
  // A horizontal branch can be parallel to the stem billboard.
  // Face each ribbon separately and keep its tip wide enough for TAA.
  const across = cross(end.sub(joint), eye);
  const ribbon = across.div(across.length().max(0.00001));
  return mix(joint, end, y).add(ribbon.mul(x.mul(size).mul(mix(0.0012, 0.00067, y))));
}

// Replace the last four basal strips with dry leaves. Only these
// strips sample terrain, following slopes without moving in the wind.
function curledLeaf(base: Vec3, out: Vec3, height: Float, jitter: Float, x: Float, y: Float, twist: Float): Vec3 {
  const extent = mix(0.05, 0.08, jitter).mul(smoothstep(0, 0.075, height));
  const centre = out.mul(jitter.mul(0.24).add(0.055));
  const offset = out.mul(y.sub(0.5)).add(vec3(out.z.negate(), 0, out.x).mul(x.mul(0.27))).mul(extent);
  const curl = y.sub(0.42).abs().pow(2).mul(0.56).add(x.mul(twist)).mul(extent);
  const q = centre.add(offset);
  return vec3(q.x, heightNode(base.xz.add(q.xz)).sub(base.y).add(0.002).add(curl), q.z);
}

function scatter(tint: Vec3, eye: Vec3, sun: Vec3, part: Float): Vec3 {
  // Thin tissue scatters light back towards the eye. Modulate
  // albedo so canopy shadow still attenuates the transmitted light.
  const back = eye.normalize().dot(sun).negate().max(0);
  const glint = eye.normalize().add(sun).normalize().dot(normalLocal).max(0).pow(9);
  const tissue = part.greaterThan(0.5);
  return select(tissue, tint.mul(back.mul(0.43).add(1)).add(vec3(0.032, 0.039, 0.048).mul(glint)), tint);
}
