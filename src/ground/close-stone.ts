// The rock within arm's reach: three kinds of ground 1.6 m a tile (reef limestone, a bed full of shells, chips) with their height, so
// the view ray meets the relief itself, the holes and edges shade each other from the sun, and lichen grows over it by its own map.
// Nothing of it is a picture: the forge (../forge) makes the tiles on the card from the world's seed as the page starts.
// The tiles are laid on the side the ground faces, along its real slope: nothing stretches on a steep rib.
import { barren } from '../lake/chalk.ts';
import * as THREE from 'three/webgpu';
import { Break, If, Loop, abs, float, fract, int, log2, max, min, mix, normalize, positionWorld, select, smoothstep, sqrt, texture, uniform, vec2, vec3, cameraPosition, vec4 } from 'three/tsl';
import type { Float, Vec2, Vec3, Vec4 } from '../types.ts';
import { noiseAt } from '../noise-map.ts';
import { footprint } from '../nanite-lib/index.ts';
import { lightDirection } from '../sky/hours.ts';
import { KINDS, LAYERS, forge } from '../forge/forge.ts';
import { gpuBackend, gpuTexture } from '../nanite-lib/three-gaps.ts';
import { SEED } from '../seed.ts';
import { touch } from '../crew.ts';

const params = new URLSearchParams(location.search), PHONE = touch;
const pale = params.get('scree') !== '0';
const small = PHONE || ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) < 8;
const SIZE = Number(params.get('closesize') ?? (small ? 1024 : 2048));
/** m: past this the hill's own tiles carry the rock alone. */
export const CLOSE = Math.max(0.01, Number(params.get('close') ?? 42));
export const SCREE_END = CLOSE * 1.48;
const WIDE = 4.3, TILE = 1.6;
/** Relief in metres and mean colour (linear) of each kind: weathered reef, knobbly crust, a bed full of shells, chips. */
const REEF = 0, CRUST = 1, FOSSIL = 2, SCREE = 3;
const DEPTH = [0.04, 0.04, 0.03, 0.05], MEAN = [vec3(0.56, 0.54, 0.49), vec3(0.53, 0.495, 0.425), vec3(0.56, 0.54, 0.49), vec3(0.5, 0.47, 0.42)]; // (the crust's mean is a little under its own: it stays warmer)
/** A layer a kind (colour, height in the alpha), then the slopes of two kinds a layer, then the lichen (grain in the alpha). */
const COUNT = KINDS.length, LICHEN = LAYERS - 1;
/** How much of the sun a surface of normal `n` can get at all: its bumps get none where it is turned away itself. */
export const sunward = (n: Vec3): Float => smoothstep(-0.05, 0.1, n.dot(lightDirection));

/** Steps down the view ray and towards the sun (auto quality: src/low-tiers.ts); 0 = no relief. */
export const closeSteps = uniform(Number(params.get('closesteps') ?? (PHONE ? 8 : 24))), closeSun = uniform(Number(params.get('closesun') ?? (PHONE ? 4 : 8)));
/** 0 until the rock is made, then eased to 1. */
const arrived = uniform(0);

const tiles = new THREE.StorageArrayTexture(SIZE, SIZE, LAYERS);
tiles.colorSpace = THREE.NoColorSpace;
tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
tiles.minFilter = THREE.LinearMipmapLinearFilter;
tiles.generateMipmaps = true;
Object.assign(tiles, { mipmapsAutoUpdate: false }); // (the forge makes them; three's types do not know the switch)
tiles.anisotropy = 4;

