// The land's data (relief, woods, roads, water, the picture of the ground, sounds; about 41 MB) is not in git. This takes
// it from the site and checks every file: npm run data (npm install does it too). Files that are already right are kept.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const SITE = process.env.SHIHANS_DATA ?? 'https://shihans3d.com/next/';
const list = Object.entries(JSON.parse(await readFile(new URL('./manifest.json', import.meta.url), 'utf8')));
const root = new URL('../public/', import.meta.url);
const sum = (b) => createHash('sha256').update(b).digest('hex');
let got = 0, kept = 0;
const stale = [];

async function one([name, { sha256 }]) {
  const file = new URL(name, root);
  const here = await readFile(file).catch(() => null);
  if (here && sum(here) === sha256) return void kept++;
  const r = await fetch(SITE + name.replace(/(\.[^./]+)$/, `.${sha256.slice(0, 10)}$1`)); // (named as src/stamped.ts names it)
  if (!r.ok) throw new Error(`${name}: the site answered ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer());
  if (sum(b) !== sha256) return void stale.push(name);
  await mkdir(dirname(file.pathname), { recursive: true });
  await writeFile(file, b);
  got++;
}

const queue = [...list];
await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await one(queue.shift()); }));
console.log(`data: ${got} files taken, ${kept} already here`);
if (stale.length) {
  console.error(`The site is at another state than this checkout (${stale.length} files differ, first ${stale[0]}). Run "git pull", then "npm run data".`);
  process.exit(1);
}
