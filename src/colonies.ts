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
export const plants = [
  b('Isatis tinctoria', FROTH, [0.24, 0.33, 0.09], [0.17, 0.23, 0.06], [0.6, 0.95], [0.09, 0.26], 0.011),
  b('Lathyrus tuberosus', BALL, [0.74, 0.09, 0.3], [0.8, 0.4, 0.5], [0.3, 0.5], [0.026, 0.02], 0.012),
  b('Achillea millefolium', UMBEL, [0.84, 0.82, 0.74], [0.66, 0.6, 0.3], [0.4, 0.7], [0.042, 0.014], 0.011),
  b('Salvia tesquicola', SPIKE, [0.2, 0.08, 0.58], [0.13, 0.06, 0.2], [0.4, 0.7], [0.011, 0.2], 0.0085),
  b('Galium verum', FROTH, [0.82, 0.63, 0.03], [0.5, 0.48, 0.05], [0.4, 0.7], [0.045, 0.2], 0.009),
  b('Verbascum lychnitis', SPIKE, [0.86, 0.78, 0.38], [0.5, 0.46, 0.16], [0.7, 1.15], [0.024, 0.4], 0.016),
  b('Campanula sibirica', SPIKE, [0.3, 0.22, 0.78], [0.2, 0.16, 0.42], [0.35, 0.6], [0.024, 0.2], 0.013),
  b('Filipendula vulgaris', UMBEL, [0.88, 0.82, 0.68], [0.74, 0.42, 0.4], [0.4, 0.75], [0.045, 0.03], 0.012),
  b('Securigera varia', BALL, [0.98, 0.64, 0.81], [0.63, 0.19, 0.42], [0.66, 0.91], [0.055, 0.085], 0.013),
  b('Stachys recta', SPIKE, [0.84, 0.78, 0.5], [0.4, 0.42, 0.18], [0.3, 0.5], [0.014, 0.18], 0.009),
  b('Tanacetum kittaryanum', UMBEL, [0.84, 0.56, 0.02], [0.6, 0.36, 0.02], [0.15, 0.35], [0.032, 0.008], 0.009),
  b('Thymus', BALL, [0.54, 0.25, 0.56], [0.4, 0.16, 0.34], [0.06, 0.13], [0.014, 0.014], 0.007),
  b('Hedysarum grandiflorum', SPIKE, [0.82, 0.78, 0.44], [0.6, 0.6, 0.34], [0.18, 0.35], [0.02, 0.12], 0.015),
  b('Psephellus sibiricus', DAISY, [0.66, 0.2, 0.5], [0.5, 0.12, 0.38], [0.14, 0.3], [0.024, 0], 0.005),
  b('Gypsophila altissima', FROTH, [0.84, 0.82, 0.82], [0.5, 0.54, 0.4], [0.25, 0.5], [0.1, 0.16], 0.007),
];

// Plantarium photo IDs, or Y2011 = Yamalov et al., Vegetation of Russia 19,
// stony upper slopes of Toratau and Yuraktau. Extrapolation between hills,
// weights and dimensions are guesses. P871091 shows fruit by 8 June, so
// Isatis carries green pods throughout the summer/autumn control.
export const VETCH = plants.findIndex(p => p.name === 'Securigera varia');
export const FRUIT = plants.findIndex(p => p.name === 'Isatis tinctoria');
type RecordAtSite = [species: string, evidence: string];
// Each survey slot pairs turf with the alternative under the fine stony mask.
export const colonies: Record<string, [RecordAtSite, RecordAtSite][]> = {
  foot: [
    [['Filipendula vulgaris', 'P869726'], ['Stachys recta', 'P871135']],
    [['Lathyrus tuberosus', 'P871093'], ['Securigera varia', 'P869731']],
    [['Securigera varia', 'P869731'], ['Lathyrus tuberosus', 'P871093']],
    [['Stachys recta', 'P871135'], ['Filipendula vulgaris', 'P869726']],
  ],
  verge: [
    [['Salvia tesquicola', 'P871133'], ['Salvia tesquicola', 'P871133']],
    [['Verbascum lychnitis', 'P871100'], ['Verbascum lychnitis', 'P871100']],
  ],
  middle: [
    [['Stachys recta', 'P869744'], ['Isatis tinctoria', 'P871091']],
    [['Securigera varia', 'P869734'], ['Tanacetum kittaryanum', 'P869912']],
    [['Achillea millefolium', 'guess'], ['Hedysarum grandiflorum', 'P870715']],
    [['Galium verum', 'guess'], ['Psephellus sibiricus', 'P870423']],
  ],
  upper: [
    [['Campanula sibirica', 'Y2011'], ['Campanula sibirica', 'Y2011']],
    [['Stachys recta', 'guess'], ['Thymus', 'Y2011']],
    [['Galium verum', 'Y2011'], ['Gypsophila altissima', 'Y2011']],
  ],
  summit: [
    [['Campanula sibirica', 'guess'], ['Psephellus sibiricus', 'P821926']],
    [['Campanula sibirica', 'guess'], ['Hedysarum grandiflorum', 'P821654']],
    [['Galium verum', 'Plantarium 13321'], ['Campanula sibirica', 'guess']],
  ],
};
// Guesses in plants order. Low values scatter singles even in a drift,
// intermediate values form loose groups, high values concentrate in mats.
// Pack in the fractional part of the existing species table.
export const habit = [
  .16, .56, .62, .42, .38, // Isatis, Lathyrus, Achillea, Salvia, Galium
  .08, .18, .34, .74, .48, // Verbascum, Campanula, Filipendula, Securigera, Stachys
  .68, .98, .32, .52, .24, // Tanacetum, Thymus, Hedysarum, Psephellus, Gypsophila
];
export const BELL = plants.findIndex(p => p.name === 'Campanula sibirica');
export const slots = Object.entries(colonies).flatMap(([zone, row]) => row.map((pair, i) => {
  // A minority of each drift comes from another pair in the same habitat.
  const neighbour = row[(i + 1) % row.length];
  // Always pair bells with a different species, on rock as well as turf.
  const other = pair.map(([name], side) => name === neighbour[side][0] ? row[(i+2)%row.length][side] : neighbour[side]);
  return [...pair, ...other].map(([name]) => {
    const id = plants.findIndex(p => p.name === name);
    if (id < 0) throw new Error(name);
    return id;
  });
}));
