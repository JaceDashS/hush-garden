# Glossary

## Garden
- Definition: The 24 by 24 tile play area drawn in quarter view.
- Code: `GARDEN_SIZE`, `src/domain/world.ts`
- Avoid: "map", "room", "world" in documents and UI text.

## Private Garden
- Definition: The garden kept on the device. Works offline; the player edits it freely.
- Code: `MyGarden`, `src/domain/garden.ts`, `src/storage.ts`; mode `"mine"` in `src/screens/Game.tsx`
- UI text: 내 정원

## Public Garden
- Definition: The one garden shared by everyone, owned by the server. Needs location consent to enter.
- Code: mode `"public"`, `HushClient.enter()`, `GardenSocket`
- UI text: 모두의 정원

## Speaker
- Definition: A placed sound source: a position, a name and one sound. Its sound is either the synthesiser or a nature source; a nature source is drawn as its own object instead of a cabinet.
- Code: `Speaker`, `SpeakerSound`, `SynthSound` in `src/domain/sound.ts`

## Parachute Spawn
- Definition: How a character enters a garden: it drifts down from the sky under a parachute and lands before it can move. Players who join later parachute in on others' screens.
- Code: `parachuteAt()`, `PARACHUTE_MS` in `src/domain/spawn.ts`; `spawn()` in `src/screens/Game.tsx`; `ParachuteArt` in `src/game/Scene.tsx`
- Avoid: "respawn" (it happens on entry, not after being knocked down)

## Room Relay
- Definition: The room server forwarding a game message between two room members whose direct WebRTC link is not open.
- Code: `MeshPeerManager.receiveRelay()`, `RoomSocket.relay()`, room socket message `relay`
- Avoid: "TURN" (a TURN server is a different, network-level relay that this app does not use)

## Tackle
- Definition: A feet-first slide, like a football slide tackle, started while sprinting. In a room with tackling enabled, a player hit by the slide falls and is stunned.
- Code: `startTackle()` in `src/screens/Game.tsx`, `tackleTarget()`, `slidePose()` and `tackleDust()` in `src/domain/tackle.ts`
- Avoid: "dive" for new text (the tackle is a slide, not a head-first dive)
- UI text: 태클

## Nature Source
- Definition: One of the ten recorded sounds a speaker can play instead of the synthesiser (rain, stream, waterfall, reeds, airplane, campfire, waves, cafe, train, heartbeat). Its recording takes the place of the noise and has its own volume; it has oscillators and an equalizer like the synthesiser, and its own garden object.
- Code: `NATURE_SOURCES`, `NatureSound`, `NatureArt`, `NATURE_TINT`, `withSource()`
- Avoid: "nature speaker" in code (use source); "ambience" (too broad)

