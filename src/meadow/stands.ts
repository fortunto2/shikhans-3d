// One field for the height and colour of the sward. Small eddies break
// up the margins without turning each tuft into a separate stand.
import { mix, smoothstep, vec2, vec3 } from 'three/tsl';
import { noiseAt } from '../noise-map.ts';
import { SALT } from '../seed.ts';
import type { Vec2 } from '../types.ts';

export function standAt(p: Vec2, level?: number) {
  const q = p.add(vec2((SALT & 255) / 4, ((SALT >>> 8) & 255) / 4));
  const edge = noiseAt(q.mul(0.31).add(37), level);
  const field = noiseAt(q.mul(0.058).add(71), level).add(edge.mul(0.24));
  const tall = smoothstep(0.04, 0.29, field);
  const silver = smoothstep(0.24, 0.46, field.negate());
  const straw = smoothstep(0.12, 0.42, noiseAt(q.mul(0.077).add(18), level).add(edge.mul(0.18)));
  const green = mix(vec3(0.29, 0.44, 0.115), vec3(0.205, 0.31, 0.105), tall);
  const cool = mix(green, vec3(0.38, 0.47, 0.31), silver);
  return {
    colour: mix(cool, mix(vec3(0.62, 0.48, 0.24), vec3(0.39, 0.315, 0.125), tall), straw),
    height: mix(0.87, 1.36, tall).sub(silver.mul(0.17)), tall,
  };
}
