// What one says in the valley is sealed in his browser for each listener apart; the server carries sealed letters and keeps none.
// The keys live as long as the page. They are introduced by the server, so this holds against its logs and anyone who reads the traffic,
// not against a server rewritten to hand out keys of its own.
const curve = { name:'ECDH', namedCurve:'P-256' };
const bytes = new TextEncoder();
const pack = (a:Uint8Array) => btoa(String.fromCharCode(...a));
const unpack = (s:string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
/** A letter is bound to its two ends: sent on to a third, or back, it does not open. */
const ends = (from:number, to:number) => bytes.encode(from+'>'+to);

export interface Seal {
  readonly key:string;
  close(theirs:string, from:number, to:number, text:string):Promise<string>;
  open(theirs:string, from:number, to:number, sealed:string):Promise<string>;
}

export async function seal():Promise<Seal> {
  const mine = await crypto.subtle.generateKey(curve, false, ['deriveBits']);
  const shared = new Map<string, Promise<CryptoKey>>();
  async function derive(theirs:string) {
    const them = await crypto.subtle.importKey('raw', unpack(theirs), curve, false, []);
    const bits = await crypto.subtle.deriveBits({ name:'ECDH', public:them }, mine.privateKey, 256);
    const seed = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name:'HKDF', hash:'SHA-256', salt:new Uint8Array(), info:bytes.encode('shikhans talk 1') },
      seed, { name:'AES-GCM', length:256 }, false, ['encrypt', 'decrypt']);
  }
  function between(theirs:string) {
    let k = shared.get(theirs);
    if (!k) shared.set(theirs, k = derive(theirs));
    return k;
  }
  return {
    key:pack(new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey))),
    async close(theirs, from, to, text) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const body = await crypto.subtle.encrypt({ name:'AES-GCM', iv, additionalData:ends(from, to) }, await between(theirs), bytes.encode(text));
      const all = new Uint8Array(12+body.byteLength);
      all.set(iv);
      all.set(new Uint8Array(body), 12);
      return pack(all);
    },
    async open(theirs, from, to, sealed) {
      const all = unpack(sealed);
      const body = await crypto.subtle.decrypt({ name:'AES-GCM', iv:all.subarray(0, 12), additionalData:ends(from, to) }, await between(theirs), all.subarray(12));
      return new TextDecoder().decode(body);
    },
  };
}
