// Which of the four hills the page stands at (?hill=kushtau). Each has its own 12.8 km square of measured land in public/valley/<key>/ (../land.py),
// its middle at the origin; Toratau's lies in public/valley/ itself. No imports: the workers read it too, and are told the hill with their files (valley.ts).
export interface Hill {
  /** m: half the side of the hill's own fine square, and the step of its ground picture (kind.jpg). */
  half: number;
  kindStep: number;
  /** The carved ledges on top of the survey (detail.bin). */
  carved: boolean;
  /** Metres from Toratau's middle. */
  at: [x: number, z: number];
  top: { x: number; z: number };
  spawn: { x: number; z: number; yaw: number };
  /** The bank raster: its corner (m) and size in 5 m texels; the Belaya with 110 m to spare. */
  river: { x: number; z: number; w: number; h: number };
}
export const HILLS = {
  toratau: { half: 1200, kindStep: 1, carved: true, at: [0, 0], top: { x: 0, z: 0 }, spawn: { x: -1450, z: 620, yaw: -66 }, river: { x: -5400, z: -6600, w: 640, h: 2048 } },
  shakhtau: { half: 1600, kindStep: 2, carved: false, at: [-1027.1, -10586.9], top: { x: 0, z: 0 }, spawn: { x: -350, z: 325, yaw: 0 }, river: { x: -6200, z: -6600, w: 1300, h: 2640 } },
  kushtau: { half: 2200, kindStep: 2, carved: false, at: [-929.9, -15329.7], top: { x: -78, z: 2 }, spawn: { x: -540, z: 1100, yaw: -38 }, river: { x: -6400, z: -6600, w: 1380, h: 2640 } },
  yuraktau: { half: 1200, kindStep: 2, carved: false, at: [-120.3, -20819.3], top: { x: -2, z: -12 }, spawn: { x: -1064, z: -116, yaw: -107 }, river: { x: -2800, z: -2900, w: 512, h: 1900 } },
} satisfies Record<string, Hill>;
export type HillKey = keyof typeof HILLS;
const asked = typeof document === 'undefined' ? null : new URLSearchParams(location.search).get('hill');
export let HILL_KEY: HillKey = asked && Object.hasOwn(HILLS, asked) ? (asked as HillKey) : 'toratau';
export let hill: Hill = HILLS[HILL_KEY];
/** In a worker: the page's hill. */
export const setHill = (key: HillKey): void => void ((HILL_KEY = key), (hill = HILLS[key]));
