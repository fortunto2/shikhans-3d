import { grow } from './years/grove.ts';
import { closeOver } from './years/slopes.ts';
import { cropped, fieldCanopy, willow } from './fields/fringe.ts';
import { BUILT, reserved } from './built/mask.ts';
import { TILE, flooded, highForest, suckers, taken } from './forest/underwood.ts';
import { clearance } from './road/network.ts';
import { hasWater, islet, thickets } from './lake/grove.ts';
import { orchard } from './village/orchard.ts';
import { occupied } from './village/mask.ts';
import { onRail } from './years/route.ts';
import { nearStairs } from './stair/way.ts';
import { HILL_KEY, hill } from './hill.ts';
import { bank } from './river/course.ts';
// Planting the forest, a tile at a time (plain TypeScript: it runs in workers, src/plant-worker.ts). The land is cut
// into TILE-metre squares, each planted from its own seed with a fixed density of candidates, so a tile comes out the
// same whichever worker plants it and in whatever order: the planting is spread over several cores while the rest of
// the loading runs (it was one loop of ~7M candidates on the main thread: 7 s of the user's load).
// Trees: a ragged forest edge, the spawn point and the road kept clear, few in the clearings, pines on higher ground,
// broadleaves green / yellow / red by stands (autumn-cpu.ts). Bushes: thickest along the clearings' and the forest's
// edges, thin under the canopy, few out in the open.
import { compete } from './grow/stand.ts';
import { heightAt, fbm, mulberry32, smoothstep } from './noise.ts';
import { roadDistance } from './road-path.ts';
import { coverAt, HILL_HALF, kindAt } from './valley.ts';
import { autumnAt, withAutumn } from './autumn-cpu.ts';

export { TILE };
const TREE_DISC = 1; // candidates over this x the forest radius
const BUSH_DISC = 1;

/** Which variants a planted tree or bush can be (indices into VARIANTS), and the settings the workers can't read. */
export interface PlantConfig {
  clearLane?: boolean;
  date?:number; mask?:Uint8Array;
  radius: number; // the forest's (placement.ts forestRadius)
  salt: number; // the world's seed (seed.ts)
  pine: number[];
  leaf: number[];
  bushEvergreen: number[];
  bushLeafy: number[];
  heights: number[]; // m, of every variant at scale 1
  names: Record<string, number>; // the variants' indices by name
  treeDensity: number; // candidates per m² (densityFor)
  bushDensity: number;
}

/**
 * A tile's plants: 8 floats each, the instance's a (x, y, z, scale) and b (width × cos, width × sin, type, wind phase + autumn).
 */
export interface TilePlants {
  tile: number;
  trees: Float32Array;
  bushes: Float32Array;
}

/**
 * Clearing field: over 0.75 is a clearing (about CLEARING_SHARE of the land), the edges just under it. Domain-warped
 * fractal noise, so clearings come in all sizes and shapes; it was a sum of sines, and from the air the forest was a
 * lattice of same-sized gaps (the user: "pattern of trees looks repetitive").
 */
const CLEARING_SHARE = 0.1;
const clearingNoise = (x: number, z: number): number => {
  const wx = fbm(x / 900 + 3.1, z / 900 - 1.7, 2) - 0.5, wz = fbm(x / 900 - 5.3, z / 900 + 8.2, 2) - 0.5;
  return fbm(x / 320 + wx * 1.6 + 19.7, z / 320 + wz * 1.6 - 4.4, 4);
};
let clearingCut = NaN; // the noise's (1 - CLEARING_SHARE) quantile, sampled once
export const clearingAt = (x: number, z: number): number => {
  if (Number.isNaN(clearingCut)) {
    const rnd = mulberry32(99), v: number[] = [];
    for (let i = 0; i < 8192; i++) v.push(clearingNoise((rnd() - 0.5) * 16000, (rnd() - 0.5) * 16000));
    v.sort((a, b) => a - b);
    clearingCut = v[Math.floor(v.length * (1 - CLEARING_SHARE))];
  }
  return 0.75 + (clearingNoise(x, z) - clearingCut) * 2.5;
};

type Try = (cfg: PlantConfig, x: number, z: number, rnd: () => number, out: number[] | null) => boolean;

/** A tree candidate at (x, z): kept (and appended to `out`, if given) or not. The woodland is the measured one (canopy
 * height every 10 m): full inside, ragged at its edge, a few lone trees in the meadows; as tall as measured there. */
