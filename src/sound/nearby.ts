import { Vector3, type Camera } from 'three/webgpu';
import type { Valley } from './engine.ts';

export function flyingInsects(engine: Valley) {
  const right = new Vector3(), delta = new Vector3();
  let last = -1000, previous = 10;
  return (camera: Camera, bee: Vector3 | undefined, chirp: Vector3 | undefined, _night: boolean) => {
    const t = performance.now();
    if (t - last < 45) return;
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    const pan = (p: Vector3) => delta.subVectors(p, camera.position).normalize().dot(right);
    const d = bee ? bee.distanceTo(camera.position) : 10;
    const s = engine.fields;
    s.approach = bee && previous < 10 ? 1000 * (previous - d) / (t - last) : 0;
    s.bee = previous = d;
    s.bee_pan = bee ? pan(bee) : 0;
    s.chirp = Number(!!chirp);
    s.chirp_pan = chirp ? pan(chirp) : 0;
    last = t;
  };
}

export function meeting(engine: Valley) {
  let hello = -Infinity;
  return {
    hello(bearing = 0, d = 2) {
      const now = performance.now();
      if (now - hello > 2000 && engine.event('hello', bearing, d)) hello = now;
    },
    update(distance: number, bearing = 0) {
      engine.fields.camp = Math.min(999, distance);
      engine.fields.camp_angle = bearing;
    },
  };
}
