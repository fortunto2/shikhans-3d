// The data files by the fingerprint of what's in them (vite.config.ts): a build has hill.bin as hill.1a2b3c4d5e.bin, a browser keeps it for
// good (the site says so for every folder of public/) and after a new version downloads only what has changed.
import { stamped } from './stamped.ts';

declare const __FILES__: Record<string, string>;
const PRINTS: Record<string, string> = typeof __FILES__ === 'undefined' ? {} : __FILES__; // (empty on the dev server)
export const versioned = (url: string): string => {
  const parts = url.split('/');
  for (let i = 0; i < parts.length; i++) { // (the address may start with ./, ../ or the whole site's)
    const print = PRINTS[parts.slice(i).join('/')];
    if (print) return stamped(url, print);
  }
  return url;
};

/** The bytes of a file, or a picture as a blob; a dropped connection, a busy server or a file not there yet (the seconds of a deploy) is tried again after 0.4, 1.2 and
 * 3.6 s (a phone's network drops one of forty files).
 * The body is read here too: a line that broke in the middle of a file failed the whole start ("Load failed", "The I/O read operation failed" on iPhones, Dec 2026). */
export function grab(url: string): Promise<ArrayBuffer>;
export function grab(url: string, as: 'blob'): Promise<Blob>;
export async function grab(url: string, as?: 'blob'): Promise<ArrayBuffer | Blob> {
  let cache: RequestCache = 'default';
  for (let wait = 400; ; wait *= 3) {
    let r: Response | null = null;
    try {
      r = await fetch(versioned(url), { cache });
      if (r.ok) return await (as ? r.blob() : r.arrayBuffer());
    } catch (e) {
      if (wait > 4000) throw new Error(`${url}: ${String(e)}`);
      if (r) cache = 'reload'; // (it may be the browser's own copy that cannot be read)
      r = null;
    }
    if (wait > 4000 || (r && r.status < 500 && r.status !== 429 && r.status !== 404)) throw new Error(`${url}: ${r?.status}`);
    if (r?.status === 404) cache = 'reload'; // (past a "not there" that the browser may have kept)
    await new Promise((done) => setTimeout(done, wait));
  }
}
