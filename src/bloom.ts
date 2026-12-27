// What flowers on the hills and where. The species are those photographed in flower on Yuraktau on 8 June 2025 (plantarium.ru, point 13321),
// with bedstraw, dropwort, yarrow and ox-eye daisy of the same meadows; form, height and colour of each by hand. A place has two or three of
// them, by two slow noises, so a field is violet here, yellow there and white further on; stony ground has its own set.
import { vec3, vec4, int, mix, smoothstep, floor, fract, uniformArray, select } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { season } from './autumn.ts';
import { SALT } from './seed.ts';
import { noiseAt } from './noise-map.ts';
import type { Float, Vec2, Vec4 } from './types.ts';

/** How a flower head is built of florets (src/flowers.ts). */
export const SPIKE = 0, UMBEL = 1, DAISY = 2, BALL = 3, FROTH = 4;
interface Bloom {
  name: string; form: number;
  petal: [number, number, number]; heart: [number, number, number]; // linear
  tall: [number, number]; // m
  head: [number, number]; // its radius and length, m
  floret: number; // half a floret, m
}
const b = (name: string, form: number, petal: Bloom['petal'], heart: Bloom['heart'], tall: Bloom['tall'], head: Bloom['head'], floret: number): Bloom => ({ name, form, petal, heart, tall, head, floret });
// (in the order of the noise: neighbours in the list grow side by side, and the middle of it is commonest)
const MEADOW = [
  b('Isatis tinctoria', FROTH, [0.84, 0.66, 0.04], [0.46, 0.5, 0.06], [0.6, 0.95], [0.09, 0.26], 0.011),
  b('Lathyrus tuberosus', BALL, [0.74, 0.09, 0.3], [0.8, 0.4, 0.5], [0.3, 0.5], [0.026, 0.02], 0.012),
  b('Achillea millefolium', UMBEL, [0.84, 0.82, 0.74], [0.66, 0.6, 0.3], [0.3, 0.6], [0.042, 0.014], 0.011),
  b('Salvia tesquicola', SPIKE, [0.2, 0.08, 0.58], [0.13, 0.06, 0.2], [0.4, 0.7], [0.011, 0.2], 0.0085),
  b('Galium verum', FROTH, [0.82, 0.63, 0.03], [0.5, 0.48, 0.05], [0.3, 0.6], [0.045, 0.2], 0.009),
  b('Leucanthemum vulgare', DAISY, [0.88, 0.88, 0.86], [0.82, 0.5, 0.02], [0.3, 0.55], [0.026, 0], 0.005),
  b('Campanula sibirica', SPIKE, [0.3, 0.22, 0.78], [0.2, 0.16, 0.42], [0.28, 0.5], [0.024, 0.2], 0.013),
  b('Filipendula vulgaris', UMBEL, [0.88, 0.82, 0.68], [0.74, 0.42, 0.4], [0.4, 0.75], [0.045, 0.03], 0.012),
  b('Securigera varia', BALL, [0.98, 0.64, 0.81], [0.63, 0.19, 0.42], [0.66, 0.91], [0.055, 0.085], 0.013),
  b('Stachys recta', SPIKE, [0.84, 0.78, 0.5], [0.4, 0.42, 0.18], [0.3, 0.5], [0.014, 0.18], 0.009),
];
export const VETCH = MEADOW.findIndex((plant) => plant.name === 'Securigera varia');
const STONY = [
  b('Verbascum lychnitis', SPIKE, [0.86, 0.78, 0.38], [0.5, 0.46, 0.16], [0.7, 1.15], [0.024, 0.4], 0.016),
  b('Tanacetum kittaryanum', UMBEL, [0.84, 0.56, 0.02], [0.6, 0.36, 0.02], [0.15, 0.35], [0.032, 0.008], 0.009),
  b('Thymus', BALL, [0.54, 0.25, 0.56], [0.4, 0.16, 0.34], [0.06, 0.13], [0.014, 0.014], 0.007),
  b('Hedysarum grandiflorum', SPIKE, [0.82, 0.78, 0.44], [0.6, 0.6, 0.34], [0.18, 0.35], [0.02, 0.12], 0.015),
  b('Psephellus sibiricus', DAISY, [0.66, 0.2, 0.5], [0.5, 0.12, 0.38], [0.14, 0.3], [0.024, 0], 0.005),
  b('Gypsophila altissima', FROTH, [0.84, 0.82, 0.82], [0.5, 0.54, 0.4], [0.25, 0.5], [0.1, 0.16], 0.007),
];
const ALL = [...MEADOW, ...STONY], v4 = (x: number[]) => new THREE.Vector4(...x);
export const petals = uniformArray<'vec4'>(ALL.map((s) => v4([...s.petal, s.form])), 'vec4'); // (rgb, form)
export const hearts = uniformArray<'vec4'>(ALL.map((s) => v4([...s.heart, s.floret])), 'vec4'); // (rgb, half a floret)
export const shapes = uniformArray<'vec4'>(ALL.map((s) => v4([...s.tall, ...s.head])), 'vec4'); // (shortest, tallest, the head's radius, its length)

