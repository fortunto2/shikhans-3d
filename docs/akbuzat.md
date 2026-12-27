# Akbuzat

## The ride

`akbuzat` is a mode like the others (`src/ride/rules.ts`), and everything of his lives in `src/ride/akbuzat/`:

| file | what |
|---|---|
| `flight.ts` | the rules of the air. Speed and height are one purse: Ctrl from high up is a stoop on half-closed wings, Space afterwards turns the speed into height, then he beats. Let go, he holds his height; over hills and crowns he rises by himself |
| `ride.ts` | from the motion to wingbeats, legs, head and rider (`passenger.js`) |
| `wild.ts` | his character: grazes, lets near one who walks, bolts twice from one who runs, then is tired of it. `PATIENCE` seconds on his back, then `homeward` to the nearest river |
| `loose.ts` | the one Akbuzat of the valley between his riders: called, caught, thrown off, loose again, on the ride's own rig |
| `model.ts`, `steed.js`, `plume.js`, `wings.js` | the body |

The page's button calls him, one has to come near; until then a beam stands over him, as over a visitor, and he blinks on the map (`sign.ts`, `src/room/map.ts`; Rustam, 2026-12-28). `rides.select('akbuzat')`, `?ride=akbuzat` and the agent's
`ride_start` put one straight on his back, without the five minutes. Under the harness he appears only when called.
`Motion.manner` says what he moves, collides and sounds like now: a horse on the ground, a wing above it. The legs come out below 5 m of a
descent, the wings fold after the touch; he lands neither on water nor in a wood.
The valley's own horses are his herd (`src/life/follow.ts`): within 600 m they come to him, graze around him, gallop after him, also
under him when he flies, and stay where he left them. They stop at a river or a wood. With him near they let one on foot come to 6 m.
Other visitors see him as code 8 of the room's row; the site's `room.js` has to allow it (0 to 8). Each visitor has his own loose one.
The wings have no sound of their own yet: in the air one hears the glider's wind.

## Filming a herd

Start the valley WebGPU view with `?akbuzat=3`. The three horses stand in front of the starting camera, facing along its yaw. Without a positive integer the startup code skips the dynamic import and installs no frame callback. No new page, assets or dependencies.

For a shot, place up to that many horses before each frame. Omitted horses hide. A sample is absolute, so repeating it holds the pose and scrubbing backwards works.

```js
window.__demo.akbuzat.setHerd([
  { x: 0, y: 12, z: -8, yaw: 0, phase: 1.2, air: 1, open: 1 }
])
```

Coordinates are metres, forward is −Z, yaw and phase are radians. The shot supplies world elevation at the foot plane. Phase drives both the gallop and wings in the filming hook. Use continuous phase, air and open curves. This hook assumes a 10 m/s gallop and flat local ground.

For gameplay, add `akbuzat().group` to the scene and call the returned rig's `update(t, {speed, air, climb, bank, h})`. Time is seconds, speed is nonnegative m/s, air targets 0–1, climb is signed normalized effort, bank is radians. Optional h(x,z) returns local terrain offset in metres. Move the group along the trajectory, including altitude. The mesh adds a transient leap. Optional `work` (0–1) is how hard he beats. Runtime limits air travel to 1.2/s and integrates leg and wing clocks independently. The first sample initializes the state directly.

## Round two construction

- Reviewed REVIEW-valley.jpg and REVIEW-target.jpg. Prioritized a deep chest and distinct jaw, tucked flank and readable hindquarters in silhouette. The valley image is the old model. Only the local software renderer was used for the replacement.
- steed.js builds one indexed surface across head, neck, trunk and all four limbs. Smooth unions of oriented muscle volumes are meshed with surface nets at 34 mm near and 68 mm far. Each vertex blends adjacent rest-relative joint transforms. The transverse axis stays stable as the leg swings through vertical. Separate hooves, ears and face details follow joint-local transforms. The default mount still uses its original geometry and a fresh gait table.
- plume.js uses 155 mane, 35 forelock and 145 tail ribbons near. Curved stations share animated bones. Speed and air lift the hair and time drives travelling waves. The wind is procedural, with no simulation state.
- The scapular mass is part of the torso. Small feathers overlap it and rows of coverts overlap the cambered flight feathers. Each near primary has an extra weighted tip pivot. Fold still compresses span and chord. Opaque double-sided vertex colours and roughness 0.71 keep a single material. Warm dorsal highlights fade into cooler lower surfaces with grey knees and muzzle.
- One shared geometry per detail level, one visible skinned mesh with one material per horse, no additional storage buffers (the ride casts a shadow, the herd does not). Near 51,660 triangles and 247 bones, far 6,920 and 96. Bone matrices occupy 15,808 and 6,144 bytes respectively. Draw count is inferred from construction. No GPU capture.
- Runtime beat advances at 1.14 to 4.74 rad/s, previously 0.44 to 0.92. Full shoulder amplitude rose from 0.46 to 0.77 rad with phase acceleration through the drive. Film phase remains absolute. Open span at the test pose is 6.335 m. Folded flight surfaces reach a minimum |x| of 0.382 m excluding the embedded scapulars.

