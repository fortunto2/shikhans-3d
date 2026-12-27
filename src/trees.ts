import { Crew, hands, touch } from './crew.ts';
import { VARIANTS } from './variants.ts';
import { loadModel, type BarkSource, type DagRequest, type DagResult, type LeafMask, type LeafSource, type LoadedModel, type ModelHeader, type NaniteType } from './nanite-lib/index.ts';
import type { LoadingScreen } from './loading.ts';
import { workerError } from './worker-error.ts';
import { SALT } from './seed.ts';

type RGB = [number, number, number];
export interface TreeVariant {
  preset: string;
  seed: number;
  height: number;
  bark: string;
  leaf: string; // ('none': a model)
  /** A model file (tools/nanite-model.ts) instead of an ez-tree preset: any high-poly mesh, as a variant. */
  model?: string;
  /** Impostor colour gains for side and top-down views. */
  impGain: { side: RGB; top: RGB };
  /** Impostor coverage scale for side and top-down views (impostorCov in src/nanite-lib/gpu/billboards.ts). */
  impCov: [number, number];
}
/** One variant's source meshes (metres) and its bounding radius around the trunk axis. */
export interface TreeSource {
  bark: BarkSource;
  leaves: LeafSource;
  radius: number;
  height: number;
}
/**
 * What the DAG worker (dag-worker.ts) is sent: a mesh, or a variant to grow first (tree-grow.ts; its meshes come back
 * as `src`), then its leaf mask (or null) in a message of its own.
 */
export type DagJob = DagRequest | (Omit<DagRequest, 'bark' | 'leaves'> & { grow: TreeVariant });
/** What it sends back: with `grow`, the tree's source meshes and how long growing it took (ms). */
export type DagReply = (DagResult & { src?: TreeSource; growMs?: number }) | { id: number; error: string };

/** A variant with its cluster DAG, ready for the renderer (a NaniteType: named by its preset, models never impostors). */
export interface BuiltTree extends NaniteType {
  variant: TreeVariant;
  src: TreeSource;
  /** The middles of its low leaf cards, kept when the cards themselves are freed (src/sound/foliage.ts). */
  low?: { points: Float32Array; radius: number };
  /**
   * A model still downloading (its arrays are empty, its radius a bound from the header): the sizes the forest
   * reserves for it in its buffers, its coarse copy as soon as that's in (the model itself, a file without one), and
   * the model once it's in (NaniteForest.fillType).
   */
  later?: { verts: number; indices: number; clusters: number; coarse: Promise<BuiltTree>; tree: Promise<BuiltTree> };
}

// A bush becomes its flat picture at a third of a tree's size: at twenty pixels it was a dark disc on the open steppe
// that turned into leaves as one came near. Free on the M5 (edge +0.1 ms, bushes -0.2); not measured on a phone.
const BUSH_PX = Number(new URLSearchParams(location.search).get('bushpx') ?? (touch ? 1 : 0.35));
/** The renderer's names for a variant's type. */
const typeOf = (v: TreeVariant): { name: string; noImpostor: boolean; unfold: boolean; impostorPx: number } => ({ name: v.preset, noImpostor: isModel(v), unfold: isModel(v), impostorPx: isBush(v) ? BUSH_PX : 1 });

/** A bound on a model's radius around its axis from its header's box (positions at height 1, base at y = 0). */
function boundRadius(h: ModelHeader, height: number): number {
  let r = 0;
  for (const x of [h.lo[0], h.hi[0]]) for (const y of [h.lo[1], h.hi[1]]) for (const z of [h.lo[2], h.hi[2]]) r = Math.max(r, Math.hypot(x, y - 0.5, z));
  return r * height;
}

export { VARIANTS };

/** Bushes are variants too (same cluster LOD, impostors and shadows); the tree scatter leaves them out. */
export const isBush = (v: TreeVariant): boolean => v.preset.startsWith('Bush');
/** Models (statues): no leaves, no wind, not in the canopy or the litter. */
export const isModel = (v: TreeVariant): boolean => Boolean(v.model);


/**
 * Grows every variant and builds its cluster DAG in a crew of workers (dag-worker.ts, crew.ts); the models'
 * DAGs come prebuilt in their files. `ui` is the
 * LoadingScreen.
 */