## Recording Gain
- Definition: The level trim in dB the audio engine applies to one nature recording, set by ear in the development-only sound tuning screen.
- Code: `RECORDING_GAIN_DB`, `setRecordingGains()`, `limitBoost()`, `setBoostLimit()`, `highPass()`, `lowPass()`, `RECORDING_HIGH_PASS_HZ`, `RECORDING_LOW_PASS_HZ`, `SoundTuning`
- Avoid: "volume" (the speaker's own setting)

## Test Garden
- Definition: A garden that exists only in development builds, with its own stored speakers and developer options. In web builds, tabs sharing a browser profile and origin share character presence and tackles.
- Code: `TEST_GARDEN`, mode `test`, `loadTestGarden()`, `developer` in `Game`
- Avoid: "dev mode" (it is a garden, not a mode of the app)

## Notice
- Definition: A title published on the platform for this app or all apps, shown as a toast from the top once per app run.
- Code: `Notice`, `fetchNotices()`, `showNotices()`
- Avoid: "message" (the app's own short messages)

## Toast
- Definition: The one way the app tells the player something: a strip that slides down from the top. It shows platform notices (labelled) and the app's short messages; the connection-lost message stays until the connection is back.
- Code: `Toast`, `showToast()`, `showMessage()`, `dismissToast()` in `src/toasts.ts` and `src/components/Toast.tsx`
- Avoid: "alert" (there is no alert dialog), "banner"

## Sound Patch
- Definition: The download of all nature recordings onto the device after entering a garden, once the player agreed (asked while files are missing, unless they agreed before or chose not to be asked). Nature sources can be chosen and heard only once it is complete.
- Code: `runPatch()`, `startPatch()`, `usePatchState()`, `PatchState`, `SoundStore`; files at `/hush-garden/sounds/` of the platform API
- Avoid: "update" (the app itself does not change), "asset download"

## Layer
- Definition: One random section of a recording chunk played with fades; a chain of crossfading layers makes a nature recording without audible repetition.
- Code: `Layer`, `nextLayers()`, `layerGain()` in `src/audio/bed.ts`; `NaturePlayer`

## Recording
- Definition: One of the recordings a nature source can play, chosen in the Sound tab like a noise colour; identified by its Freesound sound id. The heartbeat has one recording played beat by beat at a tempo.
- Code: `RECORDINGS`, `Recording`, `NatureSound.recording`, `recordingOf()`; tempo: `NatureSound.tempo`, `TEMPO`
- Avoid: "variant", "track"

## Source Look
- Definition: How a speaker is drawn: its noise colour for the synthesiser, or its nature source.
- Code: `SourceLook`, `lookOf()`, `SourceArt`

## Voice
- Definition: The audio nodes that play one speaker while the listener is near it.
- Code: `Voice` in `src/audio/engine.ts`

## Limiter
- Definition: The soft curve on the final output that leaves quiet sound unchanged and bends peaks below full scale instead of cutting them.
- Code: `softClip()`, `limiterCurve()` in `src/audio/limiter.ts`
- Avoid: "compressor" (there is no compressor node; the limiter is a wave shaper)

## Menu
- Definition: The card opened by the three-line button at the top right or by Escape. It has three sections: Settings (sound, controls, language, name, character), Garden (account, presets, leaving) and About (platform links, feedback, developer options).
- Code: `MenuCard`, `MenuTabs`, `MenuIcon`, `Panel` value `"menu"`
- Avoid: "settings" for the whole card (Settings is one section of the menu)

## Sound Button
- Definition: The loudspeaker icon left of the menu button. Below 820 px, the first press extends its capsule downward to show vertical master volume; further presses toggle sound and outside presses close it. On wide screens, hovering shows horizontal master volume. The M key also toggles sound.
- Code: `SoundButton`, `SOUND_KEY_CODE`, `SpeakerIcon`
- Avoid: "speaker button" (that is the make or discard button for speakers in the garden), "mute" in code (it pauses the audio like sound off)

## Reach
- Definition: How far a speaker is heard, in tiles. It follows from the volume of its loudest part, noise or recording or an oscillator (2 tiles when silent up to 11 at full volume); there is no setting for it.
- Code: `reachOf()`, `loudnessOf()`, `REACH`, `loudnessAt()`

## Part Volume
- Definition: The volume of one part of a speaker: its noise (synthesiser), its recording (nature source) or one oscillator. A speaker has no overall volume.
- Code: `noise.level`, `NatureSound.level`, `Oscillator.level`, `baseLevel()`
- Avoid: "speaker volume" (removed); "master volume" means the listener's own output volume, not a speaker's
- Avoid: "radius", "range" for a speaker (the former radius setting no longer exists).

## Sound Shadow
- Definition: The soft round shadow a speaker casts on the ground in its noise colour, darker when louder and fading out at its reach.
- Code: `SoundShadow`, `shadowStrength()`, `shadowSize()`; ring timing `nextRippleInterval()`

## Oscillator
- Definition: One synthesised tone of a speaker: a wave, a frequency and a level. A speaker has at most two, shown as the panels OSC A and OSC B.
- Code: `Oscillator`, `MAX_OSCILLATORS`, `OscillatorPanel`
- Avoid: "bass", "drone" (the low end is an oscillator now).

## Preset
- Definition: A saved speaker layout with sounds. Built-in presets ship with the app; own presets are saved by the player.
- Code: `Preset`, `BUILT_IN_PRESETS`, `savePreset()`

## Speaker Preset
- Definition: One speaker sound saved by name (at most five), loaded into, saved from and renamed in the Presets tab of the speaker controls. Kept on the account when signed in, on the device otherwise.
- Code: `SpeakerPreset`, `upsertSpeakerPreset()`, `presetNameTaken()` in `src/domain/speakerPresets.ts`; `PresetRow` in `src/components/SpeakerEditor.tsx`
- Avoid: "preset" alone when the layout preset could be meant.

## Place
- Definition: The city-level name shown above a character in the public garden, such as `Seoul, South Korea`.
- Code: `Entry.place`, `RemotePlayer.place`
- Avoid: "location" for the shown text; location means the device position used to find it.

## Ticket
- Definition: The one-use value from entering the public garden that opens the garden socket.
- Code: `Entry.ticket`, `socketUrl()`

## Chat Cue
- Definition: The brief change in the listener's sound when someone nearby chats. Modes: tone (default), dip, off.
- Code: `Cue`, `CueMode`, `cueFor()`, `GardenAudio.cue()`

## Guest
- Definition: A visitor in the public garden without a login. Can walk and listen but not chat.
- Code: `Entry.user === null`

## Character
- Definition: The animal the player walks as. One of ten kinds, each with a walking animation.
- Code: `CharacterKind`, `CHARACTER_KINDS`, `Character`

## Character Name
- Definition: The name shown above a character. Chosen by the player; staff-like names are refused.
- Code: `Settings.name`, `Entry.name`, `checkName()`
- Avoid: "nickname", "username" (the account name is a different thing).

## Pose
- Definition: Where a character's feet, arms, body and ears sit in one picture: standing, a walking frame, or arms up while holding.
- Code: `Pose`, `poseFor()`

## Equalizer
- Definition: The single curve of a speaker made of three points; each point is a bell, low cut, low boost, high boost or high cut with its own Q. It replaces the earlier separate EQ and filters.
- Code: `Equalizer`, `equalizerResponse()`, `EqGraph`

## Band
- Definition: One of the three points of the equalizer, shown as a numbered point on the graph.
- Code: `EqBand`, `BandType`, `moveBand()`, `setBandType()`

## Spectrum Analyser
- Definition: The live picture of how loud each frequency is, drawn behind the equalizer curve.
- Code: `GardenAudio.spectrum()`

## Holding
- Definition: Having one speaker, chair or decoration in the character's hands, overhead. An item can be lifted or made into the hands, then put down or discarded. Editing a speaker or structure requires holding it.
- Code: `carryId`, `lift()`, `putDown()`, `CARRY`; `carriedStructure`, `liftStructure()`, `putDownStructure()` for chairs and decorations
- UI text: 들기, 내려놓기, 편집
- Avoid: "edit mode", "select" (they no longer exist).

## Action
- Definition: A short animation of a character handling a speaker: making, discarding or lifting. Making and discarding are different for every character.
- Code: `ActionName`, `actionAt()`, `Keyframe`

## Stance
- Definition: How a character's whole body is displaced during an action: hop, shift, lean and squash, on top of its pose.
- Code: `Stance`, `NEUTRAL`

## Prop
- Definition: What a character handles during an action and how it looks at that moment: usually the speaker, sometimes an egg, a ball of yarn or a leaf.
- Code: `PropState`, `PropForm`, `PropView`

## Marker
- Definition: A pressable button placed in the garden beside a speaker, a structure or the character. Only the nearest structure shows its actions, as one row of bubbles.
- Code: `Marker` in `src/game/Scene.tsx`

## Bubble Menu
- Definition: A set of choices drawn as separate rounded bubbles that pop out of their anchor one after another, with no panel behind them. Build structure, Emotes and nearby structure actions use it.
- Code: `BubbleMenu` in `src/components/BubbleMenu.tsx`, `bubbleWindow()` in `src/domain/bubbles.ts`
- Avoid: "picker panel", "dropdown card" (there is no panel)

## Native Google Challenge
- Definition: A single-use nonce returned by the platform before Android Google account selection, bound to the subsequent ID token exchange. This is distinct from the garden socket ticket.
- Code: HushClient.nativeGoogleChallenge, signInWithNativeGoogle.
- Design: [Account Login](design/app/20-account-login.md).

## Feedback Composer

An in app writing dialog that posts a public comment with the canonical product identity. Opening it keeps the current app screen in place.

## Flick
- Definition: Releasing the joystick at or beyond 95% of its radius within 250 ms of a fast outward push. The push starts at or beyond the player's tackle start distance, which ranges from 0% to 200% of the radius and defaults to 120%, past the drawn edge. A flick starts a slide tackle in the release direction.
- Code: `trackStick()`, `flickDirection()`, `FLICK_MS` in `src/domain/world.ts`; `onFlick` in `src/game/Scene.tsx`
- Avoid: "swipe" (a swipe does not need the joystick)

## Player Block
- A signed-in participant's personal block. Either active direction applies grayscale, mute and tackle immunity in both views.
- Code — `RoomBlocks`, `RoomSocket.setBlock()`, `PlayerInfo`.

## Default Room
- Definition: The one room the server keeps open at all times, even empty. A normal mesh room without a host; signed-in members edit its speakers.
- Code: `permanent` on `PublicRoomSummary`, `roomTitle()`, `canEditRoomSpeakers()` in `src/api/types.ts`; server `DEFAULT_ROOM_ID`
- UI text: 기본 정원 / Default Garden
- Avoid: "public garden" (that is the separate server-owned garden)

## My Room
- Definition: One saved P2P room per signed-in account. Its layout, settings, invite code, ban list, and edit approvals are saved to the account when the owner leaves (or on graceful server shutdown while the owner is inside) and restored when the owner opens it again.
- Code: `SavedRoomSummary`, `RoomDetail.saved`, `HushClient.getMyRoom()`, `HushClient.openMyRoom()`, `HushClient.deleteMyRoom()`, `RoomLobby`, `RoomPanel`
- UI text: 내 정원 / My garden / マイガーデン / 我的花园; create: 내 정원 만들기 / Create my garden
- Avoid: "permanent room" (that is the Default Room). Note the home screen's offline garden is labelled "내 정원 (혼자, 오프라인)" / "My garden (alone, offline)"; that is the Private Garden, not this saved room

## Emote

- A fixed reaction icon that appears briefly above a character.
- Code — `Emote`, `EMOTE_ICONS` and `Game.showEmote()`.
- [Emote Overlays](design/app/10-garden.md#emote-overlays).

## Placed Structure

- A movable garden object placed through Build. Speaker builds a tunable audio source and Structures builds a random chair, planter or garden lantern. Chairs seat one player, planters can be watered and garden lanterns can be switched on or off and adjusted from 10% to 300% brightness. Players who may edit a structure can lift it and put it down elsewhere.
- UI text — 물 주기 / Water, 불 켜기 / Turn on, 불 끄기 / Turn off.
- Code — `Speaker`, `Chair`, `Decoration`, `BuildMenu`, `Game` and `Scene`.
- [Building Structures](design/app/10-garden.md#building-structures).

## Time Of Day
- Definition — The garden's light, from clear day through warm dawn and dusk to dark night. A private or test garden follows the device clock. Room time follows the host's clock, runs from a host-selected time or stays fixed. Lit lanterns and campfire speakers light their surroundings as it darkens.
- Code — `daylightAt()`, `roomMinutesOfDay()`, `RoomTime`, `DaylightLayer`, `hostTimeZone`.
- [Time Of Day](design/app/10-garden.md#time-of-day)
