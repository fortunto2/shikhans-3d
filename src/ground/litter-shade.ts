import { woodFloor } from './wood-floor.ts';
import * as THREE from 'three/webgpu';
import { If, cameraPosition, positionWorld, texture, float, vec2, vec3, vec4, mix, smoothstep, select, dot, max, clamp, textureLoad, ivec2, int, sqrt, log2, length } from 'three/tsl';
import type { Float, Vec2, Vec3, Vec4 } from '../types.ts';
import { fallenAt, season } from '../autumn.ts';
import { noiseAt } from '../noise-map.ts';
import { LEAF_TILE } from './floor-leaves.ts';
import { FLOOR_TILE as TILE, HEIGHT_CM } from './floor-maps.ts';
import { LITTER_SIZE, LITTER_RES } from './litter-map.ts';
import { colony } from './colony.ts';
import { reliefUv } from './relief.ts';
import type { FloorMaps, LitterInput } from './floor.ts';

const RELIEF = { depth: HEIGHT_CM / 100, tile: TILE, fade: 3.5, steps: 5 };

// the leaves' own colours (dry, before the tree's autumn colour; linear x 2 like the maps): oak tan, ash olive,
// aspen ochre, conifer rust-tan (the user's photo)
const KIND_COLOUR = [vec3(0.34, 0.15, 0.034), vec3(0.29, 0.24, 0.044), vec3(0.52, 0.3, 0.026), vec3(0.27, 0.175, 0.095)];

/** Past this distance from the viewer the litter is gone (`under` fades out over 80..200 m). */
export const LITTER_GONE = 200;

/**
 * The litter near the viewer: `under`, how much of it shows (the canopy's cover or a tree's fall, fading out by
 * `LITTER_GONE`), and `litter()`, its colour (soil, leaves, moss) and the maps' normal (x, y: -dh/du, +dh/dv). Built
 * inside the floor's branch: no derivatives (`duv` the plain uv's, `dx`, `dy` the output pixels').
 */