export async function buildAllTrees(ui: LoadingScreen, leafMask: (leaf: string) => Promise<LeafMask | null>): Promise<BuiltTree[]> {
  const n = VARIANTS.length;
  let done = 0;
  const q = new URLSearchParams(location.search);
  const t0 = performance.now();
  const finished = (): void => void ui.update(0.06 + (0.69 * ++done) / n, `Trees and cluster DAGs ${done}/${n}`, false);
  const crew = new Crew(() => new Worker(new URL('./dag-worker.ts', import.meta.url), { type: 'module' }), hands(8));
  const jobs = VARIANTS.map(async (v, id): Promise<BuiltTree> => {
    if (v.model) {
      // a model's DAG comes prebuilt in its file (tools/nanite-model.ts): nothing to build. Lucy's is ~5 MB: only its
      // header is waited for, the forest fills the model in when it's arrived (the statues may come after the first
      // frame on a slow connection), first its coarse copy (#63: the file's first ~3%)
      const { header, coarse: first, model } = loadModel(`./${v.model}`, v.height);
      const delay = Number(q.get('modeldelay') ?? 0); // (debug: a slow download of all but the coarse copy, ms)
      const built = (what: string) => ({ dag, src }: LoadedModel): BuiltTree => {
        ui.note(`Loaded ${v.preset}${what}: ${(what ? dag.idx.length / 3 : dag.stats.barkTris).toLocaleString()} triangles, ${(dag.meta.length / 4).toLocaleString()} clusters, ${v.height} m (done ${Math.round(performance.now() - t0)} ms in)`);
        return { ...dag, id, radius: src.radius, height: src.height, variant: v, ...typeOf(v), src };
      };
      const tree = model.then((m) => new Promise<typeof m>((r) => setTimeout(() => r(m), delay))).then(built(''));
      const coarse = first.then(built(' (coarse copy)'));
      tree.catch(() => {}); // (surfaces where the forest awaits it)
      coarse.catch(() => {});
      const h = await header;
      finished();
      const none = new Float32Array(0);
      return {
        id, vtx: none, idx: new Uint32Array(0), rec: none, meta: new Uint32Array(0), stats: { ...h.stats, ms: 0 },
        radius: boundRadius(h, v.height), height: v.height, variant: v, ...typeOf(v),
        src: { bark: { pos: none, nrm: none, uv: none, idx: new Uint32Array(0) }, leaves: { pos: none, nrm: none, uv: none, vpl: 4 }, radius: 0, height: v.height },
        later: { verts: h.vertices, indices: h.indices, clusters: h.clusters, coarse, tree },
      };
    }
    // the leaf texture's alpha, for the leaf levels' coverage (nanite-lib/dag/coverage.ts; ?leafcover=0: they keep the area instead)
    const mask = q.get('leafcover') === '0' ? null : await leafMask(v.leaf);
    return crew.run((w) => new Promise<BuiltTree>((resolve, reject) => {
      // the worker grows the tree (tree-grow.ts) and builds its DAG
      w.onmessage = (e: MessageEvent<DagReply>) => {
        if ('error' in e.data) return reject(new Error(e.data.error));
        const st = e.data.stats, src = e.data.src!;
        const tris = (src.bark.idx.length + (src.leaves.pos.length / 3 / 4) * 6) / 3;
        ui.note(
          `Grew ${v.preset} (${Math.round(tris).toLocaleString()} triangles, ${v.height} m, ${Math.round(e.data.growMs ?? 0)} ms) and its DAG: ` +
            `${(st.barkClusters + st.leafClusters).toLocaleString()} clusters, ` +
            `${Math.max(st.barkLevels, st.leafLevels) + 1} levels, leaf growth ${st.leafGrowth.slice(1).map((g) => g.toFixed(2)).join(' ')} (${st.ms} ms)`,
        );
        finished();
        resolve({ ...e.data, radius: src.radius, height: src.height, variant: v, ...typeOf(v), src });
      };
      w.onerror = (e) => reject(workerError(`dag-worker (${v.preset})`, e));
      // Full-size blades stay near the eye. Tall crowns can switch earlier
      // than shrubs and saplings whose sprays stay visible from the path.
      const leafErr = Number(q.get('leaferr') ?? (v.height <= 12 ? .12 : .084));
      const barkAttr = (q.get('barkattr') ?? '').split(',').filter(Boolean).map(Number);
      const attr = barkAttr.length ? { barkAttr: [barkAttr[0], barkAttr[1] ?? barkAttr[0]] } : {};
      const barkErr = q.get('barkerr') === 'sum' ? { barkErr: 'sum' } : {};
      w.postMessage({ id, grow: { ...v, seed: (v.seed + SALT) >>> 0 }, ...(mask ? { leafMask: mask } : {}), ...(leafErr > 0 ? { leafErr } : {}), ...attr, ...barkErr });
    }));
  });
  await ui.update(0.06, 'Growing trees and building their cluster DAGs in workers', false);
  return Promise.all(jobs).finally(() => crew.dismiss());
}
