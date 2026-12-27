import font from './flags.woff2?url';

/** Two letters of a country as its flag; nothing for what is not a country (Cloudflare says XX for unknown, T1 for Tor). */
export const flag = (land:string) => /^[A-Z]{2}$/.test(land) && land!=='XX' ? String.fromCodePoint(...[...land].map((c) => c.charCodeAt(0)+0x1f1a5)) : '';

/** For elements that show flags. Windows has none in its fonts and writes two letters: only there 77 KB are fetched, with the first flag. */
export const face = "Flags, Inter, system-ui, sans-serif";
export function flags() {
  if (/Windows/.test(navigator.userAgent)) document.fonts.add(new FontFace('Flags', 'url('+font+')', { unicodeRange:'U+1F1E6-1F1FF' }));
}
