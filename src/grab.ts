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

/** Fetches a file; a dropped connection, a busy server or a file not there yet (the seconds of a deploy) is tried again after 0.4, 1.2 and
 * 3.6 s (a phone's network drops one of forty files). */
export async function grab(url: string): Promise<Response> {
  let cache: RequestCache = 'default';
  for (let wait = 400; ; wait *= 3) {
    const r = await fetch(versioned(url), { cache }).catch((e: unknown) => (wait > 4000 ? Promise.reject(new Error(`${url}: ${String(e)}`)) : null));
    if (r?.ok) return r;
    if (wait > 4000 || (r && r.status < 500 && r.status !== 429 && r.status !== 404)) throw new Error(`${url}: ${r?.status}`);
    if (r?.status === 404) cache = 'reload'; // (past a "not there" that the browser may have kept)
    await new Promise((done) => setTimeout(done, wait));
  }
}