export const tryTree: Try = (cfg, x, z, rnd, out) => {
  if (Math.hypot(x, z) > cfg.radius * TREE_DISC) return false;
  const jx = x + (rnd() - 0.5) * 9, jz = z + (rnd() - 0.5) * 9;
  const canopy = fieldCanopy(jx+hill.at[0], jz+hill.at[1], coverAt(jx, jz, 0)), wood = smoothstep(canopy, 2, 6.5);
  const rocky = Math.max(Math.abs(x), Math.abs(z)) < HILL_HALF && (kindAt(x, z) === 1 || kindAt(x, z) === 2);
  const lone = rocky ? 0.0015 : 0.0012 + 0.012 * smoothstep(clearingAt(x, z), 0.8, 1.05);
  // Above the northern brush line the measured canopy thins rapidly.
  // Keep sparse regrowth out of the grazed fields between it and the lake.
  const pasture = HILL_KEY === 'toratau' && z < 0 && z > -1650 && Math.abs(x) < 950;
  const north = pasture && z < -45 && z > -420 && Math.abs(x) < 360;
  const crown = north && wood > 0 ? 1 - .85 * smoothstep(heightAt(x, z), 135, 222) : 1;
  if (rnd() > Math.max(wood * (rocky ? 0.12 : crown), pasture ? lone * .05 : lone)) return false;
  if (taken(x, z, 2.2)) return false;
  if (!out) return true;
  // Keep willows near water and open oaks or birches on the steppe.
  const w = 45, wet = Math.max(coverAt(x + w, z, 3), coverAt(x - w, z, 3), coverAt(x, z + w, 3), coverAt(x, z - w, 3)) > 0.3;
  // At woodland density, a patch about 10–30 m wide holds roughly 5–40 trees.
  // Shift the broadleaf field by seed, keeping the pine decision and its random draw order.
  const stand = fbm(x / 132 + 5.2, z / 132 - 8.1, 2);
  const drift = fbm(x / 31 - 2.7 + (cfg.salt & 255), z / 31 + 3.3 + ((cfg.salt >>> 8) & 255), 2)
    + (rnd() - .5) * .044, r = rnd();
  // The survey changes height abruptly at a field. Neighbours just
  // inside the wood form a broken lower storey over its last 10–16 m.
  const reach = 10 + drift * 6;
  const fringe = !wet && !rocky && wood > .2 && Math.min(coverAt(x + reach, z, 0), coverAt(x - reach, z, 0),
    coverAt(x, z + reach, 0), coverAt(x, z - reach, 0)) < 2;
  const rim = canopy < 9 || coverAt(x, z, 0) < 5;
  const understory = cfg.names['Bird Cherry'] != null ? 'Bird Cherry' : 'Lime Small';
  const name = north && wood > .2 && !rocky ? (r < .5 ? 'Birch Young' : 'Maple Norway')
    : wet && r < 0.75 ? 'Willow River'
    : wood < 0.2 || rocky ? (r < 0.4 ? 'Birch Young' : r < (rocky ? 0.62 : 0.85) ? 'Oak Open' : rocky ? 'Pine Hill' : 'Birch Old') // (a flat pine alone in a meadow read as savannah)
    : !rim && stand > .71 && r < .86 ? 'Pine Scots'
    : rim || fringe ? (r < .23 ? 'Birch Young' : r < .61 ? 'Aspen Tall' : r < .83 ? 'Oak Open' : understory)
    : r > .93 ? (stand < .45 ? 'Birch Old' : 'Oak Stand')
    : drift < .36 ? 'Maple Norway' : drift < .46 ? 'Lime Small'
    : drift < .55 ? 'Oak Stand' : drift < .64 ? 'Aspen Tall' : 'Birch Old';
  const type = cfg.names[name], pine = name.startsWith('Pine');
  const tall = wood > 0.2 ? canopy * (.48 + .52 * crown) * (0.62 + rnd() * 0.55) : 5 + rnd() * 9;
  const target = fringe && r < .8 ? Math.min(tall, 3 + 7 * r + 3 * drift) : tall;
  const scale = Math.min(1.25, Math.max(.28, target / cfg.heights[type]));
  const rot = rnd() * Math.PI * 2;
  const turn = pine ? 0 : autumnAt(x, z, rnd(), name);
  // Consume the same random draws even when the refined verge removes a plant.
  const tint = withAutumn(rnd() * 6.28, turn);
  if (clearance(x, z) < 1.4) return false;
  out.push(x, heightAt(x, z) - 0.25, z, scale, Math.cos(rot), Math.sin(rot), type, tint);
  return true;
};

