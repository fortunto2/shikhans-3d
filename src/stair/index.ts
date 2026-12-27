import { yearNow } from '../years/index.ts';
// The steel staircase up Toratau, 697 steps from the foot of the gentle east side to the top. It stands since 1 May 2023, so it belongs to
// the page's present alone: a year before that leaves it out.
import type { Mesh, PerspectiveCamera, Scene } from 'three/webgpu';
import { hill } from '../hill.ts';
import { touch } from '../crew.ts';
import { heightAt, reliefVersion } from '../valley.ts';
import { plan, Way } from './course.ts';
import { WAY } from './way.ts';
import { draw } from './draw.ts';

let way: Way | null = null;

/** Its deck over a point of the page, -Infinity beside it. */
export const deckAt = (x: number, z: number): number => yearNow<2023?-Infinity:way?.deckAt(x + hill.at[0], z + hill.at[1]) ?? -Infinity;

const at = { x: 0, z: 0 };
/** Its rails: a walker (feet at `y`) stays between them or outside, a rider always outside. True if it moved him. */
export function clearRails(p: { x: number; z: number }, room: number, y?: number): boolean {
  if (yearNow<2023 || !way) return false;
  [at.x, at.z] = [p.x + hill.at[0], p.z + hill.at[1]];
  if (!way.rails(at, room, y)) return false;
  [p.x, p.z] = [at.x - hill.at[0], at.z - hill.at[1]];
  return true;
}

const FAR = 2800, SETTLED = 400; // m it is seen from, ms without a change of the relief before it is laid out over it
const [mx, mz] = [0, 1].map((k) => (Math.min(...WAY.map((p) => p[k])) + Math.max(...WAY.map((p) => p[k]))) / 2);
const half = Math.max(...WAY.map((p) => Math.hypot(p[0] - mx, p[1] - mz)));

export function staircase(scene: Scene, camera: PerspectiveCamera): () => void {
  if (new URLSearchParams(location.search).get('stairs') === '0') return () => {};
  let seen = -1, since = 0, laid = -1, level = -1;
  let mesh: Mesh | undefined;
  return () => {
    const p = camera.position, flat = Math.hypot(p.x + hill.at[0] - mx, p.z + hill.at[1] - mz) - half;
    const want = yearNow<2023 || flat > FAR ? -1 : Math.max(flat, 0) + Math.max(0, p.y - heightAt(p.x, p.z) - 40) < (touch ? 60 : 240) ? 0 : 1;
    if (seen !== reliefVersion) [seen, since] = [reliefVersion, performance.now()];
    if (want >= 0 && laid !== reliefVersion && (!way || performance.now() - since > SETTLED)) {
      way = new Way(plan((x, z) => heightAt(x - hill.at[0], z - hill.at[1])));
      laid = reliefVersion;
      level = -2;
    }
    if (want === level) return;
    level = want;
    if (mesh) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh = undefined;
    }
    if (want < 0 || !way) return;
    mesh = draw(way.pieces, want === 0);
    if (mesh) scene.add(mesh);
  };
}
