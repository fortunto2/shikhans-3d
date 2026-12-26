// Valley is also used by height-only workers. They don't need to import
// the survey or allocate its index.
export let roadLine: ((x: number, z: number) => number) | undefined;
export function setRoadClearance(query: NonNullable<typeof roadLine>) {
  roadLine = query;
}