## Software review

Run `node tools/akbuzat-sheet.mjs` for NOTES-akbuzat.png (2700 × 2400). Rows show gallop, launch, drive and recovery. Columns show side, low rear and front three-quarter with a close portrait at top right. The rasterizer blends skin matrices and uses low directional backlight with a sky fill. It approximates diffuse shading without scene shadows, specular reflections, atmospheric effects or TAA.

1. The continuous skin removed the leg plugs. The throat stepped sharply and the tucked hind leg bulged. Adjusted neck and leg weights.
2. The first ribbons were sparse and the dock looked detached. Buried the tail root, widened the spray and varied lengths.
3. The first layered wing showed projecting scapulars and square vane bases. Lowered and tapered them and reshaped the leading edge.
4. The grey muzzle, dark lids and cooler knees improved contrast. The wing spar still showed through. Moved the covert rows forward and widened their vertical separation.
5. The stronger recovery clipped the sheet. Reframed both stroke extremes. A full-size crop revealed a hard shoulder boundary. Replaced the separate socket with a blended muscle. Moved the folded fan 19 mm outward after the clearance check failed at 0.363 m.
6. Checked the raised tips and shoulder again, then rendered the body without wings for inspection. The resting mane sank into the neck and the belly was still broad. Moved the locks out, tucked the flank further and added tendon and inner-ear detail.
7. Reviewed the final sheet. The high recovery now fits and the shoulder reads more smoothly. Remaining limitations follow.

The folded coverts still form a regular scalloped line and the leading edge is too straight in some views. Scapulars can project as a tuft. The mane can sink into the neck or cross the wing. The tail has a brush-like edge in profile. The nostrils and mouth still look drawn on in close-up. Tucked legs can overlap and the hock silhouettes are angular. Thin vanes have no physical transmission or true backlit glow. LOD still switches abruptly beyond 60 m. Seen in the valley on 28 Dec 2026 at 9, 11, 17.5 and 19.6 h, from 3 to 60 m and on a phone's screen size; the frame cost the same with him and without (13.2 and 13.5 ms, a Mac's noise). Not tried on a real phone.

## Verification and red runs

Both original desktop and phone buffer hashes remain unchanged. The wing and hoof probes now evaluate weighted positions. A full-power sweep at 3.9 rad/s moves a roughly 3 m lever through a fast arc. At 60 Hz the measured peak was 0.23645 m, so the new bound is 0.26 m with about 10% sampling margin. This bounds sampled rig motion, excluding arbitrary cuts. A separate wrap probe compares positions at ±0.00001 rad with a 0.2 mm tolerance.

| New or revised check | Observed failure before restoration or implementation |
| --- | --- |
| Neck and four leg weight pairs | Original rigid geometry failed the shared-barrel assertion |
| Far below 9,000 triangles | 40 mm far grid produced 14,168 triangles |
| Power travel over 0.53 s | Previous stroke covered 1.342 m against a 2.3 m minimum, final 3.375 m |
| Weighted 60 Hz sweep | Old 5 cm cap failed. A temporary 1.35 rad shoulder amplitude also failed the new 26 cm cap at 36.65 cm |
| Phase continuity | A temporary 0.3 rad jump on negative phase failed the wrap assertion |

Final checks passed with npm run typecheck, all 212 Node tests across 51 files (including nine Akbuzat tests), and all seven src/ride/test.ts checks. No browser, downloads, new dependencies or commits.