export function floorAt(maps: FloorMaps, litter: LitterInput, p: Vec2, dist: Float, coverMap: Vec4, canopy: Float, uv0: Vec2,
  duv: { x: Vec2; y: Vec2 }, dx: Vec2, dy: Vec2): { under: Float; stage: Float; litter: () => { floor: Vec3; nm: Vec3 } } {
  // the tree above (looked up a little off, so the crowns' edges in the half-metre texels are ragged, not square)
  const jitter = vec2(noiseAt(p.mul(.8), 0), noiseAt(p.mul(.8).add(31), 0)).toVar();
  const jit = jitter.mul(.31);
  const luv = p.add(jit).sub(litter.center).div(LITTER_SIZE).add(0.5);
  const inMap = float(1).sub(smoothstep(0.42, 0.49, max(luv.x.sub(0.5).abs(), luv.y.sub(0.5).abs()))).toVar();
  const ti = clamp(luv.mul(LITTER_RES).floor(), 0, LITTER_RES - 1);
  const cell = textureLoad(litter.texture, ivec2(int(ti.x), int(ti.y))).toVar();
  // (under a lone tree too: by the litter map's own amount; with `amount`, which takes in the cover map's average over
  // the map's fading edge, open ground showed a brown band along the square's edge, moving with it: the user)
  // Reuse the crown lookup. A filtered sample would require a 17th sampler.
  const trunk = cell.a.mul(inMap), localFall = fallenAt(cell.g, cell.b).toVar();
  // Keep the half-metre grid for species and contacts only. A
  // threshold on its raw fall weight printed squares on the meadow.
  const tongue = noiseAt(p.mul(.245), 0).mul(.115).add(jitter.x.mul(.043));
  const stand = smoothstep(.045, .41, canopy.add(tongue).max(0)).mul(smoothstep(.013, .09, canopy));
  const fallen = inMap.mul(smoothstep(.028, .54, localFall)).mul(stand.max(season))
    .max(smoothstep(.07, .76, trunk));
  // under the canopy (and under lone trees) the litter, near the viewer: far away the ground's own colour, darkened by
  // the far shading (the litter's average brown turned the whole forest floor brown from the air); the meadow keeps
  // its plain colour (the litter's pattern in it read as pale stamped leaves up close)
  // The blurred cover reaches out across an open field at a wood edge.
  // Require survey trees there, except under an actual overhanging crown.
  const wood = smoothstep(.34, .72, coverMap.r.add(tongue)).mul(stand);
  const under = max(wood, fallen).mul(float(1).sub(smoothstep(80, LITTER_GONE, dist))).toVar();
  const code = cell.r.mul(255).round().toVar(), stage = code.div(8).floor().toVar();
  return { under, stage, litter: () => {
    const level = mix(coverMap.b, cell.b, inMap).mul(2).mul(season).toVar(); // (0 green, 1 yellow, 2 red)
    // Last year's layers persist even under summer-green crowns.
    const { dry: patch, cover } = colony(p);
    // Once leaves are subpixel, only the rolled-up bed, patch
    // boundaries and their normals survive. No array layers out there.
    const floor = vec3(0).toVar(), nmOut = vec3(0, 0, 1).toVar();
    const flakes = noiseAt(p.mul(7.3), dist.mul(.053).max(1).log2()).toVar(); // (the mip of a pixel's own width: finer, the wood floor crawled in motion)
    const sight = cameraPosition.sub(positionWorld);
    const grazing = smoothstep(.04, .34, sight.y.abs().div(sight.length().max(.1))).oneMinus();
    const overlap = grazing.mul(smoothstep(3, 12, dist)).mul(smoothstep(75, 120, dist).oneMinus()).toVar();
    // The grazing view closes the gaps inside a tuft only. Leave
    // litter visible between colonies, with broken ground cover in daylight.
    const daylight = woodFloor.mul(wood).mul(smoothstep(32, 72, dist).oneMinus());
    const skirt = smoothstep(-.32, .18, patch.add(flakes.mul(.22))).mul(daylight).mul(.76);
    const carpet = cover.max(skirt).mul(smoothstep(.22, .6, coverMap.r));
    const colonies = carpet.mul(overlap.mul(.72).add(.24)).mul(level.min(1).mul(-.81).add(1)).toVar();
    const sheet = mix(vec3(.084, .121, .041), vec3(.209, .273, .089), patch.add(.5).clamp())
      .mul(flakes.mul(.63).add(1)).toVar();
    If(dist.lessThan(20), () => {
      const bed = mix(.83, .995, smoothstep(-.45, .41, patch));
      const amount = mix(fallenAt(coverMap.g, coverMap.b).mul(1.4).min(1), localFall, inMap).max(under.mul(bed.add(level.min(1).mul(.17)).min(1)));
      const forced = new URLSearchParams(location.search).get('litterkind'); // (debug: one kind everywhere, 0..3)
      const kind = (forced !== null ? float(Number(forced)) : select(inMap.greaterThan(0.5), max(code.sub(stage.mul(8)).sub(1), float(0)), float(0))).toVar();
      const kindI = int(kind).toVar(); // (the layer: an i32 variable, or the array texture's sample got an f32 index)
      const isNeedle = kind.equal(3);
      const ls = select(isNeedle, float(TILE / LEAF_TILE.pine), float(1)).toVar(); // (the conifer layer's finer tile)

      // up close each leaf by its key, further away (the mips average the keys) by the share
      const far = smoothstep(5, 18, dist);
      // (an explicit mip level: three's WGSL for grad() on an array texture passes the layer as a float, which fails)
      const size = maps.leaves.image.width;
      const { slopes } = maps;
      const lod = (dx: Vec2, dy: Vec2, scale: Float) => log2(max(sqrt(length(dx).mul(length(dy))).mul(scale).mul(size), 1));
      const leafAt = (q: Vec2, dx: Vec2, dy: Vec2): Vec4 => {
        // Use the footprint area. At a grazing angle the longest side blurred the needles away.
        const layer = texture(maps.leaves, q.mul(ls)).depth(kindI).level(lod(dx, dy, ls));
        return slopes ? vec4(layer.r, 0, 0, layer.g) : layer;
      };
      const lies = (lf: Vec4): Float => select(lf.r.greaterThan(0.003).and(lf.a.sub(0.1).div(0.9).lessThan(amount)), float(1), float(0));
      const sample = (_t: THREE.Texture, q: Vec2, dx: Vec2, dy: Vec2): Float => {
        const lf = leafAt(q, dx, dy);
        return max(texture(maps.height, q).grad(dx, dy).r, lf.r.mul(lies(lf)));
      };
      const uv = reliefUv(maps.height, uv0, duv.x, duv.y, RELIEF, sample, under).toVar(); // (relief only in the litter)
      const raw = texture(maps.map, uv).grad(dx, dy).rgb.mul(3.4).add(vec3(0.026, 0.019, 0.01)); // (last-stand's colours, for our light: at x 2 the earth between the leaves went black in a wood at evening)
      const baseH = texture(maps.height, uv).grad(dx, dy).r.toVar();
      const soil = (slopes ? texture(slopes, uv).depth(int(0)).level(lod(dx, dy, float(1)))
        : texture(maps.normal, uv).grad(dx, dy)).mul(2).sub(1);
      const astc = Number(maps.normal.format) === THREE.RGBA_ASTC_4x4_Format;
      const xy = astc ? soil.ra : soil.rg;
      // The generator's normal always points up. Two-plane ASTC stores Y in alpha.
      const nmBase = astc || slopes ? vec3(xy, sqrt(max(float(1).sub(dot(xy, xy)), 0))) : soil.xyz;
      const key = leafAt(uv, dx, dy);
      const lf = slopes ? vec4(key.r, texture(slopes, uv.mul(ls)).depth(int(kind.add(1)).toVar()).level(lod(dx, dy, ls)).rg, key.a) : key;
      const near = lies(lf).mul(select(lf.r.greaterThan(baseH), float(1), float(0))).toVar();
      const on = mix(near, amount.mul(.67), far);

      // the leaf's colour: its kind's, darker in the lower (older) layers, varied per leaf; fresh ones in the tree's colour
      const kindCol = select(kind.equal(0), KIND_COLOUR[0], select(kind.equal(1), KIND_COLOUR[1], select(kind.equal(2), KIND_COLOUR[2], KIND_COLOUR[3])));
      const keyN = lf.a;
      const shade = mix(.68, 1.1, keyN);
      const lum = dot(kindCol, vec3(0.3, 0.59, 0.11));
      const tint = select(level.lessThan(1), mix(vec3(1.0, 1.5, 0.3), vec3(2.4, 1.75, 0.25), level), mix(vec3(2.4, 1.75, 0.25), vec3(2.5, 0.55, 0.2), level.sub(1)));
      const fresh = smoothstep(.36, .94, keyN);
      const turn = select(isNeedle, float(0), fresh.mul(0.6).add(0.3).mul(smoothstep(0, 0.5, level).mul(0.5).add(0.5)));
      const leafCol = mix(kindCol, tint.mul(lum), turn).mul(shade);
      // Old leaves pick up soil and lose saturation. Darken the litter
      // under the same patches that carry the broad-leaf understory.
      const dirt = smoothstep(0.12, 0.74, float(1).sub(keyN).add(fresh.mul(0.28)));
      const faded = mix(vec3(.227, .188, .158), vec3(.506, .449, .372), fresh).mul(shade);
      // The topmost, newly shed leaves still reflect more skylight than the damp layers underneath.
      const freshFall = level.min(1).mul(keyN.mul(1.7).sub(0.55).clamp(0, 1));
      const aged = mix(mix(leafCol, faded, dirt.mul(.14).add(.79)), tint.mul(lum).mul(1.65), freshFall);
      // The baked slopes already see both sides of every curled rim.
      // Use the downhill side for contact and the uphill side for light
      // without a second leaf-array lookup at grazing incidence.
      const edge = lf.g.add(lf.b).sub(1).mul(near).mul(far.oneMinus());
      const lip = smoothstep(.13, .47, edge).mul(.36);
      const occlusion = smoothstep(.16, .54, edge.negate()).mul(.75);
      const nlShade = lf.g.mul(0.52).add(lf.b.mul(0.32)).add(0.33);
      // The key and height both lose variance in the grazing mips.
      // Carry clumps of curled edges onto the coarser bed instead of
      // feeding an averaged key through the individual leaf threshold.
      const specks = flakes.mul(.64).add(nmBase.x.mul(.32));
      const curls = smoothstep(3, 9, dist).mul(smoothstep(14, 26, dist).oneMinus());
      const pale = mix(vec3(.287, .246, .201), tint.mul(lum), level.min(1).mul(.76));
      const top = mix(aged.mul(nlShade.add(.095).add(lip)), pale, far);
      const litterCol = mix(raw, top, on).mul(specks.mul(curls).add(1).sub(carpet.mul(.12)).sub(occlusion.mul(.45)));
      const nl = vec3(lf.g.mul(2).sub(1), lf.b.mul(2).sub(1), 0);
      const nm = mix(nmBase, vec3(nl.x, nl.y, sqrt(max(float(1).sub(dot(nl, nl)), 0))), near.mul(float(1).sub(far)));

      // moss over the litter in world space (large patches: a texture would tile), less where the leaves lie thick
      const mossV = patch.mul(-.3).add(jitter.y.mul(.15)).add(.5);
      const moss = smoothstep(.58, .82, mossV).mul(carpet).mul(.58).mul(float(1).sub(on.mul(.68))).max(colonies);
      // Break the smooth canopy wash into small cushions. Fade the
      // high-frequency flecks before they could shimmer in the distance.
      const fibre = nmBase.x.mul(float(1).sub(smoothstep(1.5, 4, dist)));
      const mossCol = vec3(.107, .204, .061).mul(flakes.mul(0.49).add(0.83))
        .mul(nmBase.g.mul(0.58).add(fibre.mul(0.39)).add(1).max(0.24));
      const surface = mix(mossCol, sheet, overlap.mul(trunk.oneMinus()));
      const normal = mix(nm, vec3(flakes, patch, 1), colonies.mul(.67));
      floor.assign(mix(litterCol.mul(patch.mul(.42).add(.98)), surface, moss.max(trunk.mul(.86))));
      nmOut.assign(normal);
    });
    If(dist.greaterThan(12), () => {
      const fade = smoothstep(12, 20, dist);
      const leaves = mix(vec3(.257, .205, .164), vec3(.371, .207, .056), level.min(1))
        .mul(patch.mul(.42).add(.98)).mul(flakes.mul(.33).add(1));
      floor.assign(mix(floor, mix(leaves, sheet, colonies), fade));
      nmOut.assign(mix(nmOut, vec3(flakes, patch, 1).normalize(), fade));
    });
    return { floor: floor.mul(mix(vec3(1), vec3(.62, .57, .48), daylight)).mul(trunk.mul(-.66).add(1)), nm: nmOut };
  } };
}
