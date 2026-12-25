/**
 * The seed the invented part of the world grows from (?seed=N): the stone's holes, shells and lichen, the loose blocks, which tree stands
 * where and how it has branched, the blades of grass. The hill, the river, the roads and where the woods are come from surveys: they stay.
 * 1 = the world as it was judged.
 */
export const SEED = Math.min(99999, Math.max(1, Math.trunc(Number(new URLSearchParams(location.search).get('seed') ?? 1)) || 1));
/** What to mix into an integer hash: 0 for seed 1, so that world stays as it was. (Workers have no page address: they are handed this.) */
export const SALT = Math.imul(SEED - 1, 0x2545f491) >>> 0;