/** Makes the rock while the page is loading (`live`: somebody is already walking; then a little a frame), and eases it in. */
export async function loadCloseStone(renderer: THREE.WebGPURenderer, live: () => boolean): Promise<string> {
  if (params.get('close') === '0') return 'off';
  renderer.initTexture(tiles);
  const r = await forge(gpuBackend(renderer).device, gpuTexture(renderer, tiles), SEED, live);
  const t0 = performance.now(), step = (): void => { arrived.value = Math.min(1, (performance.now() - t0) / 900); if (arrived.value < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
  return `forged from seed ${SEED} in ${r.ms} ms, ${r.strips} strips`;
}

/** What the near rock is at a pixel; the variables live outside the branch it is computed in. */
export interface Close { on: Float; colour: Vec3; lean: Vec3; height: Float; sun: Float; open: Float; moss: Float; garden: Vec4 }
export const closeVars = (): Close => ({ on: float(0).toVar(), colour: vec3(1).toVar(), lean: vec3(0).toVar(), height: float(0.5).toVar(), sun: float(1).toVar(), garden: vec4(0).toVar(), moss: float(0).toVar(), open: float(1).toVar() });

const linear = (t: Vec3): Vec3 => t.mul(t).mul(t.mul(0.305).add(0.695)); // (sRGB to linear, near enough)

/**
 * Lays the near rock into `o`: `colour` over the tile's mean, with the lichen in it as a share of white; `lean` to add to the normal
 * `n`; `sun` how much of the sun gets past the relief; `open` how open to the sky. `chips`: scree rather than rock. Inside a Fn, in a
 * branch: `w`, `dx`, `dy` are the world position and its derivatives, taken before it.
 */
export function layClose(o: Close, w: Vec3, dx: Vec3, dy: Vec3, n: Vec3, chips: Float, dist: Float, footWet: Float = float(0)): void {
  // Keep the same chip positions and normals past the parallax range.
  const reach = mix(float(CLOSE), float(SCREE_END), chips);
  o.on.assign(float(1).sub(smoothstep(reach.mul(0.55), reach, dist)).mul(arrived));
  // (by the smooth normal, never the drawn triangle's: a picture that changes sides along a triangle's edge shows the triangle)
  const lay = n, e = noiseAt(w.xz.mul(1.9).add(w.y), 0).mul(0.05).toVar();
  const an = abs(lay).add(vec3(e, e.negate(), e.mul(0.5))).mul(seen(dx, dy)).toVar(), eye = normalize(cameraPosition.sub(positionWorld)).toVar(), sunDir = lightDirection;
  // the side the ground faces, and the next one, wanted only where the two are near equal
  const top = an.y.greaterThanEqual(max(an.x, an.z)), east = an.x.greaterThanEqual(an.z);
  const first = select(top, vec3(0, 1, 0), select(east, vec3(1, 0, 0), vec3(0, 0, 1))).toVar();
  const second = select(top, select(east, vec3(1, 0, 0), vec3(0, 0, 1)), select(an.y.greaterThan(select(east, an.z, an.x)), vec3(0, 1, 0), select(east, vec3(0, 0, 1), vec3(1, 0, 0)))).toVar();
  const turn = smoothstep(0.13, -0.13, an.dot(first).sub(an.dot(second))).toVar(); // (0: the first side alone, .5 on the line, where the two change places)
  // patches of ground take the tile from another place, turned: no repeat to see
  // (each side numbers its patches by its own axes, whichever of the two is first)
  const patches = (side: Vec3): Float => noiseAt(vec2(select(side.x.greaterThan(0.5), w.z, w.x), select(side.y.greaterThan(0.5), w.z, w.y)).div(TILE * 1.9), 0).mul(0.75).add(0.5).mul(7).add(20);
  const l = patches(first).toVar(), l0 = l.floor().toVar(), across = smoothstep(0.4, 0.6, l.fract()).toVar(), other = patches(second).add(0.5).floor().toVar();
  const colour = vec3(0).toVar(), lean = vec3(0).toVar(), height = float(0).toVar(), sun = float(0).toVar(), sum = float(0).toVar();
  const foot = footprint().toVar(), flat = smoothstep(CLOSE * 0.7, CLOSE * 0.25, dist).toVar();
  // Long-term exposure depends on aspect, never the time of day.
  const habitat = noiseAt(w.xz.mul(0.85).add(w.y.mul(0.46)), 0).mul(0.32)
    .sub(n.z.mul(0.51)).add(n.y.mul(0.21)).add(footWet).sub(pale ? .57 : .34).toVar();
  const growth = float(1).sub(chips.mul(0.88)).mul(smoothstep(-0.25, 0.09, habitat)).mul(float(1).sub(smoothstep(9, 18, dist))).toVar();
  const white = smoothstep(-0.57, -0.02, habitat.add(0.16)).mul(float(1).sub(smoothstep(5, 11, dist))).toVar();
  const level = smoothstep(0.72, 0.97, n.y).toVar();
  const headroom = growth.mul(level.mul(0.017).add(0.04)).add(white.mul(0.003)).toVar();
  const moss = float(0).toVar(), gardenHit = vec4(0).toVar();
  Loop(3, ({ i }) => {
    const j = float(i).toVar(), share = select(j.lessThan(0.5), float(1).sub(across).mul(float(1).sub(turn)), select(j.lessThan(1.5), across.mul(float(1).sub(turn)), turn)).toVar();
    If(share.greaterThan(0.05), () => {
      const side = select(j.lessThan(1.5), first, second).toVar(), patch = select(j.lessThan(0.5), l0, select(j.lessThan(1.5), l0.add(1), other)).toVar();
      // (each patch is of one kind: their seams are the patches' own)
      const m8 = patch.sub(patch.div(8).floor().mul(8)).toVar(), kind = select(chips.greaterThan(0.5), float(SCREE), select(m8.equal(1), float(FOSSIL), select(m8.equal(2).or(m8.equal(5)).or(m8.equal(6)), float(CRUST), float(REEF)))).toVar();
      const depth = select(kind.greaterThan(2.5), float(DEPTH[SCREE]), select(kind.greaterThan(1.5), float(DEPTH[FOSSIL]), float(DEPTH[REEF]))), mean = select(kind.greaterThan(2.5), MEAN[SCREE], select(kind.equal(1), MEAN[CRUST], MEAN[REEF])).toVar();
      const isTop = side.y.greaterThan(0.5);
      // u to the right, v down the picture; turned in their plane: any way on top, a little on a wall
      const u0 = select(side.x.greaterThan(0.5), vec3(0, 0, 1), vec3(1, 0, 0)), v0 = select(isTop, vec3(0, 0, 1), vec3(0, -1, 0));
      const a = fract(patch.mul(0.618).add(0.13)).sub(0.5).mul(select(isTop, float(6.283), float(0.5))).toVar(), ca = a.cos(), sa = a.sin();
      const U = u0.mul(ca).add(v0.mul(sa)).toVar(), V = v0.mul(ca).sub(u0.mul(sa)).toVar();
      const off = vec2(patch.mul(12.9898).sin().mul(43.7585).fract(), patch.mul(78.233).sin().mul(43.7585).fract());
      // Change scale per patch so the relief never slides. Parallax in tile
      // units stays constant as the depth scales with the chip diameter.
      const span = mix(float(TILE), mix(float(1.05), float(3.85), fract(patch.mul(0.618))), chips).toVar();
      const uv = vec2(w.dot(U), w.dot(V)).div(span).add(off).toVar();
      const gx = vec2(dx.dot(U), dx.dot(V)).div(span).mul(foot).toVar(), gy = vec2(dy.dot(U), dy.dot(V)).div(span).mul(foot).toVar();
      const lod = log2(max(sqrt(gx.length().mul(gy.length())).mul(SIZE), 1)).toVar();
      const layer = int(kind).toVar();
      const garden = (q: Vec2) => texture(tiles, q).depth(int(LICHEN)).level(lod);
      const cushion = (m: Vec4, rock: Float) => {
        const wet = m.z.add(habitat).add(float(0.52).sub(rock).mul(0.42));
        return smoothstep(0.56, 1.08, wet).mul(m.z.mul(0.75).add(0.25)).mul(growth);
      };
      // Cracked plates stand 1–3 mm proud. Pale thalli on the level
      // parts of wet mats can overtop their green neighbours.
      const lift = (m: Vec4, rock: Float, pad: Float = cushion(m, rock).toVar()) => {
        const twig = smoothstep(0.15, 0.5, m.x).mul(level).mul(smoothstep(0.05, 0.22, pad));
        const spore = smoothstep(0.89, 0.99, m.w).mul(smoothstep(0.16, 0.37, pad));
        return pad.mul(0.037).add(m.x.mul(white).mul(0.003)).add(twig.mul(0.017))
          .add(m.w.mul(0.003).mul(pad)).add(spore.mul(0.01));
      };
      const h = (q: Vec2): Float => {
        const stone = texture(tiles, q).depth(layer).level(lod).a.toVar();
        If(white.max(growth).greaterThan(0.001), () => { stone.addAssign(lift(garden(q), stone).div(depth)); });
        return stone;
      };
      // a metre under the ground, along the tile's own axis, moves a ray this far over the tile, whatever the slope
      const facing = lay.dot(side).abs().toVar(), slideBy = (d: Vec3, least: number): Vec2 => vec2(d.dot(U), d.dot(V)).mul(facing).div(max(d.dot(lay), least)).div(TILE);
      const deep = depth.mul(flat).toVar(), hit = uv.toVar(), down = float(0).toVar();
      If(closeSteps.greaterThan(0).and(deep.greaterThan(0.001)).and(share.greaterThan(0.22)), () => { // (a patch fading out keeps its picture, flat)
        const slide = slideBy(eye, 0.18).negate().mul(deep).toVar(), steps = max(4, closeSteps.mul(0.64).mul(mix(float(1), float(0.45), eye.dot(lay).clamp(0, 1))).mul(mix(float(1), float(0.5), smoothstep(3, 14, dist))).floor()).toVar();
        // Extend the top of the ray without shifting the old stone datum.
        const extra = headroom.div(depth).toVar();
        const layerH = extra.add(1).div(steps).toVar(), before = float(0).toVar();
        Loop(32, ({ i: s }) => {
          If(float(s).greaterThan(steps), () => Break());
          const ray = float(s).mul(layerH).sub(extra), under = float(1).sub(h(uv.add(slide.mul(ray)))).toVar(), g = under.sub(ray).toVar(); // (> 0: the ray is still above the ground)
          If(g.lessThanEqual(0), () => {
            // between the last two layers by their gaps, then twice halved
            const lo = max(ray.sub(layerH), extra.negate()).toVar(), hi = ray.toVar(), guess = mix(lo, hi, before.div(max(before.sub(g), 1e-4))).toVar();
            for (let k = 0; k < 2; k++) {
              const at = float(1).sub(h(uv.add(slide.mul(guess)))).sub(guess);
              If(at.greaterThan(0), () => { lo.assign(guess); }).Else(() => { hi.assign(guess); });
              guess.assign(lo.add(hi).mul(0.5));
            }
            down.assign(guess);
            Break();
          });
          before.assign(g);
          down.assign(ray);
        });
        hit.assign(uv.add(slide.mul(min(down, 1))));
      });
      const c = texture(tiles, hit).depth(layer).grad(gx, gy).toVar(), both = texture(tiles, hit).depth(int(kind.mul(0.5).floor().add(COUNT))).grad(gx, gy).toVar(), t = select(kind.equal(1).or(kind.equal(3)), both.zw, both.xy).mul(2).sub(1).toVar();
      const colony = garden(hit).toVar(), pad = cushion(colony, c.a).toVar(), riseAtHit = lift(colony, c.a, pad).div(depth).toVar();
      gardenHit.addAssign(colony.mul(share));
      moss.addAssign(pad.mul(share));
      // the sun's way out of the relief: how far something on it stands above the ray
      const lit = float(1).toVar(), high = sunDir.dot(lay);
      If(closeSun.greaterThan(0).and(deep.greaterThan(0.001)).and(high.greaterThan(0.02)).and(dist.lessThan(16)).and(share.greaterThan(0.22)), () => {
        const here = float(1).sub(c.a).add(headroom.div(depth).sub(riseAtHit)).toVar(), way = slideBy(sunDir, 0.12).mul(deep).toVar(), dark = float(0).toVar();
        Loop(12, ({ i: s }) => {
          const q = float(s).add(0.7).div(closeSun.mul(0.75).max(1));
          If(q.greaterThan(1), () => Break());
          const rise = here.mul(q.mul(q)); // (closer steps at the foot of what throws the shadow)
          dark.assign(max(dark, h(hit.add(way.mul(rise))).sub(c.a.add(riseAtHit).add(rise)).sub(0.015).mul(mix(float(16), float(5), q))));
        });
        lit.assign(mix(float(1).sub(dark.clamp(0, 1)), float(1), smoothstep(9, 16, dist)));
      });
      t.mulAssign(select(kind.equal(FOSSIL), float(1.6), float(1))); // (shells weather out of the stone: they should catch the eye)
      const slope = t.div(sqrt(max(float(1).sub(t.dot(t)), 0.08))).toVar(), tone = linear(c.rgb).div(mean).toVar();
      // (and paler or darker than the stone by more than the picture has it)
      tone.assign(mix(tone, tone.mul(tone.dot(vec3(0.33))), select(kind.equal(FOSSIL), float(0.7), float(0))));
      If(riseAtHit.greaterThan(0.002), () => {
        const e = 0.0016;
        const grad = (delta: Vec2) => lift(garden(hit.add(delta)), c.a).sub(riseAtHit.mul(depth));
        const tilt = vec2(grad(vec2(e, 0)), grad(vec2(0, e))).mul(1 / (e * TILE));
        slope.assign(slope.mul(float(1).sub(pad.mul(0.7))).add(tilt.clamp(-0.65, 0.65).mul(vec2(-1, 1))));
      });
      // the same reef once more, WIDE times larger: pits, cracks and swells of a hand to a metre, between the tile and the hill's own relief
      If(chips.lessThan(0.5), () => {
        const q = uv.div(WIDE).add(0.37), qx = gx.div(WIDE), qy = gy.div(WIDE), s = texture(tiles, q).depth(int(COUNT)).grad(qx, qy).xy.mul(2).sub(1).toVar();
        slope.addAssign(s.div(sqrt(max(float(1).sub(s.dot(s)), 0.15))).mul(0.46));
        tone.mulAssign(smoothstep(0.3, 0.72, texture(tiles, q).depth(int(REEF)).grad(qx, qy).a).mul(0.45).add(0.6));
      });
      colour.addAssign(tone.mul(share));
      lean.addAssign(U.mul(slope.x).sub(V.mul(slope.y)).mul(facing).mul(share));
      height.addAssign(c.a.mul(share));
      sun.addAssign(lit.mul(share));
      sum.addAssign(share);
    });
  });
  const k = float(1).div(max(sum, 0.01));
  o.moss.assign(moss.mul(k));
  o.garden.assign(gardenHit.mul(k));
  o.colour.assign(mix(vec3(1), colour.mul(k), o.on));
  o.lean.assign(lean.mul(k).mul(o.on));
  o.height.assign(mix(float(0.5), height.mul(k), o.on));
  o.sun.assign(mix(float(1), sun.mul(k), o.on));
  o.open.assign(mix(float(1), smoothstep(-0.05, 0.6, height.mul(k)).mul(0.7).add(0.3), o.on));
}

/** How much of each axis' picture the drawn triangle can carry: one that sees it edge-on would smear it into streaks (`k` near 0). */
const seen = (dx: Vec3, dy: Vec3): Vec3 => smoothstep(vec3(0.05), vec3(0.25), abs(dx.cross(dy).normalize()));

/** Lichen and moss on the rock's colour: white and grey-green crusts, a few orange rounds, a black film in the damp, moss in the hollows of the shaded side. */
export function growLichen(o: Close, colour: Vec3, w: Vec3, n: Vec3, share: Float, dist: Float): void {
  // Colour and height must meet at the same hit, even at grazing angles.
  const m = o.garden;
  const grain = m.w.mul(1.5).add(0.25).toVar();
  const a = noiseAt(w.xz.mul(0.37).add(w.y.mul(0.2)), 0).toVar(), b = noiseAt(w.xz.mul(1.15).add(vec2(5, 11)), 0).toVar(), shaded = n.z.negate().mul(0.6).add(a.mul(0.5)).toVar();
  const on = share.mul(o.on).mul(barren(w.xz).oneMinus()).mul(float(1).sub(smoothstep(CLOSE * 0.6, CLOSE, dist))).toVar();
  // (whole faces are bare, others overgrown)
  const grown = smoothstep(-0.15, 0.22, a.add(b.mul(0.35))).toVar();
  const crust = m.x.mul(smoothstep(-0.45, 0.1, a.add(b.mul(0.4)))).mul(on), film = smoothstep(0.63, 0.92, m.z).mul(smoothstep(-0.35, 0.35, shaded.sub(b.mul(0.3)))).mul(on).mul(0.8), old = smoothstep(0.38, 0.85, m.y.sub(a.mul(0.45)).add(0.12)), orange = smoothstep(0.17, 0.42, m.y).mul(grown).mul(on);
  colour.assign(mix(colour, vec3(0.095, 0.09, 0.08).mul(grain), film));
  // (white rounds with a thin dark rim, on stone they have dulled a little: white on white would not show)
  const round = smoothstep(0.28, 0.57, crust), rim = smoothstep(0.03, 0.23, crust).mul(float(1).sub(round));
  colour.mulAssign(float(1).sub(smoothstep(-0.2, 0.25, a.add(b.mul(0.4))).mul(0.14).mul(on)).sub(rim.mul(0.42)));
  colour.assign(mix(colour, mix(vec3(0.88, 0.855, 0.79), vec3(0.53, 0.56, 0.535), smoothstep(0.04, 0.28, b)).mul(grain.mul(0.8).add(0.2)), round.mul(0.88)));
  colour.assign(mix(colour, mix(vec3(0.84, 0.235, 0.018), vec3(0.21, 0.032, 0.012), old).mul(grain), orange));
  // Water collects behind knobs even on steep faces. Let the grain break the wet boundary.
  const damp = shaded.mul(0.46).add(b.mul(0.28)).sub(n.dot(lightDirection).mul(0.22))
    .add(float(0.785).sub(o.height)).add(grain.sub(1).mul(0.34)).toVar();
  const wash = smoothstep(-0.16, 0.34, a.sub(b.mul(0.52)).add(grain.sub(1).mul(0.38))).mul(on);
  colour.mulAssign(vec3(1).sub(vec3(0.08, 0.21, 0.36).mul(wash)));
  colour.assign(mix(colour, vec3(0.53, 0.57, 0.46).mul(grain), smoothstep(0.18, 0.58, crust.add(damp.mul(0.35))).mul(on).mul(0.29)));
  const moss = smoothstep(0.012, 0.12, o.moss).mul(on);
  const tips = smoothstep(0.04, 0.65, o.moss.add(grain.sub(1).mul(0.63)));
  const green = mix(vec3(0.042, 0.075, 0.013), vec3(0.24, 0.34, 0.056), tips);
  const twig = smoothstep(0.15, 0.5, m.x).mul(smoothstep(0.72, 0.97, n.y)).mul(smoothstep(0.05, 0.22, o.moss));
  const ivory = vec3(0.81, 0.77, 0.62).mul(grain.mul(1.35).sub(0.35).max(0.14));
  const dry = smoothstep(0.32, 0.6, b.sub(o.moss.mul(0.57)).add(m.w.mul(0.28)));
  const tipsColour = mix(green, vec3(0.255, 0.149, 0.047), dry.mul(0.83)).mul(grain);
  const spore = smoothstep(0.87, 0.97, m.w).mul(smoothstep(0.13, 0.35, o.moss));
  const tuft = mix(mix(tipsColour, ivory, twig), vec3(0.29, 0.069, 0.017), spore);
  // Backlit shoots are most visible across the edges of a cushion.
  const view = normalize(cameraPosition.sub(w)).toVar();
  const edge = float(1).sub(n.add(o.lean).normalize().dot(view).abs()).toVar();
  const fringe = edge.mul(edge).mul(smoothstep(0.33, 0.78, m.w)).mul(smoothstep(-0.3, 0.83, view.dot(lightDirection).negate()));
  colour.assign(mix(colour, tuft.add(vec3(0.32, 0.31, 0.081).mul(fringe)), moss));
}
