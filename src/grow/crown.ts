type Point = [number, number, number];

// Space colonisation (Runions et al., 2007), restricted to scaffold limbs.
// Growing tips share a cloud of sky samples. A captured sample stops feeding
// other shoots. Empty sectors leave a hole or a short, shed branch.
export function crown(rand: () => number, count: number, radius: number, kind: string, foot: (t: number) => Point, centre: (t: number) => Point, stand: boolean) {
  const pine = kind === 'pine', oak = kind === 'oak', lime = kind === 'lime';
  const lift = pine ? .03 : oak ? .16 : kind === 'aspen' ? .52 : .34;
  const sky: Point[] = [];
  const bias = rand() * Math.PI * 2;
  for (let i = 0; i < count * 13; i++) {
    const a = rand() * Math.PI * 2, t = rand();
    // The lit envelope of a closed stand flattens at the top. Keep
    // the inner attractors for open trees with low spreading limbs.
    const r = radius * (stand ? .66 + .36 * rand() : .53 + .5 * rand()) * (1 + .16 * Math.cos(a - bias)) *
      (4 * t * (1 - t)) ** (stand ? .24 : pine ? .15 : oak ? .26 : .42) * (lime ? 1.36 - .72 * t : 1);
    const [x, y, z] = centre(t);
    sky.push([x + r * Math.cos(a), y, z + r * Math.sin(a)]);
  }
  let angle = 0, level = 0;
  const shoots = Array.from({ length: count }, (_, i) => {
    if (kind === 'maple' && i % 2) angle += Math.PI;
    else {
      angle = rand() * 2 * Math.PI;
      level = (i + rand()) / count;
      if (pine) level = Math.floor(level * 5) / 5 + .08;
    }
    const root = foot(level);
    const rise = centre(level)[1] - root[1];
    const reach = radius * (stand ? (.62 + .4 * rand()) * (1 - .34 * level ** 2) : (.55 + .47 * rand()) * (1 - .36 * level));
    const first: Point = [root[0] + Math.cos(angle) * reach * .24, root[1] + rise * .23, root[2] + Math.sin(angle) * reach * .24];
    return { path: [root, first], level, angle, length: Math.hypot(reach, rise), live: true };
  });
  for (let step = 1; step < 5; step++) {
    const pulls = shoots.map(() => [0, 0, 0, 0]);
    for (let i = sky.length - 1; i >= 0; i--) {
      const p = sky[i];
      let best = Infinity, winner = -1;
      for (let j = 0; j < count; j++) {
        const s = shoots[j], tip = s.path[step];
        if (!tip) continue;
        const x = p[0] - tip[0], y = p[1] - tip[1], z = p[2] - tip[2];
        const d = x * x + z * z + y * y;
        if (d < best) {
          best = d;
          winner = j;
        }
      }
      if (winner < 0) break;
      if (best < radius * radius * .029) {
        sky.splice(i, 1);
        continue;
      }
      const sum = pulls[winner], tip = shoots[winner].path[step];
      for (let k = 0; k < 3; k++) sum[k] += (p[k] - tip[k]) / Math.sqrt(best);
      sum[3]++;
    }
    shoots.forEach((s, j) => {
      const [x, y, z, n] = pulls[j], tip = s.path[step];
      if (!tip) return;
      if (!n) {
        s.live = step >= 3;
        return;
      }
      const prev = s.path[step - 1], momentum = .35 * 5 / s.length;
      const turn = (rand() - .5) * (oak ? .79 : .29);
      const dx = x / n + momentum * (tip[0] - prev[0]) + turn * Math.sin(s.angle);
      const dz = z / n + momentum * (tip[2] - prev[2]) - turn * Math.cos(s.angle);
      const dy = y / n + momentum * (tip[1] - prev[1]) + lift + (pine ? (step - 2) * .24 : 0);
      const len = s.length * .21 / Math.hypot(dx, dy, dz);
      s.path.push([tip[0] + len * dx, tip[1] + len * dy, tip[2] + len * dz]);
    });
  }
  // Training the ends of fast-growing leaders towards the light leaves
  // a broad shoulder above the clear bole. Blend the displacement along
  // the path before any secondary twigs are attached.
  if (stand && (kind === 'birch' || kind === 'aspen')) {
    for (const { path, level, angle, live } of shoots) {
      if (!live) continue;
      const tip = path[path.length - 1];
      const t = .31 + .68 * Math.sqrt(level);
      const [x, y, z] = centre(t);
      const reach = radius * Math.sqrt(1 - t ** 3) * (.74 + .14 * Math.sin(3 * angle + bias));
      const dx = x + Math.cos(angle) * reach - tip[0], dz = z + Math.sin(angle) * reach - tip[2];
      const dy = y - tip[1];
      for (let i = 1; i < path.length; i++) {
        const w = .8 * i / (path.length - 1);
        path[i][0] += dx * w;
        path[i][1] += dy * w;
        path[i][2] += dz * w;
      }
    }
  }
  return shoots;
}
