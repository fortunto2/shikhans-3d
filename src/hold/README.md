# Song of the Shihans

This chapter owns its UI, cast and rules. The valley owns the renderer, geography, sky, mount builder and audio. Only hold.html registers window.startChapter before importing the normal main module. The walk never imports the game. Leave the main module lazy in entry.ts so the unsupported-device link works.

For a combined release use Node 24, the normal root dependencies, then run from the engine root:

    npm ci --prefix src/hold --ignore-scripts
    npx tsc --noEmit -p .
    npx vite build
    node src/hold/check-engine.mjs dist

Pass a second directory to the last command to also cap the extra initial walk JS at 2 KiB compared with the same revision before integration. Publish the two entry documents and their assets together. When staging, verify that /next/hold.html still imports the same main bundle as /next/. The text route, trailer and council remain on /hold/. Use a temporary redirect for the exact /hold/ path only, preserving lang. No redirect is needed for local builds.

Walk-only development or recovery without installing Zod:

    npx tsc --noEmit -p src/hold/tsconfig.walk.json
    npx vite build --mode walk --outDir dist-walk

Do not replace a live two-entry release with only part of its assets. Keep the previous chapter available until a pair passes the release check. The game may also be left on its existing standalone Worker until the joint release is reviewed.

Generated bindings come from the quest project. Keep toratau.js, declarations, toratau_bg.wasm and quest.json together. The audio adapter uses the regular Valley engine, with the story at year 250 and separate recorded dialogue.

Keep generated/voices.json and generated/voice/*.mp3 together. The chapter plays the Russian ElevenLabs v4 recordings by role and exact subtitle, loading one clip at a time. The first chapter has 51 clips across seven roles. The source project owns the approved cast and renders. Never add account credentials or presets to this repository. When a clip is missing or playback is refused, the chapter can use an installed device voice for the selected language. Captions also work with sound disabled.

## Preferences and recovery

The valley and the game intentionally share the two volume switches (toratau.sound and toratau.theme). Someone who silences music or all sound should be able to change modes without sound starting again. The game's voice choice is separate. Quality tiers, startup failures and GPU loss counts belong to each entry. The walk also ignores old toratau-4 hold records left by previous builds.

If restoring a camp, free build or story fails, the raw value is copied to the slot with .bak appended before the first replacement. If the browser refuses that backup, writes and deletions for that slot stop for the current visit so the original survives.

The chapter loader registers pastureAt before loading main. Only the game supplies these signed distances. The walk does not import chapter coordinates or build the grazing mask. Keep the mask aligned with the chapter's gate, track, store, summit and herder if the staging changes. Character sizes and ground sampling stay in metres.