/** A bush candidate at (x, z): undergrowth, thick along the wood's edges, scattered over the hill and the meadows. */
export const tryBush: Try = (cfg, x, z, rnd, out) => {
  if (Math.hypot(x, z) > cfg.radius * BUSH_DISC) return false;
  const canopy = coverAt(x + (rnd() - 0.5) * 8, z + (rnd() - 0.5) * 8, 0);
  const rim = Math.exp(-(((canopy - 3.5) / 2.6) ** 2)) * smoothstep(canopy, 0.2, 1.5);
  const edge = bank(x, z);
  const shore = willow(x+hill.at[0],z+hill.at[1]) ? .86 : edge && edge.d < 16 ? (edge.d < 13 ? 0.14 : 0) : coverAt(x, z, 3) > 0.02 ? 0.8 : 0;
  const patch = smoothstep(fbm(x / 90 + 1.3, z / 90 - 6.1, 3), 0.56, 0.72);
  // Single low shrubs on the open south shoulder, keeping the wooded gullies dense.
  const short = HILL_KEY === 'kushtau' && z > 0 && z < HILL_HALF && Math.abs(x) < HILL_HALF
    && !shore && canopy < .2 && heightAt(x, z) > 45;
  // A few sheltered pockets where the slope cups upwards across a hollow.
  const hollow = short && Math.abs(x) < 400 && z < 950
    && heightAt(x - 12, z) + heightAt(x + 12, z) > 2 * heightAt(x, z) + 1;
  const keep = short ? .026 + (hollow ? .035 + .24 * patch : 0) : Math.max(canopy > 6 ? 0.36 : 0, rim * 1.35, shore, 0.02 + 0.22 * patch);
  // On the open foot only the moist seams carry shrubs. Leave space
  // between clumps and keep the scree apron almost clear.
  const steppe = HILL_KEY === 'toratau' && canopy < 2 && !shore && Math.abs(x) < 850 && z > -1680 && z < 940;
  const lower = steppe && Math.abs(x) < 420 && Math.abs(z) < 410;
  const ground = lower && x > -340 ? heightAt(x, z) : 0;
  const seam = ground > 122 && (kindAt(x, z) !== 2
    || heightAt(x + 5, z) + heightAt(x - 5, z) + heightAt(x, z + 5) + heightAt(x, z - 5) > 4 * ground + 1.8);
  const scrub = seam ? smoothstep(fbm(x / 32, z / 32, 3), .43, .71) : 0;
  const thin = steppe ? smoothstep(Math.max(Math.abs(x), Math.max(z, -.48 * z)), 660, 840) : 1;
  if (rnd() > keep * (.028 + .972 * thin) + scrub * .25 || taken(x, z, 0.6)) return false;
  if (!out) return true;
  // Dense hazel pockets alternate with low spiraea on the open side.
  const lip = !shore && canopy < 12 ? smoothstep(fbm(x / 18, z / 18, 2), .31, .68) * smoothstep(canopy, 0, 3) : 0;
  const evergreen = scrub > .36 && rnd() < .6;
  const name = evergreen ? 'Pine Hill' : seam ? 'Bush Spiraea' : shore ? 'Bush Willow' : canopy > 4 ? 'Bush Hazel' : rnd() < .82 - .52 * lip ? 'Bush Spiraea' : 'Bush Hazel';
  const rot = rnd() * Math.PI * 2;
  // Taller clumps alternate with spaces below the crowns on a sheltered edge.
  const scale = short ? .42 + rnd() * rnd() * .45 : evergreen ? .118 + .062 * rnd() : (0.45 + rnd() * rnd() * 1.25) * (canopy > 4 ? .69 + patch * .67 : 1) + lip * .65;
  const turn = evergreen ? 0 : autumnAt(x, z, rnd(), name);
  // Consume the same random draws even when the refined verge removes a plant.
  const tint = withAutumn(rnd() * 6.28, turn);
  // Keep the same candidate stream and density estimate at the edge.
  // Only the inside loses its brush. Probe across the boundary so a
  // scalloped 10–18 m skirt survives even under a tall last row.
  const hazel = name === 'Bush Hazel';
  if (clearance(x, z) < (hazel ? 4 : .6) || (hazel && roadDistance(x, z) < 4)) return false;
  if (shore && canopy > 5 && flooded(x, heightAt(x, z), z) && rot > .24) return false;
  if (hazel && canopy > 6) {
    const reach = 10 + 8 * patch;
    const rimHeight = Math.min(coverAt(x + reach, z, 0), coverAt(x - reach, z, 0),
      coverAt(x, z + reach, 0), coverAt(x, z - reach, 0));
    if (rimHeight > 4 && (rimHeight > 9 || rot > .23)) return false;
  }
  out.push(x, heightAt(x, z) - (evergreen ? .54 : .12), z, scale, Math.cos(rot), Math.sin(rot), cfg.names[name], tint);
  if (evergreen) {
    // The short, bent pine crowns stand in for savin. Root the lateral
    // shoots separately along the contour so the mat hugs a steep seam.
    const gx = heightAt(x + 1, z) - heightAt(x - 1, z), gz = heightAt(x, z + 1) - heightAt(x, z - 1);
    const span = scale * 4.8 / Math.max(.25, Math.hypot(gx, gz));
    for (const side of [-1, 1]) {
      const u = x + gz * span * side, v = z - gx * span * side, angle = rot + side * 2.2;
      if (clearance(u, v) < .6 || taken(u, v, .6)) continue;
      out.push(u, heightAt(u, v) - .48, v, scale * (.84 + .07 * side), Math.cos(angle), Math.sin(angle), cfg.names[name], tint);
    }
  }
  return true;
};

