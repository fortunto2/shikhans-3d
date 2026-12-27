import '../moves-real.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

// An ancient world costs a tenth of the wood. What the page has learned about this machine must come out of the visit unchanged.
test('nothing is learned about the machine while an ancient world is drawn', async () => {
  const { createRemember } = await import('../auto-remember.ts');
  const kept = new Map([['q', JSON.stringify({ tier: 3, scale: .6, tau: 8 })]]);
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  let now = { tier: 3, scale: .6, tau: 8 };
  const auto = { on: true, remember: 'q', maxTau: 8, away: false };
  const step = createRemember(auto, { value: 8 }, { first: () => null, start: (s) => (now = s), still: () => true, current: () => now });
  step(0);
  auto.away = true;
  now = { tier: 0, scale: 1, tau: 1 };
  step(20000);
  assert.equal(JSON.parse(kept.get('q')).tier, 3);
  auto.away = false;
  step(40000);
  assert.equal(JSON.parse(kept.get('q')).tier, 0); // (and is learned again at home)
});
