// The data files by the fingerprint of what's in them (vite.config.ts): asked for as hill.bin?v=1a2b3c4d5e, a browser keeps them for good
// (the site says so for /next/valley/ and the others) and after a new version downloads only what has changed.
declare const __FILES__: Record<string, string>;
const PRINTS: Record<string, string> = typeof __FILES__ === 'undefined' ? {} : __FILES__;
export const versioned = (url: string): string => {
  const print = PRINTS[/(?:valley|audio|sky|life)\/[^?#]*$/.exec(url)?.[0] ?? ''];
  return print ? `${url}?v=${print}` : url;
};

/** Fetches a file; a dropped connection or a busy server is tried again after 0.4, 1.2 and 3.6 s (a phone's network drops one of forty files). */
export async function grab(url: string): Promise<Response> {
  for (let wait = 400; ; wait *= 3) {
    const r = await fetch(versioned(url)).catch((e: unknown) => (wait > 4000 ? Promise.reject(new Error(`${url}: ${String(e)}`)) : null));
    if (r?.ok) return r;
    if (wait > 4000 || (r && r.status < 500 && r.status !== 429)) throw new Error(`${url}: ${r?.status}`);
    await new Promise((done) => setTimeout(done, wait));
  }
}
