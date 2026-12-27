import { hill, HILLS } from '../hill.ts';
import { centre, closest } from '../survey.ts';
import { slope } from '../life/motion.ts';
import { bank } from '../river/course.ts';
import { heightAt } from '../valley.ts';
import type { Fields } from './engine.ts';
import type { Site, TimeSound } from './listener.ts';

const deg = 180 / Math.PI;
const { sin, cos, hypot, abs } = Math;
const crossings = { toratau: [-66, 48], shakhtau: [19, 57], kushtau: [93, 51], yuraktau: [-101, 48] };

// Fallback for a page sending just story(year). Match sea/herd.ts at
// arrival and use one physical centre for each group as it walks the arc.
function route(s: Fields) {
  const key = closest(s.z), q = centre(key), spawn = HILLS[key].spawn;
  const x = q.x + spawn.x, z = q.z + spawn.z;
  if (hypot(s.x - x, s.z - z) <= 5) {
    const [yaw, range] = crossings[key];
    return { x, z, heading: yaw / deg, range };
  }
  const yaw = s.yaw / deg;
  let best = Infinity, heading = yaw, range = 500;
  for (const angle of [0, .26, -.26, .48, -.48, .85, -.85, 1.4, -1.4, 2.3, -2.3, 3.14]) {
    const h = yaw + angle, dx = -sin(h), dz = -cos(h);
    for (const r of (s.altitude < 100 ? [46, 53, 59] : [455, 545, 635])) {
      const a = s.x + dx * r, b = s.z + dz * r, y = heightAt(a, b);
      let cost = 4 * abs(angle) + .023 * y + 8 * abs(slope(a, b, h, 12));
      if ((bank(a, b)?.d ?? 100) < 10) cost += 18;
      for (let i = 1; i < 20; i++) {
        const f = i / 20;
        const ridge = heightAt(s.x + dx * r * f, s.z + dz * r * f) - (s.altitude * (1 - f) + (y + 2) * f);
        if (ridge > 0) cost += 2 + ridge * .1;
      }
      if (cost < best) { best = cost; heading = h; range = r; }
    }
  }
  return { x: s.x, z: s.z, heading, range };
}

function locate(s: Fields, p: Site, h: number) {
  const x = p.x - s.x, z = p.z - s.z, y = p.y ?? heightAt(p.x, p.z) + h;
  return [hypot(x, z, y - s.altitude), deg * Math.atan2(x, -z)];
}

export function herds() {
  let start: ReturnType<typeof route> | undefined, began = 0;
  return (s: Fields, time: number, live?: TimeSound) => {
    if (s.year !== -20000 || s.tide > 0) {
      start = undefined;
      s.mammoth = s.saiga = 99999;
      return;
    }
    if ((!live?.mammoth || !live.saiga) && (!start || hypot(s.x - start.x, s.z - start.z) > 840)) {
      start = route(s); began = time;
    }
    const point = (small: boolean) => {
      const { x, z, heading, range } = start!;
      const radius = small ? 62 : 38;
      const arc = (small ? 1.04 : .69) * (time - began) / radius;
      const side = radius * sin(arc), far = (small ? 786 : range) + radius * (1 - cos(arc));
      return { x: x + side * cos(heading) - far * sin(heading), z: z - side * sin(heading) - far * cos(heading) };
    };
    [s.mammoth, s.mammoth_angle] = locate(s, live?.mammoth ?? point(false), 2.5);
    [s.saiga, s.saiga_angle] = locate(s, live?.saiga ?? point(true), .8);
  };
}

// Sample the metre-scale windrows in sea/pigment.ts. Ignore subsole
// limestone flecks and screen-space shading. An explicit snow mask wins.
const fract = (x: number) => x - Math.floor(x);
const smooth = (x: number) => x * x * (3 - 2 * x);
const sat = (x: number) => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function salt(i: number, j: number) {
  const a = i - 251 * Math.floor(i / 251), b = j - 241 * Math.floor(j / 241);
  const h = fract((a * 17 + b * 37 + a * b) * .011391);
  const k = fract((b * 13 - a * 31 + a * a) * .017457);
  return fract((h + 1.17) * (k + 1.89) * 23.87);
}
function stone(x: number, z: number) {
  const a = Math.floor(x), b = Math.floor(z), u = smooth(fract(x));
  return mix(mix(salt(a, b), salt(a + 1, b), u), mix(salt(a, b + 1), salt(a + 1, b + 1), u),
    smooth(fract(z))) - .5;
}
export function onCrust(s: Fields) {
  const x = s.x + hill.at[0], z = s.z + hill.at[1], a = x + .127 * z, b = z - .127 * x;
  const u = heightAt(s.x - 1, s.z) - heightAt(s.x + 1, s.z);
  const v = heightAt(s.x, s.z - 1) - heightAt(s.x, s.z + 1);
  const length = hypot(u, v, 2), nx = u / length, ny = 2 / length;
  const loam = stone(.009 * a, .016 * b);
  const wind = stone(.085 * x + loam * 1.29, .157 * z + loam * 1.29);
  const edge = stone(.42 * a + wind * .82, 1.67 * b + wind * .82);
  const brush = smooth(sat((cos(.47 * x + .29 * z + 1.41 * sin(.291 * z)) +
    sin(.61 * z + .81 * sin(.37 * x)) + .68 * cos(.171 * x - .113 * z) + .94) / 2.47));
  const lee = nx + .13 * wind;
  const carry = .129 * sin(.16 * x - .95 * z + 1.7 * wind) + .16 * edge - .086 * brush;
  const exposed = .25 * loam + .36 * wind + .17 * edge - .29 * (brush - .42) + .38 * lee;
  const drift = smooth(sat((ny + exposed + carry - 1.032) / .165));
  const ridge = stone(x * .42, z * .42);
  const drape = stone((.92 * x + .39 * z) * .127, (.92 * z - .39 * x) * .193);
  const fill = smooth(sat((ny - 1.001 + .29 * lee + .57 * drape - .46 * ridge) / .18));
  const scree = Math.max(smooth(sat((s.altitude - s.height - 155) / 86)), 1 - smooth(sat((ny - .68) / .26)));
  return mix(drift, fill, scree) > .65;
}
