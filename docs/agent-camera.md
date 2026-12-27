# Filming the valley

Use the normal WebGPU page at `/next/` without `?harness`. The page registers eight tools with `document.modelContext`, falling back to `navigator.modelContext`. Scripts can call the same eight async functions on `window.valley` with or without WebMCP. Wait for `window.valley` and a true `ready` before directing the camera. WebMCP returns JSON in text content or an error with `isError`. Direct calls return objects or reject.

| Tool | Input and effect |
| --- | --- |
| `valley_state` | `{}` reads readiness, nearest hill, coordinate origin, camera, flight activity, year, hour, current autumn blend and ride. |
| `valley_places` | `{}` lists four hill centres, historical viewpoints with their years and the clock's named hour presets. |
| `camera_set` | Supply any of `x, z, height, y, yaw, pitch, fov, look`. Omitted coordinates stay fixed. Use either `height` above terrain or absolute `y`. Use either angles or `look`. |
| `camera_fly` | `{keys}` flies a banked spline and resolves with `status` of `completed` or `stopped`. |
| `film_record` | Same input and status as flight. Offers a silent canvas download and returns its suggested `file` name. |
| `world_set` | Any of `year` (1949, 1962, 1975, 1984, 2012, 2016, 2022, 2024), decimal local `hour` (0–24), boolean `autumn`. Uses the page controls, including their URL and season preference updates. Allow three seconds for terrain and 2.5 seconds for foliage to settle. |
| `ride_start` | `{mode}` selects bike, horse, akbuzat, glider, sup or ufo using the current position and the page's ride rules. |
| `ride_stop` | `{}` dismounts to walking. |

## Three shots in one take

Run in the page console after loading. The camera approaches Toratau, arcs across its flank, then pulls up and away. The four keys join three moves in one 15-second clip.

```js
const v = window.valley;
const { hills, hours } = await v.valley_places();
const hill = hills.find(h => h.id === 'toratau');
const shot = (seconds, dx, dz, height) => ({
  seconds, x: hill.x + dx, z: hill.z + dz, height, look: hill.id
});
await v.world_set({ hour: hours.gold });
await v.camera_set({ fov: 58, look: hill.id });
const film = await v.film_record({ keys: [
  shot(0, -1700, 1200, 520),
  shot(5, -700, 850, 360),
  shot(10, 700, 850, 400),
  shot(15, 1650, 200, 750)
] });
console.log(film.status, film.file);
```

## Limits and decisions

- Coordinates are metres relative to the hill loaded at startup. Changing the nearest hill keeps that origin. Yaw zero faces negative z, positive yaw turns left, positive pitch looks up. Angles and vertical FOV use degrees. The page clamps x and z to ±27,200 m, y to at least 0.6 m above terrain and at most 9,000 m, pitch to ±1.55 radians and zoom to 1–5×. Terrain clearance does not avoid trees or buildings.
- Each of 2–120 keys supplies x, z, one altitude, look and absolute seconds starting at zero and strictly increasing through at most 60. Look accepts a place id or a point with x, z and optional y or height. Without altitude it aims at terrain. Historical sights are viewing positions. Use their yaw, pitch and height with `camera_set` to reproduce the view. Hill centres and historical views come from `hill.ts` and `years/sights.ts`. The clock supplies shared hours. There are no invented per-place hours or archaeological listings.
- A new camera or ride command replaces a flight. Keyboard, touch, mouse press or drag, pointer-locked movement, wheel and focus loss hand control back immediately. A stopped recording offers the partial clip if frames were encoded. Reading state or changing light does not interrupt filming.
- Recording uses MediaRecorder and canvas capture at up to 30 fps inside 1920 × 1080, without enlarging the canvas. Keep the tab visible. The browser chooses the format and controls downloads. No video is uploaded. The recording canvas, encoder and input listeners exist only during use. Without WebMCP, tool code loads on the first direct call.

## Local check

Use Node 24 or newer. Run `npm run build`, then `npm run preview -- --port 4173`. From another terminal run `node tools/agent-camera-check.mjs 4173`. The check uses installed Chrome headlessly, stubs WebMCP before navigation, exercises all eight tools and saves four PNGs and a ten-second Toratau clip in `tools/out/agent-camera/`. Inspect the images and play the clip to verify the picture. Run the Node suite with `node --test --test-concurrency=2 $(find src -name '*.test.mjs')`.
