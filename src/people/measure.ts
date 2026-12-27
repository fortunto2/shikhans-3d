export const stride = 29;
// Half-widths in the 1.76 m block, before the actor's stature is applied.
export function measures(id: number) {
  const child = id >= 5, woman = id === 0 || id === 3;
  return {
    shoulder: child ? .223 : woman ? .15 : .173,
    height: child ? 1.44 : 1.384,
    sleeve: child ? 1 : woman ? .71 : .8,
    reach: child ? .303 : .276,
    cuff: child ? .272 : woman ? .227 : .241,
    wrist: child ? .868 : .843,
  };
}