/**
 * Candidates per m² that keep `count` plants on average: the share of candidates `tryOne` keeps, sampled over its
 * disc (radius x `disc`). The tiles then plant that density, so the totals land within a fraction of a percent.
 */
export function densityFor(cfg: PlantConfig, count: number, tryOne: Try, seed: number): number {
  if (count <= 0) return 0;
  const disc = cfg.radius * (tryOne === tryBush ? BUSH_DISC : TREE_DISC);
  const rnd = mulberry32(seed), M = 40000;
  let kept = 0;
  for (let i = 0; i < M; i++) {
    const ang = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * disc;
    if (tryOne(cfg, Math.cos(ang) * r, Math.sin(ang) * r, rnd, null)) kept++;
  }
  return count / (Math.max(kept, 1) / M) / (Math.PI * disc * disc);
}

/** The tile grid: `n` tiles a side from `origin` (m), covering the candidates' discs. */
export function tileGrid(radius: number): { n: number; origin: number } {
  const n = Math.ceil((radius * TREE_DISC * 2) / TILE);
  return { n, origin: (-n * TILE) / 2 };
}

/** The tiles that reach into the forest, the middle first. */
export function forestTiles(radius: number): number[] {
  const { n, origin } = tileGrid(radius);
  const tiles: { t: number; d: number }[] = [];
  for (let tz = 0; tz < n; tz++)
    for (let tx = 0; tx < n; tx++) {
      // (the tile's nearest point to the middle)
      const x = Math.max(origin + tx * TILE, Math.min(0, origin + (tx + 1) * TILE));
      const z = Math.max(origin + tz * TILE, Math.min(0, origin + (tz + 1) * TILE));
      const d = Math.hypot(x, z);
      if (d < radius * TREE_DISC) tiles.push({ t: tz * n + tx, d });
    }
  return tiles.sort((p, q) => p.d - q.d).map((p) => p.t);
}

/** Bits 0..9 of v spread to the even bits (a Morton code's half). */
const spread = (v: number): number => {
  v &= 0x3ff;
  v = (v | (v << 8)) & 0x00ff00ff;
  v = (v | (v << 4)) & 0x0f0f0f0f;
  v = (v | (v << 2)) & 0x33333333;
  return (v | (v << 1)) & 0x55555555;
};

/**
 * The plants (8 floats each) in Morton order of their place in the tile at (x0, z0): runs of consecutive ones are then
 * compact patches, and the instance passes cull whole runs at once (src/nanite-lib/gpu/chunks.ts).
 */
