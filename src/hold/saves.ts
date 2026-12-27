// If storage is full, keep the rejected original intact for this visit.
const protectedKeys = new Set<string>();
export function read(key:string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function put(key:string, value:string|null) {
  if (protectedKeys.has(key)) return false;
  try {
    if (value===null) localStorage.removeItem(key);
    else localStorage.setItem(key,value);
    return true;
  } catch { return false; }
}
export function rejected(key:string, raw:string) {
  if (!put(key+'.bak',raw)) protectedKeys.add(key);
}
