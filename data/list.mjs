// Writes data/manifest.json: every file of the land under public/ that git does not keep, with its size and checksum.
// data/get.mjs downloads by this list, so run it (npm run data:list) in the same hour the site gets new data.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const kept = readFileSync(join(root, '.gitignore'), 'utf8').split('\n').filter(line => line.startsWith('public/'));
const list = {};
for (const folder of kept) {
  const files = readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name !== '.DS_Store')
    .map(entry => join(entry.parentPath, entry.name)).sort();
  for (const file of files) {
    const bytes = readFileSync(file);
    const name = relative(join(root, 'public'), file).split(sep).join('/');
    list[name] = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  }
}
writeFileSync(join(root, 'data/manifest.json'), JSON.stringify(list, null, 1) + '\n');
console.log(Object.keys(list).length, 'data files');
