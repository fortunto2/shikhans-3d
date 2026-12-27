import { audit } from './nanite-lib/startup-audit.ts';
// The world is made once. Leaves, trees and the litter under them grow in workers from their orders alone, the same at every visit, and that
// held a phone's start for some ten seconds. What a worker has made stays on the device (Cache Storage) under the worker's own file name, which
// is a print of its code, and a print of its orders: a new version of either is another name, made anew once. No storage: made at every visit.
const SHELF = 'made', NAMED = /\/([\w-]+-[\w-]{8})\.js$/;
const KINDS = { Float32Array, Uint32Array, Int32Array, Uint16Array, Int16Array, Uint8Array, Uint8ClampedArray, Int8Array };
type Kind = keyof typeof KINDS;
type View = InstanceType<(typeof KINDS)[Kind]>;
/** From a worker: an entry it has used, with its bytes if it is new. */
export interface Keepsake { kept: string; blob?: Blob }

/** A value of plain objects and typed arrays as bytes: the length of a line of JSON, the line, the arrays one after another. */
export function pack(value: unknown): BlobPart[] {
  const arrays: BlobPart[] = [];
  let at = 0;
  const line = new TextEncoder().encode(JSON.stringify(value, (_, v: unknown) => {
    if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('JSON has no ' + v);
    if (!ArrayBuffer.isView(v)) return v;
    const kind = v.constructor.name;
    if (!(kind in KINDS)) throw new Error('Not kept: ' + kind);
    arrays.push(v as unknown as BlobPart);
    at += v.byteLength;
    return { $: kind, at: at - v.byteLength, n: (v as View).length };
  }));
  return [Uint32Array.of(line.length), line, ...arrays];
}
/** The value again; every array has a buffer of its own (the workers hand them over). */
export function unpack(bytes: ArrayBuffer): unknown {
  const from = 4 + new DataView(bytes).getUint32(0, true);
  return JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, from - 4)), (_, v: { $?: Kind; at: number; n: number } | null) => {
    if (!v?.$) return v;
    const Kind = KINDS[v.$], end = from + v.at + v.n * Kind.BYTES_PER_ELEMENT;
    if (end > bytes.byteLength) throw new Error('Cut short');
    return new Kind(bytes.slice(from + v.at, end));
  });
}

/** In a worker: what `make` makes of `job`, from the shelf if it was made before. */
export async function kept<T>(job: unknown, make: () => T | Promise<T>): Promise<T> {
  const worker = NAMED.exec(self.location.pathname)?.[1], tell = (note: Keepsake): void => (self as unknown as Worker).postMessage(note);
  let url = '';
  if (worker && typeof caches !== 'undefined') try {
    const print = new Uint8Array(await crypto.subtle.digest('SHA-256', await new Blob(pack(job)).arrayBuffer()));
    url = `${self.location.origin}/made/${worker}/${Array.from(print.subarray(0, 12), (b) => b.toString(16).padStart(2, '0')).join('')}`;
    const found = await caches.match(url, { cacheName: SHELF });
    if (found) {
      const bytes = await found.arrayBuffer();
      const end = audit?.begin('parse','cached object');
      const value = unpack(bytes) as T;
      end?.();
      tell({ kept: url });
      return value;
    }
  } catch { /* (a private window, a damaged entry: made again, and the entry written over) */ }
  const endCacheMiss = audit?.begin('jobs', 'cache miss');
  const value = await make();
  endCacheMiss?.();
  if (url) try { tell({ kept: url, blob: new Blob(pack(value)) }); } catch { /* (no room for the copy) */ }
  return value;
}

/** On the page: how many entries this visit found and how many it made. */
export const shelf = { found: 0, made: 0 };
const used = new Set<string>();
let writing: Promise<unknown> = Promise.resolve();
/** Listens for a worker's keepsakes; to be called before its other listeners are set, which never see them. The page writes: a worker is let go as soon as it is idle. */
export function collect(worker: Worker): void {
  worker.addEventListener('message', (e: MessageEvent<Partial<Keepsake> | undefined>) => {
    const { kept: url, blob } = e.data ?? {};
    if (!url) return;
    e.stopImmediatePropagation();
    used.add(url);
    shelf[blob ? 'made' : 'found']++;
    // (one after another, so a phone holds one copy at a time in its hands)
    if (blob) writing = writing.then(async () => (await caches.open(SHELF)).put(url, new Response(blob))).catch(() => {});
  });
}
/** Throws away what this visit had no use for: the makings of older versions. */
export async function sweep(): Promise<void> {
  await writing;
  if (!used.size) return;
  const cache = await caches.open(SHELF);
  for (const { url } of await cache.keys()) if (!used.has(url)) await cache.delete(url);
}
