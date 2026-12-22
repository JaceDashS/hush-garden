# Garden Design

- Spec: [Garden](../../specs/app/10-garden.md)
- Architecture: [Overview](../../architecture/10-overview.md)
- All scenarios: [Garden Scenarios](../../testing/test-cases/app/10-garden.md#garden-scenarios)

## Movement

- Input: pressed keys or a joystick offset, and the frame time.
- Output: the next position in tiles, inside the garden.
- Code: `src/domain/world.ts` → `step()`, `keysToInput()`, `joystickToInput()`, `toScreen()`, `toGarden()`; loop in `src/screens/Game.tsx`; joystick in `src/game/Scene.tsx`. See [Keyboard Movement And Focus](#keyboard-movement-and-focus).
- Steps: the input is a screen direction → it is scaled to the same on-screen distance in every direction (`SCREEN_PX_PER_TILE`, about 50.9 px per tile of speed, so walking at 3.2 tiles per second covers about 163 px per second) → `toGarden()` turns that screen distance into garden tiles → the position is clamped 0.35 tiles inside the edge. A tile is half as tall as it is wide, so moving straight up or down crosses twice as many tiles as moving sideways; walking, running and tackling all look equally fast in every direction.
- The joystick has a 15% dead zone (`JOYSTICK_DEAD_ZONE`). Between it and `JOYSTICK_RUN_ZONE` (65% of the 52 px radius) `joystickToInput()` grows the speed with the pull to full walking speed at the ring. `stickStage()` reports "run" at the ring and beyond. `Scene` passes `onInput(input, run)`, and `Game` combines `joystickRun` with Shift and applies the same stamina rules to both.
- Scenario: Up is held at (10, 10) for 0.1 s → the character moves straight up the screen, garden x and y both decrease.

## Parachute Spawn

- Input: the time this player's garden first becomes reachable (`link` turns "online"), and players appearing in `others`.
- Output: a 1.8 second parachute effect per spawning actor; this player cannot move or tackle for the first 1.4 seconds.
- Code: `src/domain/spawn.ts` → `parachuteAt()`, `PARACHUTE_MS`, `PARACHUTE_LAND_MS`, `LATE_JOIN_MS`; `src/screens/Game.tsx` → `spawn()`, `spawns`, `mySpawnAt`, `reachedAt`; `src/game/Scene.tsx` → `ActorView`, `ParachuteArt`, `LandingShadow`.
- `parachuteAt()` returns the height (260 px easing down to 0 over the first 78%), the sway (up to 9 degrees, fading as it lands) and the canopy fold for the last 22%, or null once the effect ends. It depends only on elapsed time.
- `Game` spawns "me" the first time `link` is "online". A player appearing in `others` spawns only when at least `LATE_JOIN_MS` (1.5 s) has passed since the garden last became reachable, so the first snapshot after entering or reconnecting is drawn standing. Each spawn entry is removed after `PARACHUTE_MS`. The movement loop and `startTackle()` treat the time before landing like a stun.
- `ActorView` lifts the character and canopy by the height, swings them around the canopy, hides the name label and stamina bar while falling, and fades the label in as the canopy folds. The landing shadow stays on the ground.
- Scenario: A player enters Test Garden → the character starts 260 px above its spot under the canopy, lands at about 1.4 s, the canopy folds by 1.8 s and the name label appears; arrow keys do nothing until landing.

```mermaid
flowchart LR
    Enter[Garden reachable] --> Fall[Fall under canopy 1.4 s]
    Fall --> Land[Land and move again]
    Land --> Fold[Canopy folds 0.4 s]
    Join[Player appears after 1.5 s] --> Fall
```

## Sprint Tackles

- Input: a sprinting character's movement direction and a fresh Z keypress with Shift held, or a joystick flick that starts at or beyond the player's tackle start distance.
- `trackStick()` records raw offsets over the last `FLICK_MS` (250 ms) and keeps the last offset before the window as a baseline for a held stick. Touch and mouse tracking pass the raw offsets through for both moves and releases. Only the drawn knob is clamped, so a push can start and end beyond the drawn edge.
- `touchend` and `pointerup` record the release coordinates before `flickDirection()` evaluates the gesture. Equal offsets retain their arrival time so a stationary release cannot refresh an expired push. The endpoint must reach 95% of the radius. A qualifying earlier observation must be within 250 ms before arrival and at or beyond the radius multiplied by the start share. `TACKLE_START_DEFAULT` is 1.2, so the default push starts past the drawn edge at 120% of the radius. From that observation, the push must gain at least 20% of the radius at four radii per second or faster. Speed uses the change in distance from the center, so even fast steering at constant pull does not count. Moving more than 8% of the radius inward from any tracked position in the window or its baseline vetoes the flick.
- On a matching flick, `Scene` calls `onFlick(direction)` with the normalized release direction, and `Game` calls `startTackle(direction, true)`. A fast flick can precede the first sprint frame and requires available, unexhausted stamina.
- `Game` passes `Settings.tackleStart` to `Scene` as the `tackleStart` prop. `readyFlick()` reads the current prop from the ref shared by the memoized joystick handlers. It combines `flickDirection()` with the same `Game.canTackle()` guard for both the slide icon and release. The 52 px slide SVG is centered in the base and drawn after the knob. While the knob is in the run zone, the scene also checks each animation frame so the icon clears on expiry or a change in tackle availability without a new pointer event.
- Output: a 280 ms feet-first slide drawn for 700 ms with its dust, and, on contact in a room that allows tackling, a fallen player with a 1.2 second stun.
- Code: `src/screens/Game.tsx` → `startTackle()`, movement loop, `stunPlayer()`; `src/domain/world.ts` → `stickStage()`, `trackStick()`, `flickDirection()`, `FLICK_MS`; `src/game/Scene.tsx` → joystick touch tracking, `onFlick` and `ActorBody`; `src/domain/tackle.ts` → `tackleTarget()`, `slidePose()`, `tackleDust()`; `src/api/meshPeer.ts` → tackle start and hit messages.
- Touch follows the joystick finger by its identifier. A mouse drag is followed with DOM pointer events: `pointerdown` on the garden starts it, `pointermove` and `pointerup` on `window` follow and end it, so a release outside the garden or the page is still a release that can flick; `pointercancel` and window blur end it without a flick. The movement loop uses `step()` to move the runner and checks the segment moved in each frame for the nearest player in front. The first hit stops further hit checks for that slide.
- `startTackle()` calls `spendTackleStamina()` in `src/domain/stamina.ts` once after the input guard passes. Both tackle and sprint use the same drain rules, which clamp stamina at zero, set exhaustion, and restart the recovery delay.
- The slide effect lasts `TACKLE_EFFECT_MS` (700 ms): `slidePose()` leans the body back up to 64 degrees around the feet over the first 18% of the 280 ms slide, shifts it 10 px forward and 6 px down, holds, and stands it up over the last 15%. `tackleDust()` returns dust puffs born at the feet every 40 ms of the slide, drifting behind at about 70% of the on-screen slide speed while swelling and fading over 420 ms, then three puffs in front of the feet when the slide stops. `ActorBody` draws each puff as three merged circles over the body, mirrored for a character facing left. Both functions depend only on the elapsed time, so every screen draws the same dust.
- Room peers render the slide and the knockdown from the mesh messages. The recipient checks the hit position against its own position. The same stun and speaker-drop path serves both a tackle hit and a legacy hammer hit.
- `Game.startTackle()` plays the slide and the hit path plays the impact once on contact. `receiveTackle()` plays the corresponding effect after validating the sender or the hit, using the existing block check. The listener hears their own slide and any hit on them at the center.
- `GardenAudio.playTackle()` in `src/audio/engine.ts` makes a quarter-second slide from cached pink noise through a sweeping band-pass filter and a low, falling triangle tone for impact. It uses the same distance gain and pan functions as speakers with an eight-tile reach. `playEffect()` routes it through the master and limiter and disconnects the temporary nodes when they end.
- Example input — A joystick with a 100 px radius, with the default start distance and the finger held 120 px right of center. Steps — Push right to 140 px in 50 ms and release within 250 ms. Result — `flickDirection()` returns `{ x: 1, y: 0 }` and the player slides right. [Sprint Tackles Spec](../../specs/app/10-garden.md#sprint-tackles) · [Joystick Flick Tackle cases](../../testing/test-cases/app/10-garden.md#joystick-flick-tackle)

```mermaid
flowchart LR
    Release[Current joystick position] --> Flick{Fast outward push from the configured distance or beyond and tackle allowed}
    Flick -- Ready while held --> Icon[Show slide icon in the base]
    Flick -- Released and ready --> Dive
    Flick -- Released and unavailable --> Stop[Stop moving]
    Input[Z with Shift] --> Sprint{Sprinting with direction}
    Sprint -- Yes --> Dive[Feet first slide with dust]
    Dive --> Contact{First contact in a room with tackles enabled}
    Contact -- Yes --> Stun[Fall and stun for 1.2 seconds]
    Stun --> Recover[Movement resumes]
```

## Distance Mixing

- Input: listener position and the speaker list.
- Output: a gain and a left/right balance per speaker.
- Code: `src/domain/sound.ts` → `loudnessOf()`, `baseLevel()`, `reachOf()`, `gainAt()`, `loudnessAt()`, `panFor()`, `mixFor()`, `audibleCount()`, `isMono()`, `withMono()`, `REACH`.
- Steps: the loudness of a speaker is the volume of its loudest part (`loudnessOf()`: the noise or recording, or an oscillator) → the reach is `2 + 9 × loudness` tiles → the distance gain is `(1 - d / reach)²`, zero at or beyond the reach → balance follows the on-screen x difference, limited to ±`MAX_PAN` 0.5 (or 0 when `mono` is true); with equal-power panning the far ear is then at most about 8 dB down, where ±0.8 left it 16 dB down and a speaker a few tiles to the side sounded as if it played in one ear → when the root of the summed squared `distance gain × loudness` exceeds 1, all distance gains are divided by it. The returned gain is the distance gain only; the engine applies each part's own volume on top.
- Scenario: Three speakers with noise at full volume on the same tile as the listener → each gain becomes about 0.58, so the total power equals one speaker.

## Sound Model

- Input: any stored or received value.
- Output: a valid `SpeakerSound`, one of two shapes: a synthesiser sound `{source: "synth", noise: {color, level}, oscillators: [{wave, frequency, level}], eq, mono?}` or a nature sound `{source, recording, tempo?, level, oscillators, eq, mono?}`. Every `level` is that part's own volume; there is no overall volume with `source` one of `NATURE_SOURCES`. `mono: true` is kept only when mono is chosen and omitted when stereo.
- Code: `src/domain/sound.ts` → `normalizeSound()`, `defaultSound()`, `defaultOscillator()`, `withSource()`, `isSynth()`, `isNatureSource()`, `lookOf()`, `LIMITS`, `MAX_OSCILLATORS`, `WAVES`, `NOISE_COLORS`, `NATURE_SOURCES`; types `SynthSound`, `NatureSound`, `SoundSource`, `SourceLook`.
- A nature sound's `recording` is one of `RECORDINGS[source]` (`src/domain/recordings.ts`, ids are Freesound sound ids); an unknown or another source's recording becomes the source's first (`recordingOf()`). Only the heartbeat (`hasTempo()`) has `tempo`, a whole number within `TEMPO` (40 to 120, default `DEFAULT_TEMPO` 60). A stored `thunder` becomes rain with the thunder recording `fs-737691`; a stored `windchime` is an unknown source and becomes a synthesiser sound.
- A value whose `source` is a nature source keeps its recording volume (`level`), oscillators (at most two, no default) and equalizer; noise and a bass drone are dropped.
- A value with an overall `volume` (every sound saved before part volumes) has it folded into the parts: each part volume is the stored level times `volume`, so it sounds the same; an old nature source with only `volume` gets it as its recording volume, and a very old value without noise or oscillators gets the former defaults (noise 0.8, hum 0.55) scaled by it. New sounds have no `volume`, so normalising twice changes nothing. The new default is noise 0.7 and OSC A 0.5, so a new speaker still reaches 8.3 tiles. Any other value, including every sound saved before nature sources existed (no `source`) and an unknown source, is a synthesiser sound with `source: "synth"`.
- `withSource()` applies a choice in the editor: the Sound tab volume (`baseLevel()`, noise or recording) and the equalizer always stay; synthesiser to nature empties the oscillators; nature to nature keeps them; nature to synthesiser keeps them and takes the default noise colour.
- `lookOf()` names how a speaker is drawn: its noise colour for the synthesiser, its source otherwise. The scene, carrying, the speaker actions and the wave colour all take this one value.
- Missing fields get defaults; numbers are clamped; at most two oscillators. The equalizer part is described in [Equalizer](#equalizer). The server enforces the same limits.
- The default sound is brown noise with oscillator A as a 55 Hz sine at level 0.55. A value that says nothing about oscillators gets that oscillator; an explicit empty list stays empty.
- Sounds stored before the bass drone was removed carry `bass: {frequency, level}`. It is read as a sine oscillator at `level × 0.5 / 0.3` (the drone played at half its level, an oscillator plays at 0.3 of its level), placed before the stored oscillators, and the list is cut to two. A stored `radius` is ignored.
- Scenario: `{volume: 0.5, noise: {color: "pink", level: 0.8}, oscillators: [sine 55 Hz at 0.6]}` (saved before part volumes) → noise volume 0.4 and OSC A volume 0.3, the same sound. `{source: "waterfall", level: 0.4, noise: {...}}` → `{source: "waterfall", level: 0.4, oscillators: [], eq}`. `{noise: {color: "purple", level: 2}}` → brown noise at volume 1. `{bass: {frequency: 60, level: 0.3}, oscillators: [square 300 Hz]}` → oscillators sine 60 Hz at level 0.5, then the square.

## Audio Engine

- Input: speakers, listener position, master volume, chat cues.
- Output: sound through Web Audio in the browser and react-native-audio-api in the apps, with the same code.
- Code: `src/audio/engine.ts` → `GardenAudio` (`start()`, `pause()`, `setSpeakers()`, `setListener()`, `setVolume()`, `cue()`), `MASTER_MAKEUP`; `src/audio/noise.ts` → `fillNoise()`, `loopOffset()`; `src/audio/limiter.ts` → `softClip()`, `limiterCurve()`, `outputClampCurve()`, `LIMIT_KNEE`, `LIMIT_CEILING`, `LIMIT_RANGE`, `OUTPUT_PEAK`.

```mermaid
flowchart LR
    N["Noise loop"] --> S["Sum"]
    O["Oscillators 0..2"] --> S
    S --> HP["Low cut"] --> LS["Low shelf"] --> MID["Bell"] --> HS["High shelf"] --> LP["High cut"]
    LP --> G["Distance gain"] --> P["Pan"] --> BUS["Bus"]
    LP -.-> AN["Analyser of this speaker"]
    BUS -.-> MA["Analyser of the mix"]
    BUS --> DRY["Dry gain"] --> M["Master"]
    BUS --> DARK["Low-pass 420 Hz"] --> WET["Wet gain"] --> WP["Cue pan"] --> M
    M --> MK["Makeup x4"] --> LIM["Limiter"] --> CL["Clamp -1 dBFS"] --> OUT["Output"]
```

- Every voice has a base gain, the Sound tab volume: the synthesiser's noise loop or a nature source's recording feeds it, the oscillators feed the sum beside it. A nature voice's recording is played by a `NaturePlayer` ([Nature Recording Playback](#nature-recording-playback)).
- Only speakers that make sound now take part (`playable()`): every synthesiser, and a nature source whose recording is on the device (`setSoundFiles()` gave the files and the manifest lists the recording). Before that a nature source gets no voice, oscillators included, and is not part of the mix normalisation. Whether the recording is there is part of the voice's shape, so the voice is rebuilt when the files arrive.
- Each speaker in range is a voice: sources into a filter chain, then distance gain and pan, into a shared bus.
- A voice exists only while the listener is within the speaker reach plus 1.5 tiles. It starts silent and glides in.
- A synthesiser voice reaches its panner as exactly one channel (`level` with `channelCount = 1`, `"explicit"`), so the browser and react-native-audio-api both take the equal-power mono panning path and the noise and the oscillators are heard in both ears. Stereo nature voices keep two channels.
- Loudness: every part is kept well below full scale so that several speakers, equalizer boosts and oscillators can add up, which left the default speaker two tiles away at about -24 LUFS (BS.1770, ungated) at the default master 0.8, and phone browsers follow the media volume and sound quieter still. A fixed `MASTER_MAKEUP` gain of 4 (+12 dB) after the master volume raises everything evenly, and the default master volume is 1 for new installs; distance fading and the mix normalisation are unchanged. Close speakers are now rounded off by the limiter, so loudness grows less than the gain there.
- Changing a value retunes the existing nodes with a short glide, so dragging a slider does not click. Nodes are rebuilt only when the noise colour or the oscillator waves change. When `mono` is true, `sum` forces `channelCount = 1` with `channelCountMode = "explicit"` and `"speakers"` interpretation so stereo nature recordings downmix to mono before the equalizer, and `mixFor()` pins `pan` to `0` (for mono nature voices `level` upmixes the mono bus back to two identical channels before `StereoPannerNode` so centered levels do not drop by 3 dB).
- Noise is a 6 second mono loop per colour, generated once. Pink uses Paul Kellet's filter. Brown is an integrator with its drift removed so the loop point matches.
- Voices of one colour share that loop, so each voice starts it at a random point (`loopOffset()`). Without this, two voices built in the same moment play the same samples: they add up in amplitude rather than in power, so the mix normalisation no longer holds and the output clips; voices built a few milliseconds apart sound metallic (comb filtering). Oscillators still start at their phase zero.
- Equalizer boosts are not compensated: a boosted band makes the speaker louder there and leaves the rest of the curve where it is. Peaks past full scale are left to the limiter.
- The limiter after the master is the safety net for peaks the rest cannot prevent: equalizer boosts, oscillators of equal frequency in phase, chat cue overlap, two noise voices that happened to start close together. react-native-audio-api has no compressor, so it is a wave shaper with 4x oversampling: the output equals the input up to `LIMIT_KNEE` 0.6 (-4.4 dBFS) and is bent smoothly toward `LIMIT_CEILING` 0.85 (-1.4 dBFS) above it (`softClip()`). The shaper only takes -1 to 1, so a gain of 1/8 (`LIMIT_RANGE`) feeds it and the curve covers inputs up to 8. Its oversampling filter can ring past the ceiling on extreme sound (full white noise with a full square wave reached 1.02), so a second shaper without oversampling clamps every sample at `OUTPUT_PEAK` 0.891 (-1 dBFS, `outputClampCurve()`); ordinary sound never reaches it.
- The chat cue in tone mode fades the dry gain down by the cue depth and the dark copy up, panned toward the talker; in dip mode it lowers the master gain. Both use 0.05 s fades and a 0.22 s hold.
- Scenario: The listener walks from 10 to 7 tiles from a new speaker (loudest part the noise at 0.7, reach 8.3) → the voice is built at 9.8 tiles, silent until 8.3, then glides up.

## Chat Cue

- Input: listener and talker positions.
- Output: `{depth, pan}` or null beyond 10 tiles.
- Code: `src/domain/chat.ts` → `cueFor()`, `cleanMessage()`, `CUE_TIMING`.
- Depth is 0.25 at the edge of the range up to 0.85 next to the talker.
- Scenario: A talker 1 tile to the right → depth about 0.79, positive pan.

## Scene

- Input: player position, other characters, speakers, the held speaker, markers.
- Output: the drawn garden and the joystick callback.
- Code: `src/game/Scene.tsx` → `Scene`, `Actor`, `Marker`; `src/game/sprites.tsx` → `Ground`, `SpeakerArt`, `SoundShadow`, `Tree`; `src/game/ripple.ts` → `startRipples()`, `nextRippleInterval()`, `firstRippleDelay()`, `RIPPLE_SECONDS`, `RIPPLE_INTERVAL`, `RIPPLE_POOL`; characters in [Characters](#characters).
- The ground is one SVG drawn once. Sprites are positioned views sorted by `x + y`. The camera moves one container.
- Markers are pressable things placed at a garden position with a screen offset: the lift button beside a speaker and the put down and edit buttons beside the character. They sit above everything and take the press before the joystick does.
- All art is drawn in code with react-native-svg; `scripts/make-icon.mjs` draws the app icon.

## Nature Sources

- Input: a nature source and whether it moves (`still` for the picker) and has a ground shadow (none while held).
- Output: the object in the speaker's 60 × 76 box, standing on the same point, so `Scene`, carrying (`PropView`) and the make and discard animations draw it in place of the cabinet.
- Code: `src/game/nature.tsx` → `NatureArt`, `NATURE_TINT`; `src/domain/recordings.ts` → `RECORDINGS`, `TEMPO`, `DEFAULT_TEMPO`, `hasTempo()`, `defaultRecording()`, `recordingOf()`; `src/domain/sound.ts` → `natureSound()`; `src/game/sprites.tsx` → `SourceArt`; `src/game/props.tsx` → `PropView` (`look`); `src/game/Scene.tsx` (`carrying` and `action.look` are a `SourceLook`).
- `SourceArt` draws the cabinet for a noise colour and `NatureArt` for a nature source.
- Each object is a still SVG with its moving parts laid over it as `Animated` views (native driver in the apps). `useLoop()` runs a value from 0 to 1 repeatedly and `useSwing()` swings it smoothly around a rest pose; both start after a random part of their period, so equal objects never move together. With `still` no loop starts and every part shows its rest pose.
- Movements: rain drops fall and fade; ripples slide across the stream (clipped to the water); white streaks fall down the waterfall and its foam swells; five reeds sway around their base at different periods; the airplane bobs and tilts while its propeller flickers; the campfire's outer and inner flames stretch at different speeds while two sparks rise; the sea wave rolls in and breaks on the shore; two steam wisps rise from the cup; the train rocks in a short double beat, its wheels turn and two smoke puffs rise; the heart beats twice per second (lub-dub).
- Volume-driven motion is synchronous with the volume: every `useLoop()` and `useSwing()` in `src/game/nature.tsx` registers a driver on one shared `requestAnimationFrame` clock. Each frame advances the driver's phase by the elapsed time over its current period (read from a ref updated on every render) and sets the value (`phase` for a loop, `0.5 + 0.5·sin 2π·phase` for a swing). Ranges, counts and sizes come from the current `intensity` in each render. A volume change thus alters speed and range on the next frame while the phase continues: nothing restarts or pauses. Only the starting phase is random, so equal objects do not move in step; `still` holds the phase. `natureIntensity()` in `src/domain/sound.ts` clamps a volume to 0–1 and rounds it to tenths (fewer animation restarts while a slider is dragged). `Scene` passes `baseLevel(speaker.sound)` to `SourceArt` → `NatureArt` as `intensity`, and a carried object gets `Actor.carryingLevel` through `PropView` (see [Handling Speakers](#handling-speakers) for how actions keep it). In `src/game/nature.tsx`: Every object takes `intensity`: `Rain` shows `round(6 × intensity)` of six drop slots and falls in 1500 → 850 ms; `Waterfall` scales the water column, streak window and foam width by the intensity and hides them at 0; `Reeds` swing up to `(7 + i)° × (0.15 … 1.4)` with periods 1.4× → 0.8× and stand still at 0; `Train` rocks in 1000 → 420 ms, turns its wheels in 1500 → 600 ms and shows up to three puffs (`round(3 × intensity)`), all stopped at 0; `Heartbeat` beats to 1 + 0.2·i and 1 + 0.12·i and rests at 0, with one lub-dub per `beatPeriodMs(tempo)` (60000 / BPM, clamped to `TEMPO`); `Scene` passes `soundTempo(speaker.sound)` and a carried heart gets `Actor.carryingTempo`. `Stream` flows in 2600 → 700 ms with ripple opacity 0.35 → 1 and a second ripple row from 0.5, and shows no ripples at 0; `Airplane` spins its propeller in 420 → 110 ms and bobs ±1 → ±5 px (and degrees) in 3200 → 1800 ms, parked at 0; `Campfire` scales its flames by 0.45 → 1.15 around their base (a plain `Animated.View`, since `Part` wraps its children in an SVG and cannot be nested) and shows `round(4 × intensity)` sparks, and at 0 shows only the logs and one rising smoke line; `Waves` is a sea by a small sand shore: `seaWave()` (`src/domain/sound.ts`) gives the loop time (3600 → 1600 ms from volume 0.1 to 1), the wave height (0.37 → 1) and how hard it breaks (from volume 0.3 up to 1). One `useLoop()` drives two views: the curling wave swells behind the still front water, rolls toward the shore and tips over, and a foam splash opens where it lands (drops fly from breaking 0.5, volume 0.6); at 0 only the flat water and sand are drawn and the loop holds; `Cafe` shows `round(3 × intensity)` steam wisps rising in 3400 → 1500 ms, none at 0. `still` (the sound picker) keeps the resting picture.
- Scenario: The player holds a new speaker, opens edit and taps the waterfall picture → the speaker in the hands becomes the waterfall with falling streaks, the stored sound is `{source: "waterfall", level: 0.7, oscillators: [], eq}` with the noise volume and equalizer it had, the noise controls disappear while the Oscillators and Equalizer tabs stay, and its waves turn blue (`#3a86cf`).
- Spec: [Nature Sources](../../specs/app/10-garden.md#nature-sources). All scenarios: [Nature Source Scenarios](../../testing/test-cases/app/10-garden.md#nature-sources-have-oscillators-and-equalizer).

## Nature Recording Playback

- Input: a recording id, its decoded chunks or beats from the `SoundLibrary`, and for the heartbeat its tempo.
- Output: the recording, without audible repetition, into the voice's base gain.
- Code: `src/audio/bed.ts` → `nextLayers()`, `layerGain()`, `fadeCurve()`, `nextBeat()`, `CHUNK_SECONDS`, `LAYER_SECONDS`, `FADE_SECONDS`, `EXTRA_CHANCE`; `src/audio/naturePlayer.ts` → `NaturePlayer`; `src/audio/library.ts` → `SoundLibrary`, `SoundFiles`, `SoundManifest`, `MAX_DECODED_CHUNKS`.
- A long recording is a chain of layers. Each layer is a random section of a random chunk: 20 to 45 s long, starting anywhere it still fits in its 60 s chunk. The next layer starts when the previous one begins to fade out and fades in over the same 3 to 9 s with quarter-sine curves, so the summed power stays exactly 1. With a 30 % chance a quiet extra layer (10 to 25 s, at half gain) lies on top of a chained layer, so the number of overlapping sections varies too.
- The player plans 15 s ahead on the audio clock (checked every second) and decodes chunks on demand. Decoded chunks are about 21 MB each, so the library keeps only the 4 most recently used. A chunk that arrives late starts late at the right place in its section rather than out of time; one that fails leaves a quieter moment and the chain goes on.
- The heartbeat plays one of its 8 beats, chosen at random, at every beat: the spacing is 60 / tempo seconds, each beat moved by up to ±3 % so it does not sound mechanical; it is scheduled 1.5 s ahead and follows a tempo change from the next beat.
- On the phone the files are decoded straight from their path; on the web from the bytes in the Cache API.
- Scenario: A stream with recording 2 → layer 1 plays chunk 6 from 12.4 s for 31 s, fading in over 5 s; 26 s later layer 2 (chunk 2, 38 s) fades in over the 5 s in which layer 1 fades out; sometimes a quiet 15 s extra layer from chunk 9 joins in between.
- All scenarios: [Nature Recording Playback Scenarios](../../testing/test-cases/app/10-garden.md#nature-recording-chain).

## Sound Level Tuning

- Spec: none; this is a developer tool and players never see it.
- Input: the recording gains in dB, speaker volume, distance and the player's master volume and mono setting.
- Output: the recordings as the game plays them, and a gain table to paste into the code.
- Code: `src/audio/natureGains.ts` → `RECORDING_GAIN_DB`, `dbToGain()`, `gainDbOf()`, `normalizeGains()`, `editsOf()`, `migrateFullTable()`, `migrateSourceGains()`, `formatGainTable()`; `src/audio/boostLimiter.ts` → `limitBoost()`, `BOOST_CEILING_DB`, `BOOST_RELEASE_MS`, `normalizeBoostLimit()`, `formatBoostLimit()`; `src/audio/bandLimit.ts` → `highPass()`, `lowPass()`, `RECORDING_HIGH_PASS_HZ`, `RECORDING_LOW_PASS_HZ`, `formatCutoffs()`; `src/audio/library.ts` → `SoundLibrary`; `src/audio/engine.ts` → `GardenAudio.setRecordingGains()`, `GardenAudio.setBoostLimit()`, `GardenAudio.setRecordingBand()`; `src/screens/SoundTuning.tsx`; `src/App.tsx` (mode `tuning`); `scripts/sound-tuning.mjs`.
- The engine multiplies a nature voice's base gain (the Sound tab volume) by `dbToGain()` of the recording it plays (an id without an entry is 0 dB). Oscillators, the synthesiser, the reach and the mix normalisation are unchanged, so with every gain at 0 dB the sound is as before.
- The shipped table was tuned by the owner by ear with rain as the 0 dB reference (2026-12-22); the heartbeat is +30 dB, the top of the tuning slider. At that trim the boost limiter turns a thump down by up to 26 dB and gives the full gain back between beats, so the quiet parts of a beat rise much more than the thump.
- The heartbeat is band limited to 35 to 150 Hz before anything else, so that only the thump remains. Below 35 Hz lies about half of a beat's energy, barely heard but taking up headroom the limiter needs; above 150 Hz rides a flowing noise that the trim and the limiter would lift with the beat. `SoundLibrary` runs `highPass()` and then `lowPass()` once on each decoded beat: 4th order Butterworth filters (24 dB per octave), forwards only, so nothing rings before the thump; the low-pass delays the onset by about 3 ms. `RECORDING_HIGH_PASS_HZ` and `RECORDING_LOW_PASS_HZ` are keyed by recording id and a recording that is not listed is not filtered. The samples are filtered rather than the voice because a `BiquadFilterNode` sits after them, behind the limiter; sample processing also behaves alike on web and native. The tuning screen has an on/off button and a cutoff slider for each (20 to 60 Hz and 80 to 400 Hz), applied with `setRecordingBand()`.
- The low-pass acts on the recording only. Near a loud speaker the master limiter rounds the boosted thump and its harmonics reach above 150 Hz again.
- A recording with a trim above 0 dB is peak limited on its own, so that it gets louder while its peaks stay where an unboosted long recording already has them. `SoundLibrary` runs `limitBoost()` on each freshly decoded chunk or beat: where `sample × trim` would pass the ceiling (`BOOST_CEILING_DB`, -2 dBFS, the true-peak ceiling the long recordings are built with and above the heartbeat's own -3 dBFS) a gain envelope turns the samples down, with 5 ms look-ahead, 12 ms hold and 30 ms release (`BOOST_RELEASE_MS`). Look-ahead plus hold cover half a 30 Hz cycle, so the gain does not move within the waveform of a low tone. The trim stays on the gain node, before the speaker's level and pan, and the voice is rebuilt when a trim above 0 dB changes. Recordings at or below 0 dB are not touched.
- A look-ahead envelope was chosen because react-native-audio-api has no compressor and a wave shaper driven tens of dB over its threshold distorts; an envelope keeps the wave shape and behaves the same in the browser and the apps. The cost is that a recording with tall short peaks gains less loudness than its trim: the heartbeat at +30 dB is about 10.5 LU louder, not 30, and the envelope adds hardly any harmonics for small speakers.
- The ceiling holds for the samples of one voice at full speaker level before the master chain; peaks between samples can pass it (the campfire at +3.5 dB measured +0.6 dBTP). The master's +12 dB makeup still brings loud speakers, boosted or not, into the master limiter, and a boosted recording stays above its knee for longer than an unboosted one, so close to such a speaker the master rounds off part of what the boost added. Crossfaded sections of one long recording are limited separately, so coinciding peaks can add up past the ceiling.
- The development tuning screen has a slider for the ceiling and one for the release. `GardenAudio.setBoostLimit()` applies them: decoded audio is dropped and boosted voices are rebuilt. "Copy values" includes both, and leaving the screen restores the shipped values.

```mermaid
flowchart LR
    D["Decode chunk or beat"] --> B{"Trim above 0 dB"}
    B -- Yes --> L["limitBoost on the (filtered) samples"] --> G["Base gain: volume x trim"]
    B -- No --> G
    G --> S["EQ, distance, pan, bus, master limiter"]
```

- The screen places one test speaker per playing recording straight in front of the listener (no pan) and drives the app's own `GardenAudio`. Its live gains are kept in `localStorage` (`hush-garden.sound-tuning.edits`; only values that differ from the shipped table are stored, after a 300 ms pause before the engine takes a new value; tables stored by earlier versions are converted once, where their 0 means the shipped value); leaving the screen restores the code table. Its text is English only.
- It exists only when `__DEV__` is true: `App.tsx` requires the module behind that literal, so production bundles do not contain it. It opens from the first screen or with `?sound-tuning`.
- The screen lists every recording grouped by source with its shortened title and id; any two recordings can be compared.
- Scenario: rain `fs-369547` is set to +6 dB and A/B switched with rain `fs-757276` → only `fs-369547` plays 6 dB stronger.
- How to run: [Nature Sounds](../../guides/30-nature-sounds.md#loudness-tuning). All scenarios: [Sound Level Tuning Scenarios](../../testing/test-cases/app/10-garden.md#sound-level-tuning-scenarios).

## Nature Sound Patch

- Input: the platform server's `manifest.json` and files at `SOUNDS_URL` (`EXPO_PUBLIC_HG_SOUNDS_URL`, default `<API_ORIGIN>/hush-garden/sounds`); what is already on the device.
- Output: progress for the screen, then the files for the engine (`GardenAudio.setSoundFiles()`), or nothing when they cannot all be there.
- Code: `src/audio/patch.ts` → `runPatch()`, `PatchState`, `SoundStore`, `PATCH_PARALLEL`; `src/audio/soundStore.ts` (phone, `expo-file-system`) and `src/audio/soundStore.web.ts` (web, Cache API `hush-garden-sounds`) → `createSoundStore()`; `src/audio/patchSession.ts` → `startPatch()`, `clearPatch()`, `usePatchState()`; `src/screens/Game.tsx` (start, question, lock); `src/components/GardenStatus.tsx` → `GardenStatus`; `src/components/Panels.tsx` → `NatureDownloadCard`, `MenuCard` (`nature`, `onDownloadNature`); `src/ui.tsx` → `Check`; `src/settings.ts` → `Settings.natureSounds`; `src/components/SpeakerEditor.tsx` → `SourcePicker` (`locked`), `natureLock`.
- Entering a garden calls `startPatch()`; it runs once per app run and again only after a failure (or when forced by the settings button or a developer option). It reads the manifest (falling back to the stored one when offline) and counts the files already stored with the right size. When files are missing it asks (`phase: "asking"`) through the `ask` callback with their size: `Settings.natureSounds` "yes" answers yes, "no" answers no, "ask" shows `NatureDownloadCard` (after the public garden's consent card). Download sets "yes"; later with "don't ask again" ticked sets "no"; later alone keeps "ask". A no ends in `phase: "declined"`. Otherwise it downloads the missing ones three at a time, then saves the manifest and removes files the manifest no longer lists. File names carry a content hash, so a changed file is a new file.
- While it downloads, `GardenStatus` crossfades its text out (with a slight shrink) and a full-width gauge in over 320 ms; the fill follows the downloaded bytes and the gauge crossfades back when done. Before or after, a failure shows as the pill's second line. Until it is ready the editor's nature pictures are disabled with a note (downloading, declined: "download in the settings", failed), the settings show a download button, and the engine plays no nature source.
- Scenario: First visit on the web → "Download the nature sounds (231 MB)?" → Download → the status pill becomes a filling gauge → the files are in the Cache API → the pill shows the speakers heard again and nature sources can be chosen and are heard. A later visit only reads the manifest and asks nothing.
- Guide: [Nature Sounds](../../guides/30-nature-sounds.md). All scenarios: [Nature Sound Patch Scenarios](../../testing/test-cases/app/10-garden.md#nature-sound-patch).

## Sound Shadows

- Input: a speaker's sound.
- Output: concentric sound waves on the ground under the trees, speakers and characters.
- Code: `src/game/sprites.tsx` → `SoundShadow`, `shadowSize()`, `shadowStrength()`, `SHADOW_TINT`; `src/game/nature.tsx` → `NATURE_TINT`; placed in `src/game/Scene.tsx`.
- Rings in the colour of `lookOf()` (noise colours brown `#8a5326`, pink `#ff4f98`, white `#ffffff`; each nature source its own, from `NATURE_TINT`) grow from the speaker to the reach seen in quarter view (`reach × 72 × √2` wide and half that high) in 2.7 s each and fade out as they grow. Each speaker sends a ring after a random wait of 0.6 to 1.4 s (`nextRippleInterval()`), the first one after 0 to 1.4 s (`firstRippleDelay()`), so speakers placed at the same time do not pulse together. The rings are a set of five animated values used in turn; five times the shortest wait is longer than one ring's travel, so a ring has always finished before it is sent again. A ring at rest is invisible. A faint ellipse fills the reach. `shadowStrength()` sets the ring brightness from the volume. The rings are `Animated` views, so they run on the native driver in the apps.
- The strength follows the loudest part (`shadowStrength()`: `0.45 + 0.55 × loudness`) and the fill is `0.07 + 0.08 × loudness`; the centre opacity is `0.14 + 0.5 × loudness`, and zero for a silent speaker. Outward the opacity falls to 62%, 32%, 10% and 0% of the centre at each quarter of the reach.
- The ring views stay mounted while the speaker is silent (the shadow is only made fully transparent). `startRipples()` sends rings only while the strength is above 0, and stopping it rests every ring at the speaker, so they restart cleanly. Removing the views instead would detach the animated values, and an `Animated.Value` with no view left stops its animation where it is (native driver too); the rings then came back frozen after a volume flipped between 0 and full.
- Shadows are drawn with ordinary transparency, so overlapping shadows blend their colours.
- `Scene` renders the cabinet through `SourceArt` and `SpeakerArt` using its noise colour. The cabinet artwork is independent of the listener position, and `SoundShadow` draws the ground rings separately.
- The scene draws the shadow from the same list the audio engine gets, in which a held speaker sits at the character's position. When another player puts a speaker down, `release` carries the spot and `Game` moves the speaker there in its own list at once, so the waves (and the sound) are at the spot while the put-down plays, instead of at the old stored position until the putter's save arrives. There is one entry per speaker, so there is never a second set of waves.
- Scenario: A pink speaker whose loudest part is at volume 1 next to a brown one whose loudest part is at 0.4 → a wide, strong pink shadow of 11 tiles and a small faint brown one of 5.6 tiles; where they overlap the ground looks brownish pink.

## Test Garden And Developer Options

- Input: development builds only.
- Output: a third garden on the first screen and developer options in its settings.
- Code: `src/config.ts` → `TEST_GARDEN` (`__DEV__`); `src/App.tsx` (mode `test`, its own garden state); `src/storage.ts` → `loadTestGarden()`, `saveTestGarden()` (key `hush-garden.test-garden.v1`); `src/screens/Game.tsx` → `developer`; `src/components/Panels.tsx` → `MenuCard` (`developer`, shown under About); `src/ui.tsx` → `TEST_ONLY_MARK` (" (test)", appended untranslated to the Developer options title, the Time slider label and `settings.browserNotifyTestHelp`).
- `__DEV__` is true only when Metro serves a development bundle (`npm run web`, `npx expo start`); `npm run export:web` and release builds set it false, so the button and the options are not rendered there.
- In mode `test`, `Game` passes `natureLock={null}` and `natureSilent` to `SpeakerEditor` while the nature patch is not ready, so `SourcePicker` is unlocked and the `patch.silentInTest` note replaces the lock message. `GardenAudio` already leaves a nature source without its recording out of the mix, so it stays silent.
- In mode `test`, `Game` waits for the audio to start (`audio.subscribe`) and then calls `togglePlay()` once, the same path as the M key (`SOUND_KEY_CODE`), so the garden opens muted. Pressing M or the sound button later is not undone.
- Test Garden keeps its own stored speakers and developer settings. The developer group offers download again, temporary notice, fetch notices again, and short message. The time of day is the bottom Time slider (`testMinutes` in `Game`, see [Time Of Day](#time-of-day)).
- In a web development build, `src/api/testGarden.ts` opens a same-origin `BroadcastChannel`. A tab announces its position and character on entry, receives the other tabs' snapshots, and exchanges movement, chat and tackle events while inside the garden. Departing tabs send a leave message, and a heartbeat expires peers that disappear without one.
- `Game` forwards tab movement to the existing remote movement interpolation and reuses `receiveTackle()` and `stunPlayer()` for both room and test peers. Speaker editing uses each tab's existing garden state and storage.
- `Game.sendChat()` shares cleaning and cooldown rules for room and test peers. Test peers use the local channel and skip the account check. `receivePeerChat()` checks range from the sender's latest reported position before appending to the chat log.
- Scenario: In the dev server choose the test garden → settings → "Show a temporary notice" → a toast slides down from the top; the private garden's settings show no developer options. Checked in Chrome 2026-11-14, and the exported web build shows no test garden.

## Toasts And Platform Notices

- Input: `GET <API_ORIGIN>/notices?app=<APP_ID>` (`EXPO_PUBLIC_HG_APP_ID`, default 12, Hush Garden's id in the platform catalog), credentials omitted, 10 s timeout.
- Output: toasts, the one way the app tells the player something.
- Code: `src/toasts.ts` → `showToast()`, `showMessage()`, `dismissToast()`, `currentToast()`, `toastQueue()`, `useCurrentToast()`, `NOTICE_SECONDS`, `MESSAGE_SECONDS`; `src/components/Toast.tsx` → `Toast`, mounted once in `src/App.tsx`; `src/api/notices.ts` → `fetchNotices()`, `parseNotices()`, `showNotices()`, `loadNotices()`, loaded in `src/screens/Game.tsx` on entering; `Game`'s `flash()` (short messages) and its lasting `connection` toast.
- Only schema version 1 with `{id, title}` entries is read; anything else, a non-200 answer or a network error is "no notices".
- One queue holds every toast `{id, text, kind, seconds}`. A notice (`kind: "notice"`, labelled, 7 s) is queued once per app run by its id; a short message (`kind: "message"`, no label, 3.5 s) gets a fresh id each time; the connection toast has `seconds: null` and stays until `dismissToast("connection")` when the link is back. The screen shows the first toast with a time, else the first lasting one, so messages and notices pass in front of the lasting one. Showing an existing id replaces its text.
- The toast slides in over 280 ms from above (native driver), closes after its time or on a tap (a lasting one ignores taps), and the next follows.
- Scenario: A notice "Maintenance tonight" is published for Hush Garden → the player enters a garden → the toast "Notice | Maintenance tonight" slides down and goes away after 7 s; entering again in the same run shows nothing.
- Platform contract: the platform's `docs/api/20-application-apis.md` (Public Health and notices).

## Private Garden And Presets

- Input: edit actions.
- Output: the new garden, saved on the device.
- Speakers change through [Handling Speakers](#handling-speakers).
- Code: `src/domain/garden.ts` → `addSpeaker()`, `moveSpeaker()`, `updateSpeaker()`, `removeSpeaker()`, `savePreset()`, `applyPreset()`, `deletePreset()`, `resetGarden()`, `normalizeMyGarden()`, `BUILT_IN_PRESETS`; `src/storage.ts`; `src/settings.ts`.
- AsyncStorage keys `hush-garden.my-garden.v1` and `hush-garden.settings.v1`. Broken stored data falls back to the initial garden or default settings.
- Scenario: Save "Night", apply "White Rain", apply "Night" → the saved layout returns.

## Public Garden Connection

- Input: consent, optional coordinates, the account session.
- Output: a live connection with other players, speakers and chat.
- Code: `src/api/client.ts` → `HushClient.enter()`, `saveSpeaker()`, `deleteSpeaker()`; `src/api/socket.ts` → `GardenSocket`, `parseServerMessage()`, `socketUrl()`; `src/location.ts` → `requestCoordinates()`; `src/coordinates.ts` → `freshCoordinates()`, `roundCoordinate()`; flow in `src/screens/Game.tsx`.
- Steps: consent card → device location with an 8 s limit, rounded to two decimals, or none → `POST /hush-garden/enter` → WebSocket with the returned ticket → `hello` gives the start position, players and speakers.
- `freshCoordinates()` asks for a position of now: it passes `maximumAge` `LOCATION_MAX_AGE_MS` (60 s), because `expo-location` on the web otherwise passes `Infinity` and the browser may answer with a position from another place. Android and iOS ignore that option (Android's own limit for low accuracy is 5 s; iOS `requestLocation()` takes none), so a position whose time is older than `LOCATION_STALE_MS` (5 min) is also dropped on every platform. A denied permission, a failed fix, an old position or the 8 s limit all give none, and the server uses the IP region.
- A lost connection is retried every 3 seconds with a new ticket. Login and logout also re-enter, because the ticket carries the identity.
- The legacy garden sends positions at most every 100 ms. Other characters walk to their reported positions ([Remote Movement](#remote-movement)).
- An editor's speaker change is shown at once and sent 400 ms after the last change. A made speaker is saved when it appears in the hands, a put down speaker when it is put down, and a discarded one is deleted when its animation ends.
- Every socket message is validated; unknown shapes are dropped.
- Server contract: the Hush Garden API documents in the jace-s platform repository (`docs/api/71-hush-garden-api.md`).
- The entry request also carries the chosen character and the typed name; the result has the name the server accepted. A name change while connected is a `rename` socket message; the server answers with `rename` to everyone or with an error.
- Scenario: A guest agrees, the device refuses location → the server names the place from the internet address and the guest enters.

## Remote Movement

- Input: the newest reported position of another player with its speed (`move` → `speed`, tiles per second on screen) and stop mark (`stop`), the drawn position and the frame time.
- Output: the next drawn position, facing and whether the character walks.
- Code: `src/domain/follow.ts` → `remoteTarget()`, `followStep()`, `held()`, `screenTiles()`, `SNAP_TILES`, `FOLLOW_IDLE_MS`, `LEAD_SECONDS`; frame loop and `targets` in `src/screens/Game.tsx`; `speed` and `MeshPeerManager.stop()` in `src/api/meshPeer.ts`.
- Steps: the character moves toward the newest position at the sender's speed (walk, run, tackle or a half-pushed joystick), measured on screen like `step()`. More than 0.1 s of walking behind, it hurries in proportion, up to three times as fast. More than 4 tiles behind (a seat, a respawn, a long stall) it jumps. A reported stop is where it stops, without gliding past or easing in; after 150 ms without a newer position the walking animation ends.\n- Walking on: the drawn character often reaches the newest position before the next one is sent, most visibly right after a walk starts, and used to pause there. While the sender is walking or running (`speed` up to the running speed and no stop mark), it now goes on in the direction from the previous position to the newest one, at the sender's speed, for at most 70 ms of walking (`LEAD_SECONDS`: one 50 ms send interval and a little for jitter), never past the garden edge. A new position that lies behind it on that same line does not pull it back; any other one it walks to at follow speed, so an error is blended out and only a gap over 4 tiles jumps. The first position of a walk takes its direction from where the character is drawn. It does not walk on for a sender without a speed, a tackle, a knocked-down character or one playing an action, and a seated character takes no positions at all.\n- Stop mark: when the sender's walk ends (keys released, stunned, sitting, an action) `stop()` sends the final position at once on the reliable channel with `stop: true`, and the repeat 150 ms after the last move carries it too. Earlier versions ignore the mark. A small correction back to the stop does not turn the character round. A watcher may see the character pass the spot by at most the lead for as long as the stop takes to arrive.
- A sender of an earlier version sends no speed; it is estimated from the distance between its last two positions.
- The earlier exponential ease (`seconds * 10`) drew others about 125 ms behind and kept them gliding about 0.23 s after they stopped.
- Scenario: a player runs right and stops → the others' copy runs about 0.06 s behind, goes at most 70 ms of running past the spot if the stop is late, and ends on the same spot.
- All test cases: [Remote Movement Scenarios](../../testing/test-cases/app/10-garden.md#remote-movement-scenarios)

## Room Message Delivery

- Input: room members from `roomHello` and `peerJoined`, and every game message (`helloPos`, `move`, `chat`, `emote`, `bonk`, `tackle`, `action`).
- Output: the message reaches every other member, over a direct DataChannel when one is open and through the room server otherwise.
- Code: `src/api/meshPeer.ts` → `MeshPeerManager.connectPeer()`, `broadcast()`, `sendTo()`, `move()`, `receiveRelay()`, `readMeshMessage()`; `src/api/roomSocket.ts` → `RoomSocket.relay()`, `parseRoomServerMessage()` (`relay`); `src/screens/Game.tsx` → room socket handler (`relay` case).
- Rate: while walking, `move` goes out every 50 ms (`MOVE_INTERVAL_MS`), 20 a second: three display frames at 60 Hz. Casual walking games use 10 to 20 a second and mesh traffic grows with the number of players. The server's relay limit of 40 a second leaves room for chat and the rest, and the receiver's 150 ms walking timeout covers two lost or late positions. The estimate for senders that report no speed keeps their 60 ms spacing.
- Steps: `connectPeer()` records the member and sends my `helloPos` through the relay at once. It then starts WebRTC with public STUN servers only. When sending, members with an open DataChannel get the message directly. All other members are gathered into one `relay` frame, `{ t: "relay", to: [...], data }`. A relayed message is validated by the same `readMeshMessage()` as a DataChannel message and handled by the same `handleMeshMessage()`.
- Move channel: the reliable channel keeps order, so one lost packet holds back every newer position until it is sent again. Positions therefore go over a second channel, `hush-move` (`ordered: false`, `maxRetransmits: 0`). Everything else stays on the reliable ordered channel `hush`.
- The move channel is negotiated in advance with a fixed id, so it raises no `datachannel` event. An earlier version takes any announced channel as its only one, and never sees this one. A peer that has it sends `{ t: "caps", moves: true }` when the reliable channel opens, which earlier versions ignore. `move` goes over the move channel only to a peer that sent it, and only while that channel is open; otherwise it goes as before. Both channels and the relay are always listened on.
- Sequence: every `move` and `helloPos` carries `seq`, counted per sender from the current time. A receiver drops one that is not newer than the last it took from that member, whichever path it came by, and takes messages without `seq` from earlier versions in arrival order.
- Last position: a lost packet on the move channel is not sent again, so the end of a walk sends the final position on the reliable channel with `stop: true` (`stop()`), and 150 ms after the last move it goes out that way once more if nothing ended the walk. The one-off position after standing up is sent reliably too.
- Without a TURN server, a direct link fails on mobile data, behind strict NAT or on routers without hairpin routing. Before the relay existed, those players stood still to each other and their chat never arrived. The relay also covers the first second or so while a link is still opening.
- Server contract: the jace-s platform repository, `docs/api/75-hush-garden-room-socket.md`. The server drops unknown types, guest chat, frames over 2 KB and more than 40 relays a second from one member.
- Scenario: The host is on a PC and a member joins on mobile data. Their link never opens. The member's moves arrive as `relay` frames and the host's character walks along. The host's chat goes out as `relay` to that member and over the DataChannel to anyone else.
- All test cases: [Room Messages Without A Direct Link](../../testing/test-cases/app/10-garden.md#room-messages-without-a-direct-link)

```mermaid
flowchart LR
    S[broadcast message] --> O{DataChannel to member open}
    O -- Yes --> M{Move and member has the move channel}
    M -- Yes --> U[Send on the unordered channel]
    M -- No --> D[Send on the reliable channel]
    O -- No --> R[Add member to one relay frame]
    R --> V[Room server checks type, account, size and rate]
    V --> H[Member handles it like a DataChannel message]
```

## Default Room

- Input: rooms from `GET /hush-garden/rooms` and `roomHello` / `roomUpdated`, with `permanent`.
- Output — The default room appears under its translated name. Its first signed-in visitor is host and can change speaker access. Clients receive subsequent changes through `hostChanged` and `roomUpdated`.
- Code: `src/api/types.ts` → `PublicRoomSummary.permanent`, `roomTitle()`, `canEditRoomSpeakers()`; `src/api/roomSocket.ts` → room parsing; `src/components/RoomLobby.tsx` (list row); `src/components/RoomPanel.tsx` (title); `src/screens/Game.tsx` → `canEdit`.
- The server keeps the room (id `default`) in memory from start-up and never removes it; joining it is the ordinary `rooms/join` with that id, and the mesh, relay and messages are unchanged. `hostPeerId` is always null, so the host controls in `RoomPanel` never show.
- Server contract: the jace-s platform repository, `docs/api/75-hush-garden-room-socket.md` → Default Room.
- Input — A guest enters the empty default room.
- Steps — Another player joins with a signed-in account.
- Result — The first arrival stays a guest and the signed-in arrival gets the host badge and speaker access settings.
- All test cases: [Default Room Scenarios](../../testing/test-cases/app/10-garden.md#default-room-scenarios)

## My Room

- Input: `GET /hush-garden/rooms/mine` (`SavedRoomSummary | null`), `POST /hush-garden/rooms/create` (`saved: true`), `POST /hush-garden/rooms/mine/open`, `POST /hush-garden/rooms/mine/rename` (`{ name }`), `POST /hush-garden/rooms/mine/delete`, `updateSettings` (`{ name }`), and `RoomDetail.saved` in `roomHello` / `roomUpdated`.
- Output: `RoomLobby` has one card slot for the account's garden. When signed in and a saved room exists, it is titled "My garden" (`lobby.myRoomTitle`) and shows status (`running` player count or saved), visibility, invite code, an inline rename pencil button (`my-room-rename` → `Input` + Save/Cancel calling `client.renameMyRoom()`), Open, and Delete (with inline confirmation). When none exists, the same card is the "Create my garden" form (`lobby.createTitle`), which always sends `saved: true` and shows the save hint (`lobby.myRoomHint`); after creating, the slot switches to the My garden card instead of adding another card. The server still accepts `saved: false` from older clients as a temporary room. Inside a room, the top-bar button (`room.button`) reads "Garden info" (정원 정보) and `RoomPanel` (`room.title`, "Garden settings & members") displays a localized "Saved garden" note (`room.savedNote`) for saved rooms and lets the host of a non-permanent room rename the garden via `roomSocket.updateSettings({ name })`.
- Code: `src/api/types.ts` (`SavedRoomSummary`, `RoomDetail.saved`, `RoomSettingsPatch.name`), `src/api/roomSocket.ts` (`parseSavedRoomSummary`, `toRoomDetail`, `updateSettings`), `src/api/client.ts` (`getMyRoom`, `openMyRoom`, `renameMyRoom`, `deleteMyRoom`, `createRoom`), `src/components/RoomLobby.tsx`, `src/components/RoomPanel.tsx`, `src/domain/text.ts`.
- Room lifetime:
  - Creating with `saved: true` inserts the initial row and reserves the invite code in `hush_garden_saved_rooms` (refused with `409 SAVED_ROOM_EXISTS` if one already exists).
  - The server persists the room snapshot whenever the owning account's last connection leaves (not on same-room replacement) and on graceful API shutdown while the owner is inside.
  - Opening while closed restores the room with its reserved code and normalized layout/settings; opening while running joins the existing running room.
  - Deleting removes the DB row and, if running, clears the saved flag and broadcasts `roomUpdated` (`saved: false`) so the running room continues as temporary.
- Server contract: the jace-s platform repository, `docs/api/75-hush-garden-room-socket.md` → Saved Room.
- Input — Owner leaves their saved room while a friend stays, then reopens it from the lobby.
- Steps — `RoomLobby` loads `getMyRoom()` showing `running: true`, and owner presses Open (`openMyRoom()`).
- Result — Owner joins the running room rather than creating a second copy, and `RoomPanel` shows the "Saved room" note.
- All test cases: [My Room Scenarios](../../testing/test-cases/app/10-garden.md#my-room-scenarios)

## Account Transport

- Code: `src/api/transport.web.ts` (browser cookie and CSRF token from responses; in the desktop app requests go through the Tauri HTTP plugin), `src/api/transport.ts` (apps: session kept in encrypted storage and sent explicitly).
- Web and Android sign in with a password or Google; iOS retains password login. The existing Chat and Settings entry points open the same login card: [Account Login](20-account-login.md).

## Background Playback

- Code: `src/audio/session.ts` → `configureSession()`, `showPlayback()`, `hidePlayback()`, `onPlaybackButtons()`; plugin options in `app.config.js`.
- iOS uses the playback audio session and the background audio mode. Android shows the media notification, which runs the media playback foreground service.
- While backgrounded, drawing stops and the character stays put; sound and chat cues continue.

## Desktop Wrapper

- Code: `src-tauri/` (Tauri 2, NSIS installer), `isDesktopApp()` in `src/api/transport.web.ts`.
- The window loads the bundled web export, so the private garden works offline. HTTP is limited to the API origin in `src-tauri/capabilities/default.json`.

### Desktop Content Security Policy

- Code: `src-tauri/tauri.conf.json` → `app.security.csp` and `dangerousDisableAssetCspModification`; the web policy is in `vercel.json`; `tests/csp.test.ts` keeps the two together.
- Input: the web policy. Output: the `Content-Security-Policy` header Tauri sends with the bundled pages (`http://tauri.localhost` on Windows).
- The desktop policy is the web policy plus `ipc:` and `http://ipc.localhost` in `connect-src`, the address the page uses to call the Rust side (HTTP and notification plugins). The asset protocol is not enabled, so it has no source in the policy.
- Tauri adds hashes of the bundled scripts to `script-src` at build time. It would also add a nonce to `style-src`, which makes the browser ignore `'unsafe-inline'` and block the inline styles React Native Web relies on, so modification of `style-src` only is turned off.
- `frame-ancestors 'none'` is kept for parity; it has no effect on a top-level window.
- The policy applies to built apps. `npm run desktop:dev` loads the Expo dev server, which sends no policy, so check policy changes with a release build.
- The dialogs' pages on jace-s.com follow their own policy inside the frame.
- Known limit (2026-12-22): the platform API answers 403 to the origin `http://tauri.localhost`, so sign-in, the public garden rooms and the nature sound download do not work in the desktop app. This is a server origin rule, not the policy.
- Scenario: Input the release app on Windows; steps enter the private garden, open the menu and the Guide; result the garden and dialog render and the app's own page reports no policy violation.
- All test cases: [Desktop Content Security Policy Scenarios](../../testing/test-cases/app/10-garden.md#desktop-content-security-policy)

## Equalizer

- Input: a stored or edited equalizer; drag positions on the graph; analyser data.
- Output: a valid `Equalizer`, the response curve, and the drawn graph.
- Code: `src/domain/equalizer.ts` → `normalizeEqualizer()`, `equalizerResponse()`, `moveBand()`, `handleOf()`, `hzToX()`, `xToHz()`, `dbToY()`, `yToDb()`, `graphFrequencies()`, `EQ_LIMITS`; `src/components/EqGraph.tsx` → `EqGraph`; `src/audio/engine.ts` → `GardenAudio.spectrum()`, `tune()`.
- The model is `{bands: [{type, frequency, gain, q}] × 3}` with `type` one of `bell`, `lowcut`, `lowshelf`, `highshelf`, `highcut`; frequency 20 Hz to 20 kHz, gain -24 to +12 dB, Q 0.3 to 8. Older formats are still read: the five-band format becomes low shelf (or the low cut when it was set and the shelf was flat), bell, high shelf (or the high cut likewise); the first format (`eq.low`, `eq.mid`, `eq.high` plus a separate `filter`) the same way.
- `bandCoefficients()` computes each point's second-order filter with the Audio EQ Cookbook formulas, using its Q for every kind. The curve is the sum in dB of the three at 96 frequencies spread by octave, and the audio engine plays the same coefficients through `IIRFilterNode`s, so the curve and the sound match. Web Audio shelves have no Q, which is why biquad nodes are not used.
- An IIR filter cannot glide, so a changed point builds a new filter beside the old one and crossfades in about 20 ms; swaps of one point are at most every 30 ms while dragging.
- The graph maps 20 Hz to 20 kHz across its width by logarithm and +18 dB to -30 dB down its height. A press picks the nearest handle within 36 px; dragging calls `moveBand()`, which clamps every value. The kind chips call `setBandType()` and the Q knob `updateBand()`.
- The analyser is read every 80 ms. `spectrum(speakerId)` attaches an analyser at the end of that speaker's equalizer chain on first use; when the speaker has no voice (out of range) it uses an analyser on the bus. Levels from -100 dB to -10 dB fill the graph height.
- Boosting a band raises that part of the sound and nothing else, as on any equalizer. The bump of a narrow shelf or a resonant cut is heard as drawn.
- Scenario: Low shelf +9 dB at 200 Hz, bell -12 dB at 1 kHz with Q 2, high shelf +6 dB at 4 kHz → the curve reads about +9 dB at 40 Hz, +4.5 dB at 200 Hz, -12 dB at 1 kHz and +6 dB at 12 kHz.

## Characters

- Input: the chosen character, whether it walks, the walking frame, whether it carries, and a stance during an action.
- Output: one drawn character in a pose.
- Code: `src/domain/characters.ts` → `CHARACTER_KINDS`, `normalizeCharacter()`, `poseFor()`, `nextWalkFrame()`, `WALK_FRAMES`, `WALK_FRAME_MS`, `STANDING`; `src/game/characters.tsx` → `Character`, `CharacterArt`; picker in `src/App.tsx`.
- All ten characters are built from the same parts (feet, arms, body, belly, ears, face), each with its own colours, ear shape and face. One pose therefore animates every character.
- The walking cycle has four pictures shown 130 ms each: left step (left foot lifted, body up, arms and ears swung), passing pose, right step, passing pose. `Character` runs its own timer while `walking` is true, so characters step out of sync.
- The player's own `walking` and `facing` come from the input; other players' come from their reported movement in `src/screens/Game.tsx` (walking while gliding to a new position, facing by the on-screen x direction).
- During an action `Character` gets a `stance`: the whole body is lifted, shifted, leaned and squashed around its feet with a view transform while its ground shadow stays put, and `turn` shows it turned around.
- Scenario: A player holds Right for one second → about eight pictures are shown, alternating left and right steps; on release the standing pose returns.

## Handling Speakers

- Input: the lift, put down, edit, make and discard buttons; the character and speaker positions.
- Output: the speaker list, the held speaker and the action being played.
- Code: `src/screens/Game.tsx` → `lift()`, `putDown()`, `create()`, `discard()`, `play()`, `liftable`, `markers`; `src/domain/characters.ts` → `PICK_UP_TILES`, `poseFor(…, carrying)`; `src/game/Scene.tsx` → `carriedId`, `markers`.

```mermaid
stateDiagram-v2
    [*] --> Free
    Free --> Making: make a speaker
    Making --> Holding: animation ends, speaker added
    Free --> Holding: lift (within 1.6 tiles)
    Holding --> Free: put down
    Holding --> Editing: edit
    Editing --> Holding: close
    Editing --> Free: put down
    Holding --> Discarding: discard
    Editing --> Discarding: discard
    Discarding --> Free: animation ends, speaker removed
```

- Key points in text: the hands are free or hold one speaker. Making ends in holding; discarding starts from holding. Editing is possible only while holding.
- `liftable` is the nearest stored speaker within 1.6 tiles while the hands are free and no action plays; its lift button is a marker beside it.
- `play(name, colour, after)` sets the action, blocks walking through `acting`, and after `actionDuration()` clears it and runs `after`. Making adds the speaker at the character's position and holds it; discarding removes it (and calls `deleteSpeaker` in the public garden).
- The held speaker stays in the stored list at its old position; the list given to the scene and the audio engine has it at the character's position. Edits always start from the stored list, so a temporary position is never saved.
- `lift` and `putDown` carry a `GroundSpot`: where the speaker stands, worked out by `groundSpotFor()` in the scene, so the first frame of a lift and the last of a put down sit on the drawn speaker. The held speaker is drawn at scale 1 (`CARRY`). The frames ease in and out and start and end in the neutral pose. The name label rises with the speaker.
- Put down plays the `putDown` action, which is `lift` played backwards (`actionAt()` reads `lift` at `duration - t`), and when it ends stores the character position plus one step toward the facing side, clamped to the garden.
- The object in the hands is always drawn with its own state. `src/domain/carried.ts` → `heldSoundOf()` takes a speaker's volume, loudness, heartbeat tempo and whether its owner is blocked; every `lift`, `putDown` and `discard` action (the player's own and other players') stores it as `action.sound` when it starts, and `carriedState()` gives the actor `carryingLevel`, `carryingLoudness` (0 for a blocked owner), `carryingTempo` and `grayscaleProp` from the action first and otherwise from the speaker held now. A put-down speaker is no longer held and a discarded one leaves the list while the animation still plays, so reading the held speaker alone showed a silent campfire burning. A `create` action has no stored sound: it shows the new default speaker.
- While another player's `putDown` plays, `speakerIdsBeingPutDown()` adds that speaker to `heldIds`, so it is not also drawn (or lit) on the ground until the action ends.
- When the held speaker disappears from the stored list (another editor removed it), the hands become free.
- [Handling Speakers spec](../../specs/app/10-garden.md#handling-speakers) and [Top Bar And Menu](#top-bar-and-menu).
- The egg, yarn and leaf of the making and discarding animations are drawn through `GardenSvg`, so a blocked player's stay grayscale.
- Scenario: Another player puts a campfire down at volume 0 → the fire in their hands and on the ground is bare logs with a smoke line through the whole animation, with no light.
- Scenario: The character stands next to a speaker → lift → walk 4 tiles right → edit, raise the noise volume, close → put down → the speaker stands one step in front of the character with the new volume, and only now has its stored position changed.

## Speaker Actions

- Input: the character kind, the action name and the time since it started.
- Output: the body stance, the prop (what is in the hands, where, how big, how turned, how visible), arms up or down, facing, and the effects to draw.
- Code: `src/domain/actions.ts` → `actionAt()`, `actionDuration()`, `actionFrames()`, `Keyframe`, `Stance`, `PropState`, `CARRY`, `NEUTRAL`, `FX_MS`; `src/game/Scene.tsx` → `ActorBody`; `src/game/props.tsx` → `PropView`, `FxView`.
- An action is a list of keyframes. Numbers (hop, shift, lean, squash, arm angles, prop position, scale, spin, opacity) glide from one keyframe to the next, optionally easing in or out; arms, prop form (speaker, egg, yarn, leaf), turn and whether the prop rides the body switch at a keyframe. A keyframe can start one-shot effects (puff, dirt, sparkle, crumbs, crack, leaves) shown for 420 ms.
- Distances are screen pixels from the character's feet; x is the facing direction and y is up. The scene mirrors them when the character faces left.
- Every making action ends with the prop at `CARRY` (overhead, arms up) and a neutral body; every discarding action starts there and ends with the prop invisible. Lifting is one shared action of 300 ms.
- `ActorBody` redraws every 33 ms while an action plays.

| Character | Making | Discarding |
| --- | --- | --- |
| Bunny | Pulls it out of the ground like a carrot | Kicks it away |
| Cat | Pounces on a ball of yarn that turns into it | Nudges it to the edge and swipes it off |
| Bear | Claps twice and catches it as it falls from the sky | Hugs it until it pops |
| Frog | Leaps out of sight and lands holding it | Swallows it |
| Chick | Lays an egg that hatches into it | Pecks it to crumbs |
| Fox | Spins in smoke; a leaf floats down and becomes it | Tosses it up and turns it into a leaf |
| Penguin | Slides away on its belly and pushes it back | Slaps it away over the ice |
| Pig | Digs it up with its snout | Jumps up and sits it flat |
| Panda | Somersaults and comes up with it | Rolls it away like a ball |
| Mouse | Pumps a crumb-sized one up to full size | Nibbles it away |

- Adding a character needs a making and a discarding list in `CREATE` and `DISCARD`.
- Scenario: The chick makes a speaker → at 0.6 s an egg sits behind it, at 0.9 s the chick has turned to watch the egg wobble, at 1.1 s the egg has become a small speaker, at 1.7 s the speaker is overhead.

## Speaker Presets

- Input: the presets in `Settings.speakerPresets` and the sound being edited.
- Output: the new preset list, from the server for a signed-in account or stored in the device settings otherwise.
- Code: `src/components/SpeakerEditor.tsx` → `PresetRow`, `renamePreset()`, `runPresetChange()`; `src/domain/speakerPresets.ts` → `upsertSpeakerPreset()`, `presetNameTaken()`, `removeSpeakerPreset()`, `MAX_SPEAKER_PRESETS`; `src/App.tsx` → `handleSaveSpeakerPreset(name, sound, presetId?)`, `handleDeleteSpeakerPreset()`; `src/api/client.ts` → `saveSpeakerPreset()`, `deleteSpeakerPreset()`.
- Load sends the preset name and normalized sound through the editor's existing `onChange` callback. The held speaker keeps its ID, position and ownership.
- Save and rename both send the preset's id with its name and sound. The server and `upsertSpeakerPreset()` replace the preset with that id first and fall back to the exact name only when no id is given or found, so renaming never touches another preset. The editor checks `presetNameTaken()` before a rename because the server does not keep names unique.
- Overwriting asks first: a row's Save and a new-preset save whose name matches an existing preset set `confirmOverwrite`, which shows a `Modal` inside the editor (`speaker-preset-overwrite-confirm`, with Cancel and Overwrite). Overwrite then runs the same change as before; Cancel leaves the preset untouched.
- One change runs at a time (`savingPreset`); each shows a short toast, and a failed request shows the request failure toast.
- Server contract: the jace-s platform repository, `services/api/src/routes/hushGarden.ts` → `POST /hush-garden/presets/save {id?, name, sound}` (no API reference document yet).
- Scenario: The player edits a held speaker, presses Save on "Rain" and confirms Overwrite → `onSavePreset("Rain", sound, "<rain id>")` → the server updates that row → the list returns with the new sound and the toast says the preset was overwritten.
- All test cases: [Speaker Preset Editing](../../testing/test-cases/app/10-garden.md#speaker-preset-editing)

## Speaker Editor

- Input: the held speaker and drags on its controls.
- Output: the edited speaker.
- Code: `src/components/SpeakerEditor.tsx` → `SpeakerEditor`, `SourcePicker`, `OscillatorPanel`; `src/ui.tsx` → `Knob`, `Slider`, `Tabs`, `DragLockContext`, `NO_TOUCH_SCROLL`; `src/game/sprites.tsx` → `WavePicture`; `src/domain/sound.ts` → `waveShape()`.
- `Prepared` (`src/ui.tsx`) lays its children out invisibly (`HIDDEN_READY`) and reveals them three frames after its first layout, when measured children have applied their sizes; with `hidden` it stays invisible but mounted. `Modal` uses it, the settings modal is always mounted with `hidden` while closed, and its card is memoised so walking does not redraw it. The speaker editor keeps the inactive tabs absolutely placed and hidden; the equalizer reads the spectrum only while its tab is shown.
- The Sound tab starts with the source picker: eleven picture buttons (a brown speaker for the synthesiser, then each nature source drawn `still` at 62%; nature pictures are disabled until the sound patch is complete, with a note), with the chosen name above. A choice goes through `withSource()`. Volume, oscillators and equalizer are edited the same way for every source; for a nature source the Sound tab shows, in the place of the noise colour chips, its recordings as chips Recording 1, 2, 3 (only when it has more than one), or for the heartbeat a tempo slider (`heartbeat-tempo`).
- Three tabs: Sound (source, noise colour for the synthesiser, the noise or recording volume as one slider (`baseLevel()`), the reach of the loudest part, and the Stereo/Mono audio output chips), Oscillators (OSC A and OSC B panels, each with its own volume knob, an add button while fewer than two), Equalizer ([Equalizer](#equalizer)).
- Saving: every edit (volume, tempo, source, noise colour, oscillators, equalizer, stereo, name) goes through `SpeakerSaves` (`src/domain/speakerSave.ts`). The first change is sent at once, then the latest value once per interval while changes continue, always ending with the final one: 100 ms in a room, 350 ms in the public garden, which saves over HTTP one request at a time. Removing the speaker, or another player taking it, cancels what is waiting.
- Stale echoes: the server answers each save with the whole list. For a speaker edited here, its name and sound in that list are replaced by the local ones while a value is waiting and for 2 s after the last send, so an older copy cannot pull a control back. Position and owner always come from the server.
- Speaker changes from a room: the socket address carries `speakerDeltas=1`, so the server reports one speaker (`speaker`) or one removal (`speakerRemoved`) instead of the whole list. `upsertSpeaker()` and `removeSpeaker()` apply them, with the same protection for the speaker being edited. The whole list (`speakers`, on join, after a refused save and from a server without this support) is still read. An `error` with `speakerId` ends that speaker's protection so the list that follows is taken as it is. Server contract: the jace-s platform repository, `docs/api/75-hush-garden-room-socket.md`.
- Code for these messages: `src/api/roomSocket.ts` → `roomSocketUrl()`, `parseRoomServerMessage()`; `src/domain/garden.ts` → `upsertSpeaker()`; `src/screens/Game.tsx` → room socket handler.
- Listeners hear a change as soon as it arrives; the audio engine glides the gain over about 0.08 s.
- An oscillator panel has a dark display with two cycles of the wave, drawn taller as the level rises; four wave buttons that show the wave as a picture; and a frequency knob (logarithmic) and a level knob.
- A knob turns by `(right − up) / 170 px` of drag, so vertical and horizontal drags both work.
- Dragged controls call the drag lock while a finger is down; the editor's scroll view stops scrolling meanwhile. On the web they also set `touch-action: none` so the browser does not scroll with the same touch.
- The speaker and structure editors share one panel in `Game`. It is 380 px wide on screens at least 820 px wide and a bottom sheet of 56% of the height otherwise. The carried item determines the content.
- `EditorPanel` animates its layout width or height using a 240 ms ease-out transition. The full-size editor stays aligned to the moving edge while the panel clips the portion outside the garden. Closing keeps the last content visible until the animation finishes. Switching editor content keeps the same panel and animation progress. Reduced motion applies the final dimensions immediately.
- [Editor Panel Motion test case](../../testing/test-cases/app/10-garden.md#editor-panel-motion).
- Scenario: On a phone the player drags the OSC A level knob up by 50 px → the level rises by about 0.29, the wave in the display grows, and the list does not scroll.

## Top Bar And Menu

- Code: `src/screens/Game.tsx` (top bar, M key), `src/components/SoundButton.tsx` → `SoundButton`, `SOUND_KEY_CODE`; `src/components/Panels.tsx` → `MenuCard`, `MenuTabs`, `MENU_CARD_WIDTH`; `src/ui.tsx` → `IconBtn`, `MenuIcon`, `SpeakerIcon`, `Slider` (`bare`), `Modal` (`maxWidth`).
- The top bar starts with Build or the discard button. A flexible status pill in the centre on screens at least 820 px wide shrinks into remaining space without overlapping either side. The sound and menu buttons sit on the right. Messages and notices are toasts from the top of the screen ([Toasts And Platform Notices](#toasts-and-platform-notices)).
- Input — The held item, action state, Build button layout, pointer or press state, and reduced-motion preference.
- Output — `Game` records the natural Build width from `onLayout` and uses it for the danger-style discard button. On web it measures the border box directly to preserve fractional pixels. The Build label stays "Build"; the B shortcut appears only in its tooltip. Before the first layout it uses 76 px. The focused button supports keyboard activation and has the localized label in its accessibility name and web tooltip.
- `Btn` in `src/ui.tsx` passes the active press or hover state and text color to `src/components/TrashIcon.tsx`. It uses the paths from Lucide's `trash-2` icon (exported as `trash`) with the lid and handle grouped. Only that group rotates, pivoting at the left endpoint over 150 ms with cubic ease-out. Reduced motion applies the target angle immediately. A disabled button sets a closed angle immediately.

```mermaid
flowchart LR
    A[Build button layout] --> B[Record its width]
    B --> C[Reuse width for discard while holding]
    C --> D[Hover or press opens lid]
    D --> E[Pointer leave or release closes lid]
```

- Input — A player in the private garden holds a lantern.
- Steps — Hover the top-left trash button, then move the pointer away.
- Result — Only the lid rotates, and the button keeps the measured Build width throughout.
- [Discard button width and motion tests](../../testing/test-cases/app/10-garden.md#discard-button-width).
- The sound button calls the same `togglePlay()` as the lock screen controls: it starts or pauses the audio context, so on and off always match the media notification. The M key is matched by `event.code` (`KeyM`), so it works with a Korean or other keyboard layout; it is ignored while typing, with Ctrl, Alt or Meta, and on key repeat. The key handler is set up once and reaches the current toggle through a ref.
- The button keeps a 44 px layout footprint. Wide screens use mouse hover to extend its absolute container left; leaving closes after 250 ms, held while dragging through `DragLockContext`. Compact screens use an explicit expanded state: first press opens, subsequent presses toggle audio, and an outside pointer press closes. Web listens for outside pointer presses only while expanded; native uses a transparent dismiss layer. Escape also closes the web dropdown. No shortcut hint is rendered.
- On compact screens (below 820 px), Game passes `compact` and omits GardenStatus. Input: viewport width, volume, button presses and outside presses. Output: one bordered white capsule grows from 44 to 214 px tall over 240 ms with cubic ease out and clipped overflow. The fixed-size slider fades and moves down 12 px as the capsule uncovers it; the icon remains at the top. Closing reverses the animation, and reopening interrupts it from its current value.
- `Slider` in `src/ui.tsx` reuses its responder, drag lock and accessibility adjustments for both orientations. Optional `vertical` measures track height and page Y, reverses the ratio so the top is maximum, and draws a bottom-up fill. Existing horizontal controls retain page X behavior. The wide container grows from 44 to 212 px wide over the same 240 ms and keeps its icon at the right. Layout animations use `useNativeDriver: false`.
- Spec: [Top Bar And Menu](../../specs/app/10-garden.md#top-bar-and-menu). Architecture: [Overview](../../architecture/10-overview.md).
- The menu button (`open-menu`, `MenuIcon`) and Escape set `panel` to `"menu"`. `Game` keeps `MenuCard` mounted inside a hidden `Modal` with `maxWidth={MENU_CARD_WIDTH}` (760 px) so it opens at once.
- `MenuCard` has three sections switched by `MenuTabs` (`menu-tab-settings`, `menu-tab-garden`, `menu-tab-info`): Settings (sound, cue and notifications, controls, nature sounds, language, floating bubble, name, character, custom characters, chat colour), Garden (account, presets, leave) and About (platform links, feedback, developer options). All three stay mounted and the hidden ones use `display: "none"`. Each opening resets the section to Settings, together with the name draft and its error.
- Layout input — the window size from `useWindowDimensions()`. The inner width is `min(760, window width) − 72` (modal margin, card padding and border). At 560 px or more the tabs become a 140 px left column and the card takes a fixed height of `min(640, 92% of the window height − 32)` so switching sections does not resize it; Settings uses two columns when the space beside the column is at least 460 px. Otherwise the tabs wrap in a row above a single column and the card sizes to its content.
- Scenario: Input — a 1280 by 800 browser in the test garden. Steps — press the menu button. Result — a 760 px menu with Settings selected in the left column, Sound and Controls on the left and Character name, character and chat colour on the right; About shows the platform buttons and developer options.
- The Controls slider shows `Settings.tackleStart` as a whole percentage. Slider changes and `normalizeSettings()` both use `normalizeTackleStart()` to clamp to 0–200% and snap to 5% steps. Slider accessibility actions move one 5% step at a time. Missing or invalid values use 120%. Saved values such as 65% retain their setting under the existing storage key.

## Languages

- Input: a text key, the chosen language and values for the `{name}` parts.
- Output: the text to show.
- Code: `src/domain/text.ts` → `TEXTS`, `translate()`, `LANGUAGES`, `LANGUAGE_NAMES`, `normalizeLanguage()`, `languageForLocale()`; `src/i18n.tsx` → `LanguageProvider`, `useT()`, `useLanguage()`; `src/settings.ts` → `Settings.language`, `deviceLanguage()`.
- Every text has a key and an entry in Korean, English, Japanese and Chinese. Screens call `useT()` and ask by key. Errors and notices are kept as keys and translated when drawn, so they follow a language change.
- A stored language is kept; without one the device language is used when the app has it, otherwise English.
- Scenario: A device set to Japanese opens the app for the first time → Japanese; the player picks English in settings → every screen switches at once and stays English on the next start.

## Names

- Input: a typed name.
- Output: a cleaned name or a reason for refusal.
- Code: `src/domain/names.ts` → `checkName()`, `isReservedName()`, `simplifyName()`, `NAME_MAX_LENGTH`; settings card in `src/components/Panels.tsx`; `changeName()` in `src/screens/Game.tsx`; `src/settings.ts` (a stored name that no longer passes is dropped).
- Steps: control characters removed, spaces collapsed, trimmed → empty or over 16 characters is refused → the name is simplified (NFKC, lower case, look-alike digits and symbols replaced, everything but letters and digits removed) → refused if the result contains a reserved part or equals a reserved whole word.
- Reserved parts match anywhere ("admin", "moderator", "관리자", …). Short words ("gm", "mod", "dev", "bot", …) are refused only as the whole name, so "Modest" and "Devon" pass.
- The server repeats the check and decides; its refusal is shown under the name field.
- Scenario: "ADM1N" → simplified to "admin" → refused. "Gmail fan" → "gmailfan" → accepted.

## Desktop Chat Focus
- Input: Chat becomes available on a web device whose primary pointer is fine and supports hover, or the player sends a message.
- Output: The chat text field receives focus; Enter submits without blurring. Touch-primary web and native mobile keep their existing focus behavior.
- Code: `src/screens/Game.tsx` passes the chat ref, desktop autoFocus and submit behavior to `Input`; sendChat restores desktop focus. `src/ui.tsx` forwards optional inputRef, autoFocus and submitBehavior only to TextInput.
- Scenario: Input a signed-in desktop player with chat available; steps type a message and press Enter or Send; result the draft clears and typing can continue in the same field. On a phone, entering the garden does not automatically open the keyboard.
- IME Enter: react-native-web skips Enter while an IME is composing (`isComposing` or key code 229), so Korean, Japanese or Chinese text sent with Enter right after the last syllable used to stay in the field. `Input` in `src/ui.tsx` remembers such an Enter from `onKeyPress` and submits 30 ms after the field's `compositionend`, once the committed text has reached state. It ignores a second submit within 150 ms, which covers browsers that also send a plain Enter after the commit.

## Browser Chat Notifications

- Input — An accepted nearby chat, window focus, and the device's chat notification preference.
- Output — A browser or desktop notification request with the sender and message. If the request fails, the game shows its own toast and marks the title until focus or interaction.
- Code — `src/domain/chat.ts` checks the notification preference, self-message status and focus rule. `src/screens/Game.tsx` logs chat and handles fallback. `src/notifications.ts` requests browser permission from entry or settings and sends the notification. The audio cue path is independent of notification delivery.
- The browser prefers a silent notification from `public/chat-notifications/worker.js`, registered in its own directory scope. This keeps alerts available to the OS notification center without controlling the garden page. If that registration is unavailable or still installing, use the browser notification constructor and handle its show and error events.
- The desktop build awaits the Tauri notification command and can report IPC failure. A successful request leaves OS banner and notification center behavior to system settings. The settings test bypasses focus checks and reports request status for both transports.

```mermaid
flowchart LR
    A[Received nearby chat] --> B[Chat log]
    A --> C{Notification eligible}
    C -- Yes --> D[Browser or desktop request]
    D -- Failed --> E[In-game alert]
```

- Input — Two nearby players are in a room, and the receiver has paused garden sound and moved the window to the background.
- Steps — Send one message from the other player's window.
- Result — The receiver logs the message and requests one notification. When the browser or desktop bridge rejects the request, the game shows the message and marks its title.
- [Spec](../../specs/app/10-garden.md#nearby-chat) · [Architecture](../../architecture/10-overview.md#platforms) · [Tests](../../testing/test-cases/app/10-garden.md#test-garden-chat-and-browser-notifications).

## Account Character Name Restore
- Input: Authenticated enter response with characterName. Output: settings.name replaced by the server nickname, including empty fallback. Code: src/api/types.ts Entry and src/screens/Game.tsx entry handling. NAME_SAVE_FAILED is displayed for failed socket saves.
- Scenario: Input another device with stale name; steps enter the public garden after login; expected result settings and displayed name follow the account profile. Private offline use remains device-local.

## No Text Selection
- Input: A pointer drag on the web page.
- Output: No selection outside `input` and `textarea`; text fields select as usual. Native apps get `selectable={false}` on every `T` text.
- Code: `src/App.tsx` adds the `hg-no-select` style (`user-select: none` on every element, `text` on `input` and `textarea`) and a `selectstart` listener that cancels selections not started in a text field, once at module load; `SafeAreaProvider` also gets the web-only `NO_SELECT_WEB` style. `src/ui.tsx` → `T` sets `selectable={false}`.
- Scenario: Input a drag across the "Hush Garden" title in Chromium; steps press, move 340 px right, release; result `getSelection()` is empty. The same drag inside the chat field selects the typed text.
- Spec: [No Text Selection](../../specs/app/10-garden.md#no-text-selection)
- Scenarios: [No Text Selection Scenario](../../testing/test-cases/app/10-garden.md#no-text-selection-scenario)

## Compact Top Bar Scenario

- Input: 390 px viewport with permission to create speakers.
- Steps: enter the garden, press the sound button, drag the vertical volume slider and press outside.
- Result: no centre status pill; the button capsule smoothly grows downward, volume follows vertical dragging, and the capsule folds after the outside press. A second press while expanded toggles sound. Speaker creation and settings remain available.
- Spec: [Compact Top Bar](../../specs/app/10-garden.md#compact-top-bar).
- All scenarios: [Garden Scenarios](../../testing/test-cases/app/10-garden.md#compact-top-bar).

```mermaid
flowchart LR
    A["Viewport width"] --> B{"At least 820 px"}
    B -->|Yes| C["Hover extends left"]
    B -->|No| D["First press extends down"]
    D --> E["Vertical volume slider"]
    E --> F["Outside press folds capsule"]
```

## Speaker Access And Player Blocks

- Input — Room speaker access and approved peer IDs, a room-scoped speaker owner key, and per-viewer block state returned by the room socket.
- Output — `SpeakerEditSetting` renders a three-option radio group. `Game` offers editing based on access or ownership, filters blocked owner keys from the audio engine's speaker list, and excludes blocked peers from chat and tackle processing. `Scene` opens `PlayerInfo` from a character and uses grayscale SVG rendering for blocked figures and speakers.
- Code — `src/api/roomSocket.ts`, `src/api/types.ts`, `src/components/SpeakerEditSetting.tsx`, `src/components/RoomPanel.tsx`, `src/components/PlayerInfo.tsx`, `src/game/GardenSvg.tsx`, `src/game/Scene.tsx`, `src/screens/Game.tsx`.
- Room settings use `setSpeakerEditor` to change individual grants. `setBlock` changes only the initiator's durable or room-scoped direction. The server sends both the effective block and a viewer's outgoing block so their release action stays accurate.
- Input — A signed-in visitor taps a blocked character who also blocked them.
- Steps — The visitor removes their own block from Character info.
- Result — Grayscale, muted audio and tackle immunity continue. The visitor now sees the action to block the character again.
- [Spec](../../specs/app/10-garden.md#speaker-editing-and-player-blocks) · [Architecture](../../architecture/10-overview.md#modules) · [Scenarios](../../testing/test-cases/app/10-garden.md#speaker-access-and-player-block-scenarios).

## Keyboard Movement And Focus

- Input — Web keyboard press and release events, text-field focus and document visibility.
- Output — `updateMovementKey()` pairs each press with its release by keyboard code. `Game` captures key releases before the focused control can stop propagation. Text focus, window blur and visibility changes clear the movement keys. Auto-repeat cannot restore a cleared press.
- Code — `src/domain/world.ts` and `src/screens/Game.tsx`.
- Input — A player holds Shift and D, releases Shift, then releases D.
- Steps — The browser reports D on press and d on release.
- Result — Both events match the same physical key, so the player stops.
- [Spec](../../specs/app/10-garden.md#walking) · [Architecture](../../architecture/10-overview.md#modules) · [Scenarios](../../testing/test-cases/app/10-garden.md#keyboard-movement-and-focus).

## Emote Overlays

- Input — A picker selection or a known peer's `emote` frame with a fixed icon ID.
- Output — A 2.4-second overlay follows the sender's character. The picker closes on an accepted selection, Escape, a toggle, a scene gesture or a panel opening. A 650 ms per-sender delay limits repeats and temporarily dims the choices.
- Code — `src/domain/emotes.ts` defines the catalog, active emote and timings. `Game.tsx` manages picker focus, routes arrow keys to its choices and sends with the existing WebRTC and Test Garden paths. `Scene.tsx` lays out the bubble and icon side by side in the existing label area.
- `BubbleMenu.tsx` renders separately animated options above the composer. The wrapper is absolutely positioned relative to the composer and its transparent gaps do not capture pointer events. The chat log and composer keep their normal layout.
- `EmoteOverlay.tsx` animates a single elapsed value for a short entrance and a 300 ms fade. It is keyed by the emote's display time, so a repeat replays the entrance and an icon revealed after landing starts at its actual age. The scene subscribes to the system's reduced-motion setting and uses a static icon when it is enabled.
- The room relay and peer parser accept only the catalog IDs. Clients infer the sender from the existing peer connection. The relay and recipient both skip blocked senders.

```mermaid
flowchart LR
    A[Smiley button or Q] --> B[Choose an icon]
    B --> C[Local overlay]
    B --> D[Room emote message]
    D --> E[Remote actor overlay]
```

- Input — A room member selects Joy while their character is walking.
- Steps — Send it and continue walking.
- Result — The icon follows the character and expires without an entry in chat.
- [Spec](../../specs/app/10-garden.md#emotes) · [Architecture](../../architecture/10-overview.md#modules) · [Tests](../../testing/test-cases/app/10-garden.md#emotes).

## Building Structures

- Input — Build choices and nearby actions for speakers, chairs, planters and lanterns.
- Output — `BuildMenu` renders two animated choices, Structures and Speaker. The shared `BubbleMenu` also renders contextual and emote choices. It observes reduced motion and disables its choices as soon as it closes.
- Code — `src/components/BuildMenu.tsx`, `src/components/BubbleMenu.tsx`, `src/screens/Game.tsx`, `src/domain/chairs.ts`, `src/domain/garden.ts`, `src/api/roomSocket.ts` and `src/game/Scene.tsx`. `ChairArt.tsx` and `DecorationArt.tsx` supply the carried object and garden art.
- Creation — `randomStructureKind()` chooses uniformly among permitted kinds below `MAX_CHAIRS` or the shared `MAX_DECORATIONS` limit. `buildStructure()` rechecks availability before the existing character-specific `create` animation or room placement request. Offline the action ends in a carry. In rooms advertising `structureBuild`, a single `structureHeld` event includes the new object and carries it for the builder and observers. Late joiners receive the carried state in the room snapshot.
- Capability detection: in room mode, Chair is shown when `roomHello` includes `chairs`, decorations (`planter`, `lantern`) are shown when `roomHello` includes `decorations`, and room seating is enabled when `roomHello` includes `seats`. Decorations stay separate from `chairs` on the wire so older clients never render them as chairs.
- Seating state machine: in rooms, clicking Sit sends `sit` and displays a pending state until `seat` acknowledges it (or `sitDenied` reports `occupied`/`unavailable`). Moving or pressing Stand clears the local seat immediately, sends an ordered WS `stand`, ignores any late `seat` acceptance for a cancelled request until `stand` returns, and rebroadcasts the player's latest coordinates after authoritative `stand`. Seated players ignore stale P2P `move`/`helloPos` frames. Private garden seating is transient.
- Seating animation: `seatApproachAt` eases the character from the current position to the chair, then raises the character into the seated pose. The camera follows the approach locally and observers animate from the last rendered peer position. Movement interrupts the approach at the current position. Reduced motion and late-join snapshots show the final pose immediately.
- The movement loop owns the local walking state. While a seat is active, the renderer shows the approach or seated pose. Releasing the seat immediately restores the pose for the current movement input.
- Bubble timing — `BubbleMenu` draws each choice as its own 44 px rounded `Pressable` inside a transparent wrapper. One `Animated.Value` runs over `bubbleOpenMs(count)`; `bubbleWindow(index, count)` gives each bubble a slice 40 ms after the previous one in which it fades in, moves out from the anchor and overshoots its scale slightly. Closing runs the value back over 130 ms, so the last bubble folds first. The menu renders in the same commit that opens it, so focus can move to the first bubble at once.
- Nearby actions — `Game` collects the liftable speaker and every free chair and decoration within `PICK_UP_TILES` with the actions the player may use, and shows only the nearest as one `near-actions` marker. Lift uses the mint variant and appears first. `liftActionRef` holds what E does (`LIFT_KEY_CODE`): Lift for the nearest target, or Put down while holding a speaker or structure. `primaryActionRef` holds what F does (`ACTION_KEY_CODE`): Stand while seated, Edit or close the editor (`closeHeldEditor()`, which commits a typed structure name like Escape) while holding an editable speaker or structure, or the nearby object's interaction (sit, water, switch the light). `Scene` also handles `-` (`Minus`) and `=` (`Equal`) outside text fields via `zoomDeltaFromKey()` and `nextZoom()`.
- Shortcuts dialog — `src/domain/shortcuts.ts` defines `KEYBOARD_SHORTCUT_GROUPS` (Move, Objects, Menus), shared by `ShortcutsDialog` (`src/components/ShortcutsDialog.tsx`) and tests. `MenuCard` shows the button only when `Platform.OS === "web"` (web and Tauri desktop). The dialog follows `WebDocDialog`: a `Modal` card with a capture-phase `Escape` listener that stops propagation so closing the dialog leaves the menu open.
- Carrying — `carriedStructure` holds one `{ kind, id }`; speaker lifting, building, sitting and tackling check it, and a knock puts it down where the character is. In rooms the lift waits for `structureHeld` and `placeStructure` lets the server confirm the new position. `structureReleased` without a position and `structureDenied` clear the local carry.
- Lift animation — `Game` feeds the chair or decoration into the speaker lift timeline locally and on `structureHeld`. `Scene` uses the same pose, frame timing and prop travel while rendering the chosen art from its ground position to the carry position. The held controls appear when the action ends.
- Movement — The action timer releases the movement lock when the animation ends. The game reactivates its mounted guard whenever effects restart so an open garden can finish its actions after Fast Refresh.
- Put-down animation — The local action and positioned `structureReleased` events use the reversed lift timeline. `Scene` projects the destination relative to the character each frame and enlarges the carried art to ground size. `heldStructureKeys` hides the ground copy and its actions until the animation finishes. Reduced motion shows the placed object immediately.
- Discard — The [top-left trash button](#top-bar-and-menu) plays the character's discard action with the held structure's art. When the action ends, the offline game removes the item from the saved garden and clears the carry. In rooms advertising `structureDiscard`, it sends `discardStructure`. The server checks the carry and broadcasts removal and release. If the carry or room connection changes during the action, the old discard request is dropped. Watchers: as the action starts, the thrower also sends the mesh message `{ t: "action", name: "discard", structure: { kind, id } }`. A watcher draws the discard with that structure's look from its own layout (lantern light and brightness, chair facing), only while the sender is known to carry it, and lets the animation finish when the structure is removed. The message has no `look`, so earlier versions drop it and see the structure vanish as before. The server relays it like any `action`.
- Editing — `StructureEditor` uses the speaker editor's panel. It commits the name on submit, blur or close. The chair flip and lantern light are plain `Btn` buttons that send the opposite value at once. The lantern-only `Slider` reports every change while dragging; private gardens apply each one, and in rooms `sendStructureEdit()` in `Game` sends brightness-only edits at most every `BRIGHTNESS_SEND_MS` (120 ms), always ending with the last value. Local edits use `setLanternBrightness()` and room edits use `editStructure`. In private and Test Gardens, `changeStructureKind()` updates the appropriate collections and carry together, preserving the id, position and name. The picture for a different kind is disabled when its collection is full. The new kind uses its default attributes.
- Room editing — In rooms advertising `structureEdit`, the editor sends `editStructure` and the server broadcasts the updated layout. Chair orientation also requires `chairFlip`. In rooms advertising `structureKindChange`, the kind pictures send `changeStructureKind` (`roomSocket.changeStructureKind(kind, id, to)`); the server swaps the held object in one step, keeping its id, spot, name and owner, broadcasts `chairs`/`decorations` and, when it moves between chairs and decorations, `structureKindChanged` (`from`, `to`), on which `Game` updates its own `carriedStructure` or the other player's `carryingStructure`. Rooms on older servers hide the pictures, since a discard followed by a separate placement could fail half way.
- Watering and lanterns — `waterPlanter()` marks the planter in `wateredAt` for `WATERED_MS`, and `Scene` draws `PlanterArt` wet with `WaterDrops` (static under reduced motion). `toggleLantern()` uses `setLanternLit()`; `isLanternLit()` reads a missing `lit` as on, and `LanternArt` draws its glow and light pool only when lit.
- New shared actions are gated by the room's `structureActions` capability. RoomSocket receives carry acknowledgements, release and watering events. Room-controlled position and lantern state arrive through the room layout; the disabled lantern value is optional so old layouts default to lit. Offline changes update the private layout through the existing storage path.

```mermaid
flowchart LR
    A["Build (B)"] --> B[Speaker]
    A --> C[Structures]
    C --> D["Choose an available kind at random"]
    D --> I["Create and carry"]
    I --> H["Edit in the shared panel"]
    I --> J[Put down]
    J -- Chair --> E["Sit (F)"]
    E --> F[Seated on chair]
    F --> G["Move / Stand (F) / Knock -> Stand + Rebroadcast"]
```

- Input — An offline garden has a chair, a planter, and a speaker.
- Steps — Sit on the chair, move to stand up, apply a speaker preset, and reload the app.
- Result — Seating clears on movement without persisting; speakers use the preset while the chair and planter remain in their saved positions; garden reset clears them.
- [Spec](../../specs/app/10-garden.md#building-structures) · [Architecture](../../architecture/10-overview.md#modules) · [Tests](../../testing/test-cases/app/10-garden.md#building-structures).

## Time Of Day

- Input — The clock, `RoomDetail.time` and `hostTimeZone`, the test garden's Time slider, and placed or carried lanterns and campfire speakers.
- Output — A tinted layer over the garden with warm pools around lit lanterns and campfires.
- Code — `src/domain/daylight.ts` resolves room minutes and blends daylight. `src/game/Daylight.tsx` draws the spots collected by `src/game/Scene.tsx`. `src/screens/Game.tsx` controls the clock and the test garden's Time slider. `src/components/RoomPanel.tsx` sends host settings through `src/api/roomSocket.ts`. The socket and `src/api/client.ts` parse room time with `readRoomTime()`.
- `minutesOfDay()` reads the hour and minute in the given IANA zone with `Intl.DateTimeFormat`; a missing or unknown zone uses the device clock. `daylightAt()` blends linearly between key moments of the day (shade 0.68 deep blue at night, warm tints at 07:00 and 18:00, clear from 08:30 to 16:30) and wraps at midnight. `lanternGlow` rises from 0 at shade 0.08 to 1 at full night.
- `Game` recomputes the light every 30 seconds and when the room clock, followed zone or test time changes. In the test garden it always uses `daylightAt(testMinutes)`: `testMinutes` starts at `TEST_GARDEN_START_MINUTES` (00:00) and changes only with the bottom `Slider` (`test-time-slider`, step `TEST_TIME_STEP` 5 minutes, labelled with `formatClock()`), so no clock moves it. `roomMinutesOfDay()` uses the stored minute in fixed mode. Running mode adds `(Date.now() - since) / 60000` to the anchor minute and wraps at midnight. Host mode uses `hostTimeZone` from room details and `hostChanged`, with device time as the fallback. The server sets the running anchor in `updateSettings` and publishes it in `roomUpdated` (platform repository, `docs/api/75-hush-garden-room-socket.md` → Room Time Of Day).
- The room panel offers the three modes to the host. The panel's modal is `ROOM_PANEL_WIDTH` (460 px) wide so the chips fit on one line; below that width plus 40 px (`useWindowDimensions`) a single `Btn` (`room-time-mode-cycle`) cycles host → running → fixed → host instead. Choosing a new timed mode starts from the current garden time rounded to a quarter hour. The time slider shows HH:MM and reports every change while dragged; `Game.updateRoomSettings()` updates `roomDetail.time` locally at once (running mode with `since` = now), sends time patches at most every `ROOM_TIME_SEND_MS` (120 ms) ending with the last, and keeps the local time in `roomUpdated` for `ROOM_TIME_ECHO_HOLD_MS` (600 ms) after the last change so late echoes do not pull the slider back. In running mode the slider displays the starting time.
- While an actor's `action` carries a lit lantern look or the `campfire` look (lift, put down, make, discard), `actionLightSpot()` in `Scene` places the light on the object exactly as `ActorBody` draws it: `actionAt()` from the actor's feet, raised by `LIGHT_ABOVE_GROUND`, with the ground spot's `belowFeet` offset blended out as the object leaves the ground. The carried height is `CARRY.y + LIGHT_ABOVE_GROUND`, so the start and end meet the placed and carried lights. While such an action runs, `Scene` re-renders on every animation frame (`lightInMotion`), so the light moves with the object.
- `Scene` positions each lit lantern or unmuted campfire speaker's pool 14 px above its ground point or 60 px above the actor when carried. Campfire uses `campfireLightStrength(loudnessOf(sound))` from `src/domain/daylight.ts` (0 when silent, up to `CAMPFIRE_MAX_LIGHT` 2 at full loudness; a carried or moving campfire uses `Actor.carryingLoudness`, which is 0 when its owner is blocked) and orange `#ff9f4a`. Lanterns use their stored brightness and gold `#ffd27a`. `normalizeLanternBrightness()` rounds to tenths and clamps to 0.1–3. Layouts omit the default of 1.
- `DaylightLayer` uses an SVG above the scene and below the action buttons. `lightPool()` scales the base radii of 124 and 86 px by the square root of strength, clears the tint by `min(1, 0.92 × sqrt(strength)) × lanternGlow` at the centre and caps the warm opacity at 0.6 after scaling `0.32 × min(strength, 2) × lanternGlow`. Each strength and colour pair shares its radial gradients.
- `coverArea()` snaps the covered area to a 256 px grid around the camera and sizes it for the view at the current zoom (tracked in 0.05 steps), so the memoized layer redraws only when the camera crosses a grid line, the zoom step changes or the light changes. In plain daylight the layer renders nothing.
- Scenario
  - Input — The test garden at night with a held lantern.
  - Steps — Adjust brightness to 200%, release the slider, place the lantern and switch it off.
  - Result — The pool widens when applied, stays with the lantern when placed and disappears when switched off.
- Sun and moon — `Daylight.minutes` carries the whole minute the light was computed for (`Game` re-renders when it changes). `skyBodyAt()` in `src/domain/daylight.ts` picks the sun between `SUNRISE` (06:00) and `SUNSET` (18:30) and the moon otherwise, with `progress` along the arc; there is no fade. `skyArcPoint(body, rise, set, arc)` places it in world pixels from the field's left corner (`place({x: 0, y: GARDEN_SIZE})`) and right corner (`place({x: GARDEN_SIZE, y: 0})`) and a `SkyArc` given as shares of the half width `a`: the ellipse is centred `drop·a` below the corners' line with half width `(1 − inset)·a` and a top `height·a` above the line. `DEFAULT_SKY_ARC` is `{ inset: 0.2, drop: 0.05, height: 0.7 }` (tuned by the user with temporary test garden sliders on 2026-12-15, since removed). `Scene` draws `SkyBodyView` (`src/game/Daylight.tsx`, a 34 px world-size disc with a glow: a smiling sun, orange below height 0.3, or a pale moon with two craters) inside the camera container before `Ground` with `zIndex: -1`, because on the web a positioned view would otherwise paint over the field's unpositioned SVG; the field therefore hides it while it rises and sets. A `Clearing` at the same point clears the night tint, clipped (`ClipPath`) to `FIELD_SKY`, the area above the field's two upper edges, so the hidden part does not brighten the ground.
- Spec: [Time Of Day](../../specs/app/10-garden.md#time-of-day). All scenarios: [Time Of Day](../../testing/test-cases/app/10-garden.md#time-of-day). Architecture: [Scene](#scene).

```mermaid
flowchart LR
    Panel[Host selects time] --> Socket[Room socket updateSettings]
    Socket --> Server[Server validates and anchors running time]
    Server --> Update[roomUpdated to all players]
    Update --> Game[Game resolves room minutes]
    Game --> Light[Daylight layer]
```
