import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// The hour's slider moved to the panel and the camp still asked for '#clock input': null, and the page did not start (26 Dec 2026).
test('the camp finds the slider where the clock puts it', () => {
  const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const [, line] = read('./page.ts').match(/createClock\(\$\('(\w+)'\)/);
  assert.ok(read('../index.html').includes(`id="${line}"`));
  const asked = readdirSync(new URL('.', import.meta.url), { recursive: true }).filter((f) => /\.ts$/.test(f)).flatMap((f) => [...read('./' + f).matchAll(/'#(\w+) input'/g)].map((m) => m[1]));
  assert.ok(asked.length > 0);
  assert.deepEqual([...new Set(asked)], [line]);
});