function mortonOrder(rec: number[], x0: number, z0: number): Float32Array {
  const n = rec.length / 8, q = (v: number) => Math.min(1023, Math.max(0, Math.floor((v / TILE) * 1024)));
  const key = new Uint32Array(n);
  for (let i = 0; i < n; i++) key[i] = spread(q(rec[i * 8] - x0)) | (spread(q(rec[i * 8 + 2] - z0)) << 1);
  const order = Array.from({ length: n }, (_, i) => i).sort((p, r) => key[p] - key[r]);
  const out = new Float32Array(n * 8);
  order.forEach((src, j) => {
    for (let k = 0; k < 8; k++) out[j * 8 + k] = rec[src * 8 + k];
  });
  return out;
}

/** Plants tile `t`: its own seeds, a fixed number of candidates for its area. */
export function plantTile(cfg: PlantConfig, t: number): TilePlants {
  const { n, origin } = tileGrid(cfg.radius);
  // The second set of tile ids fills only the square's corners, on demand.
  // Keep a separate RNG stream so existing candidates never move.
  const corner = t >= n * n, id = t % (n * n);
  const x0 = origin + (id % n) * TILE, z0 = origin + Math.floor(id / n) * TILE;
  const survey = corner ? { ...cfg, radius: Infinity } : cfg;
  const lakes = hasWater(x0, z0, TILE);
  const plant = (density: number, tryOne: Try, salt: number, parents?: Float32Array): Float32Array => {
    const out: number[] = [];
    const rnd = mulberry32(Math.imul(t + 1, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b) ^ cfg.salt);
    for (let k = Math.floor(density * TILE * TILE + rnd()); k > 0; k--) {
      const x = x0 + rnd() * TILE, z = z0 + rnd() * TILE;
      if (corner && Math.hypot(x, z) <= cfg.radius) continue;
      tryOne(survey, x, z, rnd, out);
    }
    if (tryOne === tryTree && out.length) {
      compete(out, cfg, x0, z0, TILE);
      highForest(out, cfg, x0, z0);
    }
    if (tryOne === tryTree) islet(cfg, out, x0, z0, TILE, corner);
    if (lakes) thickets(cfg, out, x0, z0, TILE, corner, tryOne === tryTree);
    if (parents) suckers(out, parents, cfg, x0, z0, corner);
    // Mask after scattering so a cleared plot doesn't reroll its whole tile.
    let end=0;
    for(let i=0;i<out.length;i+=8) {
      const x=out[i]+hill.at[0], z=out[i+2]+hill.at[1];
      if(cropped(x,z) || reserved(x,z,cfg.date) || occupied(out[i],out[i+2]) || nearStairs(x,z,cfg.date)) continue;
      if(end!==i) out.copyWithin(end,i,i+8);
      end+=8;
    }
    out.length=end;
    if(tryOne===tryTree && density>0) orchard(out,cfg,x0,z0,TILE,corner,cfg.radius);
    if(HILL_KEY==='kushtau' && (cfg.date??BUILT)<BUILT) closeOver(out,cfg,tryOne===tryTree,x0,z0,TILE,t,(x,z)=>coverAt(x,z,0));
    if(cfg.mask && HILL_KEY==='shakhtau')grow(out,cfg,tryOne===tryTree,x0,z0,TILE,t);
    if(cfg.date===1949 && HILL_KEY==='shakhtau'){
      let kept=0;
      for(let i=0;i<out.length;i+=8){
        if(onRail(out[i]+hill.at[0],out[i+2]+hill.at[1]))continue;
        if(i!==kept)out.copyWithin(kept,i,i+8);
        kept+=8;
      }
      out.length=kept;
    }
    // Trim the fictional paddock and riding lane after planting. The RNG
    // stream and the measured cover of the ordinary valley are unchanged.
    if(cfg.clearLane&&x0+TILE>=80&&x0<845&&z0+TILE>=-75&&z0<15){
      let keep=0;
      for(let i=0;i<out.length;i+=8){
        const x=out[i],z=out[i+2];
        const lane=x>82&&x<836&&Math.abs(z+35-Math.max(0,500-x)*.047)<6.5+1.7*Math.sin(x*.166);
        const paddock=x>447&&x<552&&Math.abs(z+34)<21+6*Math.sin(x*.18);
        if(lane||paddock)continue;
        if(keep!==i)out.copyWithin(keep,i,i+8);
        keep+=8;
      }
      out.length=keep;
    }
    return mortonOrder(out, x0, z0);
  };
  const trees = plant(cfg.treeDensity, tryTree, 1);
  return { tile: t, trees, bushes: plant(cfg.bushDensity, tryBush, 2, trees) };
}
