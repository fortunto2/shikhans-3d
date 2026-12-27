// This repository is public. Refuses what must not leave the author's machine.
//   node scripts/public.mjs            every file git has or would take
//   node scripts/public.mjs --push     the commits about to be pushed (git's pre-push lines on stdin)
//   node scripts/public.mjs --selftest plants one of each kind and expects the refusal
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
const LINES = [
  ['a home folder', /\/(?:Users|home)\/[a-z][\w.-]*\//],
  ['an e-mail address', /(?<![\w.+-])(?!git@)[\w.+-]+@(?!users\.noreply\.github\.com|example\.)[\w-]+\.(?:com|co|org|net|ru)\b/],
  ['a private network address', /\b(?:192\.168|10\.\d+|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.\d+\.\d+\b/],
  ['a key', /\b(?:sk-[\w-]{16,}|gh[pousr]_\w{20,}|AKIA[A-Z0-9]{16}|eyJ[\w-]{20,}\.)|BEGIN [A-Z ]*PRIVATE KEY/],
];
// the land's data stays on the site (data/manifest.json lists it); one state of it once entered a local branch
const DATA = /^public\/(?:valley|audio|life|people)\//;
const BIG = 5 << 20;
const SKIP = /(?:^|\/)package-lock\.json$|\.lock$|^scripts\/public\.mjs$/;

function judge(name, bytes) {
  const found = [];
  if (DATA.test(name)) found.push(`${name}: the land's data`);
  if (bytes.length > BIG) found.push(`${name}: ${(bytes.length / 2 ** 20).toFixed(1)} MB`);
  if (SKIP.test(name) || bytes.includes(0)) return found;
  bytes.toString('utf8').split('\n').forEach((line, i) => {
    for (const [what, pattern] of LINES) if (pattern.test(line)) found.push(`${name}:${i + 1}: ${what}`);
  });
  return found;
}

function tree() {
  const files = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0');
  return files.filter(f => f && statSync(f, { throwIfNoEntry: false })?.isFile()).flatMap(f => judge(f, readFileSync(f)));
}

function pushed(lines) {
  const found = [];
  for (const line of lines.split('\n').filter(Boolean)) {
    const [, sha] = line.split(' ');
    if (/^0+$/.test(sha)) continue;
    const seen = new Set();
    for (const row of git('log', '--format=', '--raw', '--no-abbrev', '--diff-filter=AMR', '-m', sha, '--not', '--remotes=origin').split('\n')) {
      const [head, ...names] = row.split('\t');
      const blob = head.split(' ')[3], name = names.at(-1);
      if (!name || seen.has(blob + name)) continue;
      seen.add(blob + name);
      found.push(...judge(name, execFileSync('git', ['cat-file', 'blob', blob], { maxBuffer: 1 << 28 })));
    }
  }
  return found;
}

function selftest() {
  const bad = {
    'a.md': '/Users/someone/x', 'b.md': 'someone@gmail.com', 'c.md': '192.168.1.4', 'd.md': 'ghp_' + 'a'.repeat(24),
    'public/valley/x.bin': 'x', 'e.bin': '\0'.repeat(BIG + 1),
  };
  const missed = Object.entries(bad).filter(([name, text]) => judge(name, Buffer.from(text)).length !== 1).map(([name]) => name);
  if (judge('ok.md', Buffer.from('git@github.com:a/b.git 1.0.0.1')).length) missed.push('ok.md refused');
  return missed.map(name => `selftest: ${name}`);
}

const mode = process.argv[2];
const found = mode === '--selftest' ? selftest() : mode === '--push' ? pushed(readFileSync(0, 'utf8')) : tree();
if (found.length) { console.error('NOT PUBLIC\n  ' + found.slice(0, 40).join('\n  ')); process.exit(1); }
console.log('public: nothing private');
