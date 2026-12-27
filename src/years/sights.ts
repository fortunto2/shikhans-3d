import { HILLS, type HillKey } from '../hill.ts';
import { ice, reef } from './index.ts';
const shore = HILLS.shakhtau.spawn; // on the bank of the quarry's lake, Kushtau behind the white benches
/** What a year has to show: the hill it is at, and where to stand there (x, z in that hill's metres, up over the ground, yaw, pitch).
 * The names have their labels and lines in src/text.ts; whoever moves the slider need not search a valley of 33 km for a small engine. */
export type Sight = 'whole' | 'rail' | 'camp' | 'rope' | 'yard' | 'pit' | 'water' | 'lake' | 'kushtau' | 'stairs' | 'reef' | 'slope' | 'herd' | 'frost';
export type Pose = [number, number, number, number, number];
export const sights: Record<Sight, [HillKey, Pose]> = {
  whole: ['shakhtau', [-1500, 1300, 350, -50, -16]],
  rail: ['shakhtau', [-5145, 1175, 5, 0, -5]],
  camp: ['toratau', [-420, 444, 72, 10, -31]],
  rope: ['shakhtau', [-1160, 912, 1.9, 59, 14]],
  yard: ['shakhtau', [-938, 932, 12, 25, 13]],
  pit: ['shakhtau', [640, 840, 480, 49, -22]],
  water: ['shakhtau', [-198, 137, 90, 49, -17]],
  lake: ['shakhtau', [shore.x, shore.z, 1.7, shore.yaw, -3]],
  kushtau: ['kushtau', [-2600, 1500, 350, -60, -12]],
  stairs: ['toratau', [412, -10, 1.7, 98, 12]],
  reef: ['toratau', [0, 16, 2.1, 3, -10]],
  slope: ['toratau', [-150, 60, 12, -60, -12]],
  herd: ['toratau', [-1450, 620, 1.7, -66, 0.6]],
  frost: ['toratau', [4, 24, 1.7, 10, -16]],
};
export const seen: Record<number, Sight[]> = {
  [reef]: ['reef', 'slope'], [ice]: ['herd', 'frost'],
  1949: ['whole', 'rail', 'camp'], 1962: ['rope', 'yard'], 1975: ['rope', 'pit'], 1984: ['rope', 'pit'],
  2012: ['pit'], 2016: ['water', 'pit'], 2022: ['lake', 'kushtau'], 2024: ['stairs', 'lake'],
};