/** 0..1, about evenly, from the bell of two noises: which of the list grows at `p`. */
const sortAt = (p: Vec2, level?: number): Float => noiseAt(p.mul(0.017).add(57), level).mul(0.9).add(noiseAt(p.mul(0.07).add(5), level).mul(0.35));
const even = (n: Float): Float => smoothstep(-0.66, 0.66, n);
export const vetchAt = (p: Vec2, level?: number) => smoothstep(0.24, 0.45,
  noiseAt(p.mul(0.082).add(23 + (SALT & 63)), level).add(noiseAt(p.mul(0.42).add(11), level).mul(0.22)));
/** The species (an index of the tables) of a plant at `p`; `own` -0.5..0.5: its own chance, `stony` 0..1: on stones. (compute) */
export const speciesAt = (p: Vec2, own: Float, stony: Float, patch = vetchAt(p, 0)): Float => {
  const f = even(sortAt(p, 0).add(own.mul(0.55)));
  return select(stony.greaterThan(0.5), f.mul(STONY.length - 0.001).floor().add(MEADOW.length), select(patch.greaterThan(own.add(0.55)), VETCH, f.mul(MEADOW.length - 0.001).floor()));
};
/** How thick the flowers stand at `p`: 0.04 (a grassy place) .. 1 (a flowery one). */
export const bloomAt = (p: Vec2, level?: number, patch = vetchAt(p, level)): Float => {
  const field = noiseAt(p.mul(0.029).add(13), level).mul(0.75).add(noiseAt(p.mul(0.13).add(91), level).mul(0.35));
  return mix(smoothstep(-0.3, 0.36, field).mul(0.36).add(0.04), 1, patch).mul(season.mul(-0.94).add(1));
};
// A place mixes about three species either side of its own (`own` in speciesAt), so from afar it has their mean: the petals' colours blurred along the
// list. Stepping from one species' colour to the next drew the noise's contour lines over the meadows, seen from above.
const washes = uniformArray<'vec4'>(MEADOW.map((_, i) => {
  const w = MEADOW.map((_, j) => Math.exp(-(((i - j) / 1.8) ** 2) / 2)), sum = w.reduce((x, y) => x + y);
  return v4([...[0, 1, 2].map((c) => MEADOW.reduce((x, s, j) => x + s.petal[c] * w[j], 0) / sum), 1]);
}), 'vec4');
/** What the flowers at `p` come to from afar: their mean colour, and (a) how thick they stand. `grain`: a noise of some metres, -0.5..0.5. */
export const bloomTint = (p: Vec2, grain: Float, level?: number): Vec4 => {
  const f = even(sortAt(p, level)).mul(MEADOW.length - 1.001), i = int(floor(f));
  // (a colony of vetch is clumps between grass, its heads a twelfth of the ground: as one even wash it read as bare red soil from the air)
  const patch = vetchAt(p, level);
  return vec4(mix(mix(washes.element(i).rgb, washes.element(i.add(1)).rgb, fract(f)), vec3(0.81, 0.37, 0.62), patch), bloomAt(p, level, patch).mul(mix(1, smoothstep(-0.18, 0.3, grain).mul(0.95), patch)));
};
