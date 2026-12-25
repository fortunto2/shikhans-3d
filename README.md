# Shikhans in 3D

Four lone limestone hills on the river Belaya in Bashkortostan, the remains of a reef about 290 million years old, as a
real place in the browser: 21 km of valley, about four million trees and bushes around you, blades of grass, rock down to the lichen.
**Live: [shikhans.rustman.org](https://shikhans.rustman.org)** (new engine: [/next/](https://shikhans.rustman.org/next/)).

![The Belaya below Toratau in the evening](docs/river.jpg)

| | |
|---|---|
| ![A meadow at Toratau](docs/meadow.jpg) | ![In the wood at noon](docs/wood.jpg) |
| ![Mist at six in the morning](docs/dawn.jpg) | ![Night with the real stars](docs/night.jpg) |

Walk, cycle, ride a horse, glide, paddle down the river, or take the flying saucer. Hours of the day, real stars. Shakhtau,
one of the four, was dug away for soda; a flight page shows it in the years it still stood.

## Run

Needs Node 24 and a browser with WebGPU (Chrome, Edge, Safari 26).

```bash
npm install      # also takes the land's data from the site, 41 MB (again: npm run data)
npm run dev      # http://localhost:5173
npm run build
```

`?hill=kushtau&hour=6&seed=5` in the address: another hill, hour, world. The same seed grows the same world.

## What is where

| | |
|---|---|
| `src/nanite-lib/` | the cluster renderer (from threejs-nanites, MIT) |
| `src/forge/`, `src/ground/` | bark, leaves and rock made on the device from a seed |
| `src/meadow/`, `src/grass*.ts`, `src/flowers.ts` | the meadow: stands of grass and the flowers of the steppe |
| `src/river/`, `src/sky/` | water and banks; clouds, mist, sun, moon and stars |
| `src/ride/` | the ways to move, with their sounds |
| `land/` | the programs that make the land: relief, woods, water |
| `data/` | the list of the land's files with their checksums; the files themselves come from the site into `public/valley/` |
| `docs/engine-notes.md` | notes on the renderer by its first author |

## Measured, reconstructed, invented

Measured: the relief (Toratau with a drone, 0.4 m), rivers, lakes, woods. Reconstructed: Shakhtau before the quarry, from old
maps and photographs. Invented, from the seed: each single tree, blade and stone.

## Help and license

See [CONTRIBUTING.md](CONTRIBUTING.md). Free for people, with the author and the site named; commercial use by written permission;
not licensed to the Russian state: [LICENSE](LICENSE). Parts by others: [NOTICE.md](NOTICE.md).

---

**По-русски.** Шиханы в браузере: четыре горы, река, лес и луг, сделанные с любовью к месту. Помощь нужна, прежде всего от тех,
кто знает эти места: [CONTRIBUTING.md](CONTRIBUTING.md). Людям бесплатно и без спроса, с указанием автора и сайта;
для бизнеса по письменному разрешению; российским государственным органам не разрешается.
