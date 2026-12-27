// The staircase on the measured hill (public/valley, needs the data): node src/stair.test.mjs
import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const text = (s) => ({ format: 'module', shortCircuit: true, source: `export default ${JSON.stringify(s)}` });
registerHooks({ load: (url, ctx, next) => url.endsWith('?raw') ? text(readFileSync(new URL(url.slice(0, -4)), 'utf8')) : url.endsWith('?url&inline') ? text(`data:;base64,${readFileSync(new URL(url.split('?')[0])).toString('base64')}`) : next(url, ctx) });
globalThis.location = { search: '' }; globalThis.matchMedia = () => ({ matches: false }); globalThis.self = globalThis; globalThis.addEventListener = () => {};
const skip = !existsSync(new URL('../../public/valley/hill.bin', import.meta.url));
const v = await import('../valley.ts'), { plan, Way, corner, STEPS, HALF, BERTH } = await import('./course.ts');
if (!skip) {
  const f = async (n) => { const b = readFileSync(new URL(`../../public/valley/${n}`, import.meta.url)); return v.unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  const [strip, hill, detail] = await Promise.all(['strip.bin', 'hill.bin', 'detail.bin'].map(f));
  Object.assign(v.WIDE, v.stripGrid(strip)); v.installFine('toratau', hill, detail);
}
const P = skip ? [] : plan(v.heightAt), w = skip ? null : new Way(P);
const along = (step, go) => { for (const p of P) for (let u = 0; u < p.len; u += step) go(p, u, [p.a[0] + p.dx * u, p.a[1] + p.dz * u]); };

test('697 steps in flights of 3 to 16 with a level piece after each, ten places', { skip }, () => {
  assert.equal(P.reduce((n, p) => n + p.steps, 0), STEPS);
  P.forEach((p, i) => { assert.equal(p.steps > 0, i % 2 === 0); if (p.steps) assert.ok(p.steps >= 3 && p.steps <= 16, `${p.steps}`); });
  const rise = (P.at(-1).yb - P[0].ya) / STEPS;
  assert.ok(rise > 0.14 && rise < 0.185, `a step of ${rise}`);
  assert.equal(P.filter((p) => p.bench).length, 10);
  const len = P.reduce((n, p) => n + Math.hypot(p.len, p.yb - p.ya), 0);
  console.log(`rise ${(rise * 100).toFixed(1)} cm, ${P.length} pieces, ${len.toFixed(0)} m along the deck, climb ${(P.at(-1).yb - P[0].ya).toFixed(1)}`);
});
test('the ground never comes through the deck, and it stands low', { skip }, () => {
  let least = Infinity, most = 0, sum = 0, n = 0;
  along(0.2, (p, u, [x, z]) => { const y = p.ya + (p.yb - p.ya) * u / p.len; for (const s of [-HALF, 0, HALF]) least = Math.min(least, y - v.heightAt(x - p.dz * s, z + p.dx * s)); const h = y - v.heightAt(x, z); most = Math.max(most, h); sum += h; n++; });
  let out = Infinity; for (const p of P) if (p.out) for (let u = 0; u <= p.len; u += 0.3) for (let t = 0; t <= 1; t += 0.2) { const s = Math.sign(p.out) * HALF + p.out * t; out = Math.min(out, p.ya - v.heightAt(p.a[0] + p.dx * u - p.dz * s, p.a[1] + p.dz * u + p.dx * s)); }
  console.log(`over the ground: least ${least.toFixed(2)}, mean ${(sum / n).toFixed(2)}, most ${most.toFixed(2)} m; widened places least ${out.toFixed(2)}, ${P.filter((p) => p.out).length} of 10 widened`);
  assert.ok(least > 0, `${least}`); assert.ok(out > 0, `${out}`); assert.ok(sum / n < 1.6); assert.ok(most < 3.5);
});
test('a walker climbs it from foot to top holding one key, without a jump of the eye, and cannot leave it sideways', { skip }, () => {
  const p = { x: P[0].a[0] + 2, z: P[0].a[1] }; let y = v.heightAt(p.x, p.z), jump = 0, k = 0, i = 0;
  const top = P.at(-1).b;
  for (; i < 60 * 200 && Math.hypot(p.x - top[0], p.z - top[1]) > 0.6; i++) {
    // he looks some metres up the way and is pushed to the left all the time
    while (k < P.length - 1 && Math.hypot(P[k].b[0] - p.x, P[k].b[1] - p.z) < 1.2) k++;
    const a = Math.atan2(P[k].b[1] - p.z, P[k].b[0] - p.x) + 0.35 * Math.sin(i / 50);
    p.x += Math.cos(a) * 4.2 / 60; p.z += Math.sin(a) * 4.2 / 60;
    w.rails(p, 0.35, y);
    const g = Math.max(v.heightAt(p.x, p.z), w.deckAt(p.x, p.z));
    if (i > 60) jump = Math.max(jump, Math.abs(g - y));
    y = g;
  }
  console.log(`up in ${(i / 60).toFixed(0)} s, the largest step of the eye ${(jump * 100).toFixed(0)} cm, on top ${y.toFixed(1)}`);
  assert.ok(Math.hypot(p.x - top[0], p.z - top[1]) <= 0.6, `stuck at piece ${k} of ${P.length}`);
  assert.ok(jump < 0.17, `${jump}`); // (one step of the stairs)
});
test('from outside the rails hold a walker and a horse', { skip }, () => {
  let through = 0, tried = 0;
  for (let k = 4; k < P.length - 4; k += 3) for (const side of [-1, 1]) for (const rider of [false, true]) {
    const q = P[k], h = new Way(P), m = [q.a[0] + q.dx * q.len / 2, q.a[1] + q.dz * q.len / 2], p = { x: m[0] - q.dz * side * 6, z: m[1] + q.dx * side * 6 };
    for (let i = 0; i < 600; i++) { p.x += q.dz * side * 0.07; p.z -= q.dx * side * 0.07; h.rails(p, rider ? 0.75 : 0.35, rider ? undefined : v.heightAt(p.x, p.z)); }
    tried++; const s = (p.z - m[1]) * q.dx - (p.x - m[0]) * q.dz; if (s * side < 0) through++;
  }
  console.log(`${through} of ${tried} came through`); assert.equal(through, 0);
});

test('who jumped over the rail and stands below is not called back onto the deck', { skip }, () => {
  let tried = 0;
  for (let k = 4; k < P.length - 4; k++) {
    const q = P[k], m = [q.a[0] + q.dx * q.len / 2, q.a[1] + q.dz * q.len / 2], y = (q.ya + q.yb) / 2;
    if (q.out || y - v.heightAt(...m) < 1.2) continue;
    const h = new Way(P), p = { x: m[0], z: m[1] };
    h.rails(p, 0.35, y); // on the deck
    // a double jump flies him over the rail (nobody asks the rails in the air), and he comes down 1.6 m beside it
    p.x = m[0] - q.dz * 1.6; p.z = m[1] + q.dx * 1.6;
    const g = v.heightAt(p.x, p.z), was = { ...p };
    for (let i = 0; i < 5; i++) h.rails(p, 0.35, g);
    assert.ok(Math.hypot(p.x - was.x, p.z - was.z) < 0.6, `piece ${k}: pulled by ${Math.hypot(p.x - was.x, p.z - was.z)}`);
    assert.ok(Math.max(v.heightAt(p.x, p.z), h.deckAt(p.x, p.z)) - g < 0.8, `piece ${k}: lifted`);
    tried++;
  }
  console.log(`${tried} jumps off the deck`); assert.ok(tried > 10);
});

test('the hand rails are one line from the foot to the top', { skip }, () => {
  const world = (p, [u, w], y) => [p.a[0] + p.dx * u - p.dz * w, y, p.a[1] + p.dz * u + p.dx * w];
  let gap = 0, square = 0;
  for (const side of [-HALF, HALF]) for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], end = world(a, corner(a, b, a.len, side), a.yb), start = world(b, corner(b, a, 0, side), b.ya);
    gap = Math.max(gap, Math.hypot(...end.map((c, k) => c - start[k])));
    square = Math.max(square, Math.hypot(...world(a, [a.len, side], a.yb).map((c, k) => c - world(b, [0, side], b.ya)[k])));
  }
  console.log(`widest gap at a joint ${(gap * 1000).toFixed(2)} mm, with square ends ${(square * 100).toFixed(0)} cm`);
  assert.ok(gap < 1e-3); assert.ok(square > 0.05);
});
test('whoever walks up beside it, leaning on the rails, never has one before his eyes', { skip }, () => {
  // the nearest the picture may come to steel: the corner of the near plane at 70 degrees and 16 by 9
  const need = 0.3 * Math.hypot(1, Math.tan((70 * Math.PI) / 360), Math.tan((70 * Math.PI) / 360) * 16 / 9);
  for (const side of [-1, 1]) {
    const h = new Way(P), q = P[2], p = { x: q.a[0] - q.dz * side * 3, z: q.a[1] + q.dx * side * 3 };
    let near = Infinity, k = 2, on = 0, jump = 0, away = 0, mark = { ...p };
    for (let i = 0; i < 60 * 400 && k < P.length - 3; i++) {
      const q = P[k], was = { ...p };
      if ((p.x - q.a[0]) * q.dx + (p.z - q.a[1]) * q.dz > q.len) { k++; continue; }
      // (a resting place stands out in his way: he steps back from it and goes round)
      if (i % 30 === 29) { if (Math.hypot(p.x - mark.x, p.z - mark.z) < 0.5 && away <= 0) away = 70; mark = { ...p }; }
      const lean = away-- > 0 ? -1.4 : 0.6, go = away > 0 ? 0 : 1;
      p.x += (q.dx * go + q.dz * side * lean) * 0.06; p.z += (q.dz * go - q.dx * side * lean) * 0.06;
      h.rails(p, BERTH, v.heightAt(p.x, p.z));
      jump = Math.max(jump, Math.hypot(p.x - was.x, p.z - was.z));
      for (const r of P.slice(Math.max(0, k - 2), k + 3)) {
        const u = (p.x - r.a[0]) * r.dx + (p.z - r.a[1]) * r.dz, w = (p.z - r.a[1]) * r.dx - (p.x - r.a[0]) * r.dz;
        const d = Math.hypot(u - Math.min(r.len, Math.max(0, u)), w - Math.min(HALF + Math.max(0, r.out), Math.max(-HALF + Math.min(0, r.out), w)));
        if (d < near) [near, on] = [d, k];
      }
    }
    console.log(`side ${side}: nearest ${near.toFixed(2)} m (piece ${on}), needed ${need.toFixed(2)}, longest step ${jump.toFixed(2)}, reached ${k} of ${P.length}`);
    assert.ok(k >= P.length - 3, `stuck at ${k}`); assert.ok(near > need, `${near}`); assert.ok(jump < 1, `thrown ${jump} m aside`);
  }
});
test('at the foot and the top nobody is thrown aside, a walker gets on, a rider does not', { skip }, () => {
  let worst = 0, where = '', on = 0, tried = 0;
  for (const top of [false, true]) for (const rider of [false, true]) for (let off = -1.8; off <= 1.81; off += 0.05) for (const slant of [-0.5, 0, 0.5]) {
    // towards the open end from three metres, `off` beside the middle line where he would meet it
    const h = new Way(P), q = top ? P.at(-1) : P[0], o = top ? q.b : q.a, s = top ? -1 : 1, d = [q.dx * s, q.dz * s];
    const e = [d[0] - d[1] * slant, d[1] + d[0] * slant].map((c) => c / Math.hypot(1, slant)), p = { x: o[0] - e[0] * 3 - d[1] * off, z: o[1] - e[1] * 3 + d[0] * off };
    let y = v.heightAt(p.x, p.z), deck = false;
    for (let i = 0; i < 75; i++) {
      p.x += e[0] * 0.07; p.z += e[1] * 0.07;
      const was = { ...p };
      if (rider) h.rails(p, 0.75); else h.rails(p, BERTH, y);
      const push = Math.hypot(p.x - was.x, p.z - was.z);
      if (push > worst) [worst, where] = [push, `${top ? 'top' : 'foot'} ${rider ? 'rider' : 'walker'} ${off.toFixed(2)} ${slant}`];
      y = Math.max(v.heightAt(p.x, p.z), rider ? -Infinity : h.deckAt(p.x, p.z));
      const u = ((p.x - o[0]) * q.dx + (p.z - o[1]) * q.dz) * s, w = (p.z - o[1]) * q.dx - (p.x - o[0]) * q.dz;
      deck ||= u > 0 && u < 1 && Math.abs(w) < HALF;
    }
    if (rider) assert.ok(!deck, `a rider on the stairs, ${off}`); else if (Math.abs(off) < 0.5 && !slant) { tried++; on += +deck; }
  }
  console.log(`the hardest push ${worst.toFixed(2)} m (${where}), ${on} of ${tried} got on`);
  assert.equal(on, tried); assert.ok(worst < 0.2, `${worst}`);
});
