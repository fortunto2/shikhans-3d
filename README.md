# Shihans in 3D

Four lone limestone hills on the river Belaya in Bashkortostan, the remains of a reef about 290 million years old, as a
real place in the browser: 21 km of valley, about four million trees and bushes around you, blades of grass, rock down to the lichen.
**Live: [shihans3d.com](https://shihans3d.com)** the valley at [/next/](https://shihans3d.com/next/), the game *Song of the Shihans* at [/hold/](https://shihans3d.com/hold/).

![The Belaya below Toratau in the evening](docs/river.jpg)

| | |
|---|---|
| ![A meadow at Toratau](docs/meadow.jpg) | ![In the wood at noon](docs/wood.jpg) |
| ![Mist at six in the morning](docs/dawn.jpg) | ![Night with the real stars](docs/night.jpg) |

Walk, cycle, ride a horse, fly on the winged Akbuzat, glide, paddle down the river, or take the flying saucer. Hours of the day, real stars. Shakhtau,
one of the four, was dug away for soda; move the year back and it stands again, in eight steps from 1949 to today.

## Run

Needs Node 24 and a browser with WebGPU (Chrome, Edge, Safari 26).

```bash
npm install      # also takes the land's data from the site, 46 MB (again: npm run data)
npm run dev      # http://localhost:5173
npm run build
```

`?hill=kushtau&hour=6&seed=5` in the address: another hill, hour, world. The same seed grows the same world.

## One file, no network

[Releases](https://github.com/fortunto2/shikhans-3d/releases/latest) hold the whole page as one file for Windows and one for macOS
(58 MB for Windows, 101 MB for macOS, everything inside), for people whose network does not let the site through. `desktop/` is the program: a few
hundred lines of Rust without dependencies that serve the built page to this computer only and open it in a window of Edge or
Chrome with the strong graphics card asked for. `npm run build`, then `cargo run --release --manifest-path desktop/Cargo.toml`
does the same from a checkout, on Linux too. A tag `v*` builds and publishes both (`.github/workflows/desktop.yml`).

## What is where

| | |
|---|---|
| `src/nanite-lib/` | the cluster renderer (from threejs-nanites, MIT) |
| `src/forge/`, `src/ground/` | bark, leaves and rock made on the device from a seed |
| `src/meadow/`, `src/grass*.ts`, `src/flowers.ts` | the meadow: stands of grass and the flowers of the steppe |
| `src/river/`, `src/sky/` | water and banks; clouds, mist, sun, moon and stars |
| `src/ride/` | the ways to move, with their sounds |
| `src/hold/`, `hold.html` | the game: a hillfort, a night, and a gate to hold until dawn |
| `src/years/` | the same ground in other years |
| `land/` | the programs that make the land: relief, woods, water |
| `desktop/` | the page as one file: a small local server and the window |
| `data/` | the list of the land's files with their checksums; the files themselves come from the site into `public/valley/` |
| `docs/engine-notes.md` | notes on the renderer by its first author |

## Measured, reconstructed, invented

Measured: the relief (Toratau with a drone, 0.4 m), rivers, lakes, woods. Reconstructed: Shakhtau before the quarry, from old
maps and photographs. Invented, from the seed: each single tree, blade and stone.

## Make it with us

What is needed now, with and without code: [CONTRIBUTING.md](CONTRIBUTING.md). Free for people, with the author and the site named; commercial use by written permission;
not licensed to the Russian state: [LICENSE](LICENSE). Parts by others: [NOTICE.md](NOTICE.md).

---

**По-русски.** Шиханы в браузере: четыре горы, река, лес и луг, сделанные с любовью к месту. Помощь нужна, прежде всего от тех,
кто знает эти места: [CONTRIBUTING.md](CONTRIBUTING.md). Людям бесплатно и без спроса, с указанием автора и сайта;
для бизнеса по письменному разрешению; российским государственным органам не разрешается.
