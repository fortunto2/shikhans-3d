# Shihans in 3D

Four limestone hills of Bashkortostan as a real place in the browser: three.js 0.186, WebGPU, TSL shaders, TypeScript strict.
Live: https://shihans3d.com (`/next/` the valley, `/hold/` the game). This repository is where the engine and the game are
developed (since 2026-12-27); what is merged here is what gets released. It is **public**: read "What stays out" before adding a file.

`CLAUDE.local.md` (not in git, only on the author's machine) adds the release, the films and the state of work.

## Commands

```bash
npm install              # also downloads the land's data from the site, 46 MB, into public/valley (again: npm run data)
npm run dev              # http://localhost:5173
npm run check            # every check without a browser, side by side, ~40 s: before a merge or a release
npm run check -- quick   # what is public, where files live: the pre-commit hook and every agent turn, 1 s
npm run build            # types, then dist/
npm run harness -- --help   # screenshots and milliseconds without a screen (tools/AGENTS.md)
git config core.hooksPath .githooks   # once per checkout
```

Useful addresses: `?hill=toratau|shakhtau|kushtau|yuraktau&hour=6.6&year=1949&seed=5&room=off`; `window.__demo` is typed in `src/harness-api.ts`.

## Where to look

| | |
|---|---|
| `docs/engine-notes.md` | how the renderer works and the mistakes already made with it, by its first author. Long: search it, do not read it whole |
| `tools/AGENTS.md` | the harness: views, probes, A/B, flicker and popping tests |
| `docs/agent-camera.md` | the page as eight tools for an agent: camera, flights, a film, year and hour (`src/agent/`) |
| `README.md` table "What is where" | the folders of `src/` |
| `src/webgpu-start.ts` → `src/webgpu-frame.ts` | how the page starts, what one frame does |
| `src/nanite-lib/` | the cluster renderer; imports nothing from the rest (`tools/check-lib.ts` checks it) |
| `src/forge/`, `src/squeeze/` | materials made on the device from a seed; texture compression at load time |
| `src/ride/rules.ts`, `src/hold/` | the ways to move; the game, which loads the same engine |
| `src/years/`, `src/built/` | the hills and what people built, by year (1949 to today) |
| `scripts/entropy.toml` | the place of every file: a new folder is one line there first |

## Rules

- **Look before "done".** A change people can see: the same view before and after, side by side, at noon and at a low sun,
  plus the frame's milliseconds. One browser with the world at a time: two share the card and both numbers are wrong.
- **The place is measured.** Relief, rivers, woods and roads come from data (`land/`, `data/`), x east and z south in metres from
  Toratau. The outline of a hill is never adjusted by eye. Reconstructed (Shakhtau before the quarry) is labelled as such.
- **Materials come from the seed**, no picture files. The same seed grows the same world on every device.
- **Weak devices count.** Phones hold about 700 MB of graphics memory for the whole page; at most 8 storage buffers per shader;
  a grass program stays under 145 KB of WGSL. A saving is measured on the device it is for.
- **Files under about 350 lines**, functions named for what they do. Texts of the page live in `src/text.ts`; the target is Russian,
  English and Bashkir everywhere. Bashkir names: Торатау, Ҡуштау, Йөрәктау, Шахтау.
- **Tests sit in the folder of what they test** as `*.test.mjs` (geometry, years, planting, shader text). A new rule comes with a test that fails without it.
- When the land's data changes: `npm run data:list` and commit `data/manifest.json` in the hour the site gets the data,
  otherwise a fresh checkout downloads files that do not match.

## TSL traps (each cost a day)

- A `Fn` with a layout is built anew per shader; share values with `.toVar()` at the root, before any `If` or `select`.
- No implicit derivatives inside `If`: take them outside, sample with `.grad()` or `.level()`.
- A variable first assigned in one branch is reset in the next one. Black pixels then read as a saving: look at the image.
- three.js refills the whole mip chain of a render target after every render into it; fill an atlas's mips once.

## What stays out of this repository

`scripts/public.mjs` refuses most of it before a commit and again before a push: home folders, e-mails, private addresses, keys,
the land's data, files over 5 MB. It cannot see the rest, so watch for it: names, faces and photographs of people, pictures that are
not ours, exact coordinates of archaeological sites or rare plants, footage of the 2020 protests. Never bypass it with `--no-verify`.

## Git

Work on `main`, small commits, English messages. A long or risky piece gets its own branch and worktree. Parts made by others
stay named in `NOTICE.md`; licence terms are the author's to change.
