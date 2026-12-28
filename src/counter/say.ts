type Told = [name: string, dims?: Record<string, string>, metrics?: Record<string, number>];
const counter = () => (globalThis.window as { sda?: (...a: Told) => void } | undefined)?.sda;
/** Our own counter (no cookies, no names): the site puts it on the page when it is built, everywhere else this says nothing.
 * `dims.placement` is what a report splits an event by. Never words, names or exact places of people. */
export const say = (...a: Told): void => counter()?.(...a);
const told = new Set<string>();
/** The same, once in the page's life. */
export function sayOnce(...a: Told): void {
  if (told.has(a[0]) || !counter()) return;
  told.add(a[0]);
  say(...a);
}
