// Release guard. The chapter imports main lazily, after checking WebGPU.
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = process.argv[2] ?? 'dist';
const read = (name) => readFileSync(join(dir, name), 'utf8');
const scripts = html => [...new Set([...html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+\.js)"/g)].map(m => m[1]))];
const walk = scripts(read('index.html'));
const loader = scripts(read('hold.html')).find(s => s.startsWith('assets/hold-'));
const main = walk.filter(s => s.startsWith('assets/main-'));
assert.equal(main.length, 1, 'Expected one main engine');
assert(loader, 'Missing game loader');
assert(read(loader).includes('import("./' + main[0].slice(7) + '")') ||
       read(loader).includes('import(`./' + main[0].slice(7) + '`)'), 'Game must load the same main engine');
assert(!walk.some(s => s.startsWith('assets/hold-')), 'Walking must not load a chapter script');
const bytes = (root, files) => files.reduce((n, file) => n + statSync(join(root, file)).size, 0);
const size = bytes(dir, walk);
console.log(main[0], size, 'initial JS bytes');
const baseline = process.argv[3];
if (baseline) {
  const extra = size - bytes(baseline, scripts(readFileSync(join(baseline, 'index.html'), 'utf8')));
  console.log(extra, 'extra bytes');
  assert(extra <= 2048, 'Walking entry grew by more than 2 KiB');
}
