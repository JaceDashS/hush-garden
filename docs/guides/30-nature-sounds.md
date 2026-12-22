# Nature Sounds

How the nature recordings get from Freesound to the devices. The source recordings and the built files are not in git: the sources stay in `sound-sources/` on the developer's machine and the built files are handed out by the platform server.

```mermaid
flowchart LR
    FS["Freesound recordings"] --> SRC["sound-sources/<br/>(git-ignored)"]
    SRC --> BUILD["npx tsx scripts/build-sounds.ts"]
    BUILD --> DIST["dist-sounds/<br/>(git-ignored)"]
    DIST --> SERVER["platform server<br/>data/hush-garden-sounds"]
    SERVER --> DEVICE["web Cache API / phone documents<br/>(the patch after entering)"]
```

Key points in text: recordings are chosen and listed in `src/domain/recordings.ts`, kept as files in `sound-sources/`, built into `dist-sounds/` and copied to the platform server, from which every device downloads them once.

## Sources

- `src/domain/recordings.ts` lists each nature source's recordings with title, author, license and Freesound page. The id is the Freesound sound id (`fs-757276`). The platform server keeps the same ids in `services/api/src/services/hushGarden/rules.ts` → `NATURE_RECORDINGS`.
- Each source recording is `sound-sources/<id>.<ext>` (any format ffmpeg reads). The folder is listed in `.gitignore` and must never be committed.
- Recordings must be at least 10 minutes long, except the heartbeat. Only CC0 or CC BY recordings are used; CC BY needs a credit in the app.

## Build

- Needs ffmpeg and ffprobe on `PATH`.
- `npx tsx scripts/build-sounds.ts` builds everything into `dist-sounds/`; `npx tsx scripts/build-sounds.ts fs-757276` rebuilds one recording; `--manifest-only` only rewrites `dist-sounds/manifest.json`.
- A long recording becomes its middle 10 minutes, brought to −20 LUFS with a −2 dBTP ceiling (two-pass loudnorm), encoded as 44.1 kHz stereo MP3 at 128 kbps and cut into 1-minute chunks (`00.<hash>.mp3` … `09.<hash>.mp3`).
- The heartbeat becomes 8 single beats (`beat-0.<hash>.wav` …) cut at their onsets from the middle minute, 0.48 s each with a short fade, so they also fit 120 BPM.
- Every file name carries the first 8 hex digits of the SHA-256 of its content, so a rebuilt file gets a new name. `manifest.json` lists every recording, its files with their sizes, the total size and a version.
- Example: `npx tsx scripts/build-sounds.ts` → 24 recordings × 10 chunks of about 0.96 MB plus 8 beats → `manifest <version> 231.2 MB 25 recordings`.

## Deploy

- Copy the whole of `dist-sounds/` into the platform API's data folder as `data/hush-garden-sounds/` (on the server that is the `production-data` volume mounted at `/app/api/data`). Copy the new files first and `manifest.json` last, so a device never reads a manifest whose files are missing.
- The API serves them at `/hush-garden/sounds/<file>` (`HUSH_GARDEN_SOUNDS_DIR` overrides the folder). Old files may stay; devices remove what the current manifest no longer lists.
- Check: `curl https://api.jace-s.com/hush-garden/sounds/manifest.json` shows the new version.

## Loudness Tuning

Each recording has its own level trim in dB, keyed by its id, in `src/audio/natureGains.ts` (`RECORDING_GAIN_DB`; an id without an entry is 0 dB). The shipped values were tuned by ear with rain as the 0 dB reference. A recording above 0 dB is peak limited to -2 dBFS by the engine and the tuning screen alike (`src/audio/boostLimiter.ts`). Tune it by ear in the development-only screen:

1. In the repository run `npm run tune:sounds`. The first run downloads the built files (about 231 MB) into `dist-sounds/`; it then serves them on `http://localhost:8790` and starts the web app on port 8095 (`WEB_PORT`, `SOUND_PORT` override).
2. Open `http://localhost:8095/?sound-tuning` (or the first screen's "Sound tuning (test)" button).
3. Play, solo or A/B any recordings (also across sources) and drag each one's gain slider. Listen on the kind of device players use.
4. If a boosted recording sounds rough or still too quiet, adjust the two "Boost limiter" sliders: a higher ceiling is louder, a shorter release is louder and rougher. They act only on recordings above 0 dB.
5. The heartbeat also has a "Heartbeat band" card: each of the high-pass (35 Hz shipped, removes sub-bass) and the low-pass (150 Hz shipped, removes the noise above the thump) has an on/off button and a cutoff slider. A higher trim raises what is left of that noise more than the thump.
6. Press "Copy values". Paste the gain table over `RECORDING_GAIN_DB`, the two constants over `BOOST_CEILING_DB` and `BOOST_RELEASE_MS` in `src/audio/boostLimiter.ts`, and the last two tables over `RECORDING_HIGH_PASS_HZ` and `RECORDING_LOW_PASS_HZ` in `src/audio/bandLimit.ts`. Nothing is rebuilt or downloaded again.

A boosted recording's peaks are held on their own, so past some gain it gets denser rather than louder, and close to the speaker the master limiter takes back part of the gain. The heartbeat has almost no energy above 200 Hz (measured about -50 LUFS there, 2026-12-22), so small phone and laptop speakers stay quiet whatever the gain. With the shipped band the recording has next to nothing above 200 Hz; small speakers hear mostly what the master limiter adds when the speaker is close.

- Input: the heartbeat is much quieter than rain.
- Steps: run the screen → A = heartbeat, B = rain → raise the heartbeat gain while switching → copy the values → paste into `natureGains.ts`.
- Result: the game plays the heartbeat as the screen did; loudness grows by less than the dB value once its peaks reach the ceiling.

## Local Development

- Serve `dist-sounds/` with CORS on a local port and start the web app with `EXPO_PUBLIC_HG_SOUNDS_URL` pointing at it, for example `EXPO_PUBLIC_HG_SOUNDS_URL=http://localhost:8790 npx expo start --web`. Without it the app downloads from the platform server.
- A browser keeps the files in the Cache API `hush-garden-sounds`; clear the site data to test a first download again.
