import { audit } from './nanite-lib/startup-audit.ts';
// Builds meshes' cluster DAGs (nanite-lib's buildDag) off the main thread, one at a time; a tree variant is grown first (tree-grow.ts).
// (straight from the module, not the library's index: a worker's bundle takes only what it imports)
import { buildDag } from './nanite-lib/dag/build.ts';
import { generateTree } from './tree-grow.ts';
import { kept } from './kept.ts';
import type { DagJob, DagReply } from './trees.ts';

// (typed as a worker scope: the project's lib is the DOM's, where `self` is the window)
const scope = self as unknown as { onmessage: (e: MessageEvent<DagJob>) => void; postMessage(msg: DagReply, transfer?: Transferable[]): void };
scope.onmessage = async (e) => {
  const job = e.data;
  try {
    if ('grow' in job) {
      const r = await kept(job, async () => {
        const endTreeMesh = audit?.begin('geometry', 'tree mesh');
        const t = performance.now(), src = generateTree(job.grow), growMs = performance.now() - t;
        endTreeMesh?.();
        // (the DAG from a copy: the source meshes go back as they were grown, for the impostor bake)
        const end = audit?.begin("geometry", "tree DAG");
        const result = { ...await buildDag({ ...job, bark: structuredClone(src.bark), leaves: structuredClone(src.leaves) }), src, growMs };
        end?.();
        return result;
      });
      const { bark, leaves } = r.src;
      scope.postMessage(r, [r.vtx.buffer, r.idx.buffer, r.rec.buffer, r.meta.buffer, bark.pos.buffer, bark.nrm.buffer, bark.uv.buffer, bark.idx.buffer, leaves.pos.buffer, leaves.nrm.buffer, leaves.uv.buffer]);
    } else {
      const endDag = audit?.begin('geometry', 'DAG');
      const r = await buildDag(job);
      endDag?.();
      scope.postMessage(r, [r.vtx.buffer, r.idx.buffer, r.rec.buffer, r.meta.buffer]);
    }
  } catch (err) {
    scope.postMessage({ id: job.id, error: String(err instanceof Error ? (err.stack ?? err) : err) });
  }
};
