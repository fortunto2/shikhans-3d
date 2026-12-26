// Run with node tools/people/contact.ts. Replay a walk, stop, pivot and
// run on three slopes. Read the actual packed float matrices, including yaw.
import { Vector3 } from 'three/webgpu';
import { Person } from '../../src/people/pose.ts';
for (const grade of [-.3, 0, .3]) {
  const p = new Person('woman', 1460, 1110, 0, (_x, z) => 140 + (z - 1110) * grade);
  p.go(1460, 1120);
  const last: (Vector3 | null)[] = [];
  const heels: (Vector3 | null)[] = [];
  let heelDrift = 0, rollIntervals = 0;
  let max = 0, n = 0, stretch = 0;
  for (let j = 0; j < 1200; j++) {
    if (j === 530) p.turn(Math.PI * .7);
    if (j === 700) p.go(1466, 1110, 3.4);
    p.update(1 / 60);
    for (const [i, f] of p.feet.entries()) {
      const b = i ? 8 : 3;
      const m = p.matrices[b + 2].clone().fromArray(Float32Array.from(p.matrices[b + 2].elements));
      const pt = new Vector3(.094 * f.s, .004, .184).applyMatrix4(m);
      const heel = new Vector3(.094 * f.s, .004, -.069).applyMatrix4(m);
      const previous = heels[i];
      if (previous && (f.landing || f.locked)) {
        heelDrift = Math.max(heelDrift, previous.distanceTo(heel));
        rollIntervals++;
      }
      heels[i] = f.landing ? heel : null;
      const prev = last[i];
      if (prev && f.locked) {
        max = Math.max(max, prev.distanceTo(pt));
        n++;
      }
      last[i] = f.locked ? pt : null;
      stretch = Math.max(stretch, new Vector3().setFromMatrixColumn(p.matrices[b], 1).length() / p.k);
    }
  }
  console.log({ grade, intervals: n, maxMetres: max, stretch, heelDrift, rollIntervals });
  if (!n || !(max < .01) || !(heelDrift < .01)) throw Error('Boot moved during stance');
}
