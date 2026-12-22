# Garden Scenarios

- Design: [Garden Design](../../../design/app/10-garden.md)

Automated tests: `tests/domain.test.ts` and `tests/client.test.ts` (`npm test`). "Browser check" means a manual run of the web build on 2026-11-11 against a local API.

## Chat Enter With An IME

- Input: a chat message typed with a Korean IME in a PC browser, the last syllable still composing.
- Steps: Press Enter once. Repeat with a browser that sends another plain Enter after the commit, then send a message typed without an IME.
- Result: Each message is sent exactly once and the field clears; the first Enter is not lost and the extra Enter does not send a duplicate.
- Browser check 2026-12-04 in the local Test Garden with synthetic events: a composing Enter (key code Process) followed by `compositionend`, the same followed by a plain Enter, and a plain Enter each added one chat line.

## Parachute Spawn

- Input: a player entering Test Garden, then a second tab entering while the first is already inside.
- Steps: Enter in the first tab and hold an arrow key right away; enter in the second tab after a few seconds and watch from the first.
- Result: The first character drifts down under a parachute and starts moving only after landing at about 1.4 s; the canopy folds by 1.8 s and the name label fades in. The second player parachutes in on the first tab, while the first player is already standing on the second tab.
- Test: "a spawning character drifts down under a parachute, lands and folds it" covers the fall, landing and fold timing.

## Sprint Tackle Controls

- Input: a player in the private garden with stamina available.
- Steps: Press Z while standing or walking, then press Z while sprinting with Shift and a direction.
- Result: The slide runs once for the sprinting Z press. Neither walking nor standing triggers it. No Run button is shown.

## Slide Tackle Animation

- Input: a sprinting character facing right, then the same character facing left.
- Steps: Tackle with Z and watch the slide; look at it from a second Test Garden tab as well.
- Result: The body leans back with the feet leading instead of falling head first, a dust trail rises behind the feet and stays behind as the character slides, a cloud rises in front of the feet when the slide stops, and the body stands up as it ends. Everything is mirrored when facing left, the dust is gone 700 ms after the start, and the other tab shows the same slide.
- Test: "a slide tackle leans back feet first and stands up when the slide ends" and "a slide tackle trails dust behind the feet that settles before the effect ends" cover the pose and dust timing.

## Sprint Tackle Contact

- Input: a runner and two other players in a room that allows tackling, with the closest player ahead and carrying a speaker.
- Steps: Sprint toward the player and tackle, then try to move as the player who was hit.
- Result: The player falls and drops the speaker, cannot move for 1.2 seconds, and can move after the stun. The slide hits only one player and the hammer button stays hidden.
- Test: "a tackle hits the closest player in front of its path" covers target selection.

## Tackle Audio

- Input — An unmuted player with enough stamina, a nearby observer and a target.
- Steps — Tackle once without contact and then tackle the target. Repeat with game audio paused, with the observer out of range and with the attacker blocked.
- Result — A miss has only the slide sound. A hit adds one impact sound. Nearby observers hear the effects from the correct side. Paused audio, out-of-range events and events from blocked players stay silent.
- Browser verification on 2026-12-11 recorded one 250 ms buffer on a solo slide, a slide buffer for a nearby peer, and one impact oscillator on a validated hit. Standing, out-of-range, paused and blocked cases started no effect nodes.
- [Sprint Tackles Design](../../../design/app/10-garden.md#sprint-tackles).

## Sprint Tackle Stamina Cost

- Input: a character with 80 stamina at tackle start, then another with 20.
- Steps: Start one tackle with each character and let both miss.
- Result: The first drops to 50. The second drops to zero and is exhausted. Both use the regular recovery delay.
- Test: "a tackle spends 30 stamina at once and can exhaust the runner".

## Test Garden Peers Across Tabs

- Input: two web development tabs under the same browser profile and origin.
- Steps: Enter Test Garden in both tabs, move in one and watch from the other. Sprint and tackle the other character, then close one tab.
- Result: Both players appear with distinct tab identifiers and see the movement and knockdown. The player who was hit is stunned and recovers. The closed tab's player disappears.

## Test Garden Chat And Browser Notifications

- Input: Two nearby players in Test Garden tabs sharing a browser profile, with notification preference enabled and browser permission granted.
- Steps: Pause the receiver's garden sound, focus the sender's tab and send a message. Focus the receiver and reply. Turn notifications off and send another message to the unfocused receiver.
- Result: Both players see the messages in their chat logs without signing in. The recipient gets a browser notification even with garden sound paused or the receiving tab focused. No notification is sent to the sender or to a recipient who has turned notifications off.
- With browser permission blocked, settings show the reason. Incoming chat still reaches the log, shows an in-game toast and marks the receiving tab's title with notifications enabled. The dot clears when the player interacts with the tab.

### Background Room Chat

- Input — A browser or installed desktop receiver in an online room, with notifications enabled and garden sound paused.
- Steps — Focus another window and send nearby chat from another client. Try with the receiver focused, with notifications off, and with the receiver's own chat.
- Result — The background receiver logs the incoming chat and requests one notification. A failed request shows the message in a toast and marks the background title until focus returns. Normal focused chat, disabled notifications and the receiver's own chat do not request OS notifications.
- Test — `tests/domain.test.ts` → nearby chat notification preference applies to received messages in background windows.
- The loopback room check used a paused receiver with denied browser permission. A simulated background window showed the incoming message and a title dot. Focus cleared the dot. Switching notifications off preserved the chat log without showing the toast or dot for the next message.

### System Notification Test

- Input — A browser with site permission, or an installed Windows desktop app.
- Steps — Open Settings, turn on chat notifications and choose Test notification. Check the OS notification center for Hush Garden or the browser sender. Verify the Windows desktop version using the NSIS installation and its Start shortcut. In a macOS browser, use the same test with browser and system notifications enabled.
- Result — Settings reports whether the browser or desktop bridge accepted the request. A successful OS delivery contains the test message. If the system suppresses banners, check notification center separately.

## Room Messages Without A Direct Link

- Design: [Room Message Delivery](../../design/app/10-garden.md#room-message-delivery)
- Input: A room with a signed-in browser host and a second signed-in member whose WebRTC link never opens (no RTCPeerConnection, as on a blocked network).
- Steps: The member joins. Each side sends `helloPos`, then the member moves and chats near the host. The host replies in chat. Then a guest relays chat, an unknown type and an oversized frame, and one member sends 50 relays in one second.
- Result: Both see each other's position and chat through `relay` frames; the host's chat log shows the member's message and the member receives the host's. The guest chat, unknown type and oversized frame reach no one. Only 40 relays in that second are delivered.
- Test: `tests/client.test.ts` → "room peers without a direct link exchange game messages through the server relay"; platform `services/api/scripts/test-hush-garden-rooms.ts` → "Game message relay". Checked with a local api and a scripted member on 2026-12-04.

## Unordered Move Channel Scenarios

- Design: [Room Message Delivery](../../design/app/10-garden.md#room-message-delivery)

### Moves Take The Unordered Channel
- Input: two members on this version with a direct link.
- Steps: the links open, each announces the move channel, one member walks, chats and tackles.
- Result: moves arrive on the unordered channel; chat, emotes and tackles on the reliable one.
- Test: `tests/moveChannel.test.ts` → "moves use the move channel only for a peer that announced it"

### Late Position Is Dropped
- Input: positions numbered 10 to 13 arriving out of order over the move channel, the reliable channel and the relay.
- Steps: the receiver compares each number with the newest one taken.
- Result: only newer positions are applied; unnumbered ones from an earlier version are always applied.
- Test: `tests/moveChannel.test.ts` → "a position older than the newest one is dropped whichever way it came"

### Lost Final Position Is Repeated
- Input: a member walks two steps and stops, and the last packet on the move channel is lost.
- Steps: 150 ms pass without a further move.
- Result: the final position arrives once on the reliable channel.
- Test: `tests/moveChannel.test.ts` → "the last position is repeated reliably after the movement stops"

### Member On An Earlier Version
- Input: one member on this version, one on an earlier version.
- Steps: they connect directly and both walk.
- Result: the earlier version keeps one channel and receives and sends moves on it; neither side loses movement.
- Test: `tests/moveChannel.test.ts` → "moves use the move channel only for a peer that announced it" (the part before the announcement)

### Move Channel Not Open
- Input: a member who announced the move channel while it is still opening or already closed.
- Steps: a move is sent.
- Result: it goes over the reliable channel, or over the relay when that is closed too.
- Test: `tests/moveChannel.test.ts` → "moves stay on the reliable channel while the move channel is opening or closed, then on the relay"

## Default Room Scenarios

- Design: [Default Room](../../../design/app/10-garden.md#default-room)

### Default Room Name And Edit Rule
- Input — `roomHello` for the default room and various speaker access settings.
- Steps — Parse the room, translate its title to Korean, and evaluate access for host, approved guest and signed-in participants.
- Result — The default room is 기본 정원 and the access lookup follows the current room setting.
- Test: `tests/client.test.ts` → Default room parsing and speaker access.

### Default Room Survives An Empty Moment
- Input: two members in the default room, one moves a speaker, both leave.
- Steps: ten minutes pass; another player lists rooms and joins.
- Result — The room is listed first with 0 players and the speaker is where it was left. When a signed-in account joins, it becomes host.
- Test: platform `services/api/scripts/test-hush-garden-rooms.ts` → Default-room host election.

## Walk Up
- Input: position (10, 10), Up held for 0.1 s.
- Steps: `keysToInput()` → `step()`.
- Result: screen y decreases, screen x unchanged.
- Test: `domain.test.ts` → "moves up the screen when up is pressed". Browser check: arrow keys and WASD moved the character.

## Same Screen Speed In Every Direction
- Input: position (10, 10), speed 5 tiles per second, Up, Right or Down and Left held for 0.1 s.
- Steps: `keysToInput()` → `step()` → `toScreen()` on the start and end.
- Result: each direction moves the same 25.5 px on screen; sideways speed is unchanged and up or down crosses twice as many tiles as before.
- Test: "moves as many screen pixels up as sideways in the same time".

## Stay Inside The Garden
- Input: D held for 40 seconds from (10, 10).
- Result: the position stays within the garden.
- Test: "moves right on screen when D is pressed and stays inside the garden".

## Joystick
- Input: a drag of 2 px; a drag of 300 px with a 50 px stick.
- Result: no movement inside the dead zone; full speed, never more, at the edge.
- Test: "stands still without input and inside the joystick dead zone", "joystick input never exceeds full speed".

## Joystick Walk And Run Stages
- Input: a 100 px stick pulled 5, 30, 32.5, 65 and 70 px.
- Steps: `stickStage()` and `joystickToInput()`.
- Result: idle, walk, walk at half speed, full walking speed at the ring, run beyond it; while running the knob and ring turn mint and stamina drains.
- Test: "a short pull walks and a long pull runs".

## Joystick Flick Tackle
- Design: [Sprint Tackles](../../../design/app/10-garden.md#sprint-tackles)

### Outward Push

- Input — A joystick with a 100 px radius, held in the run zone with the tackle start distance set to 65%.
- Steps — Push from 70 to 95 px in 50 ms and release. Repeat after holding at 100 px, moving to 105 px and pushing to 125 px in 40 ms. Repeat from 85 to 105 px in 40 ms with the final movement recorded only on release.
- Result — Each release tackles in its direction and spends 30 stamina if available.
- Test — `tests/domain.test.ts`, "a recent outward push tackles only from the run ring or beyond".

### Push From The Center

- Input — A centered joystick with a 100 px radius and the default 120% tackle start distance.
- Steps — Push straight from 0 to 100 px in 30 ms and release at the edge.
- Result — The slide icon stays hidden and the release only stops movement.
- Test: `tests/domain.test.ts`, "a quick push from the center to the edge does not tackle".

### Run Ring Boundary

- Input — A joystick with a 100 px radius and the tackle start distance set to 65%.
- Steps — Push from 60, 64, or 65 px to 95 px in 30 ms and release. Separately, drag from 40 to 90 to 95 px before releasing.
- Result — Only the push starting at 65 px tackles. The other pushes start inside the ring or gain too little once past it.
- Test — `tests/domain.test.ts`, "tackle requires the outward push to start at or beyond the run ring" and "a recent outward push tackles only from the run ring or beyond".

### Default Start Boundary

- Input — A joystick with a 100 px radius and the default 120% tackle start distance.
- Steps — Push from 115 to 140 px in 50 ms and release. Repeat from 120 to 140 px in 50 ms.
- Result — Only the push starting at 120 px tackles.
- Test: `tests/domain.test.ts`, "the default tackle starts at one hundred twenty percent of the radius".

### Tackle Start Setting

- Input — A joystick with a 100 px radius and stored settings with a missing, invalid, out-of-range or saved 65% tackle start distance.
- Steps — Load settings and check the default, limits and 5% steps. In Settings > Controls, set Tackle start distance to 0% and release after a 0 to 100 px push in 30 ms. At 75%, try starting just inside the threshold and at the threshold. At 200%, try pushes from 195 to 230 px in 50 ms, 200 to 210 px in 20 ms, and 200 to 220 or 230 px in 50 ms. Reopen the app to check that the setting is retained.
- Result — Missing or invalid values load as 120% and a saved 65% loads as 65%. Numeric values snap to the nearest allowed step from 0% to 200%. Accessibility increment and decrement move 5 percentage points. At 0%, the slide icon appears for the center push and releasing tackles. At 75%, starting at the threshold and pushing far enough qualifies. At 200%, the pushes from 200 to 220 or 230 px qualify. The slider selection stays saved on the device.
- Test: `tests/client.test.ts`, "tackle start settings default, clamp, and snap to five percent steps" covers normalization. `tests/domain.test.ts`, "the configured tackle start distance controls which outward pushes qualify" covers gesture thresholds.

### Steering And Slow Pushes

- Input — A joystick held at full pull to the right for one second with the tackle start distance set to 65%.
- Steps — Turn sharply without pushing farther, then release. Separately, push slowly to the edge, make a small fast adjustment near it, or push quickly but stop just short of 95%.
- Result — None of these releases tackles. At exactly 95% reach, 20% gain and four radii per second a release tackles.
- Test — `tests/domain.test.ts`, "steering a held run without increasing the pull never tackles" and "tackle requires outer reach, radial gain and radial speed on the same push".

### Release Timing

- Input — A qualifying outward push with the tackle start distance set to 65%.
- Steps — Release at the same position after 250 ms, and repeat after 251 ms.
- Result — The release after 250 ms tackles. The later release only stops movement.
- Test — `tests/domain.test.ts`, "only a push within the rolling flick window counts".

### Ordinary Stops

- Input — A held run with a steady stick or small jitter, a walk, or a run where the stick moves inward before release, with the tackle start distance set to 65%.
- Steps — Release after holding steady or walking. Repeat while easing back toward the center, both inside and outside the run zone. Repeat while turning and moving inward, and after pushing outward and then backing off.
- Result — Movement stops without a tackle.
- Test — `tests/domain.test.ts`, "holding, returning toward the center, and releasing while walking do not tackle".

### End Events

- Input — A qualifying flick on touch or mouse with the default 120% tackle start distance.
- Steps — Cancel the touch or blur the window during the mouse drag. In a separate mouse attempt, release outside the scene.
- Result — The cancellations stop movement. The mouse release is handled by the window listener and can tackle.

### Tackle Ready Indicator

- Input — A player with stamina using a finger or a mouse in the garden at the default 120% tackle start distance, and an exhausted player for a repeat attempt.
- Steps — Start past the drawn edge at 120% of the radius and flick outward at least another 20% of the radius. In separate attempts, release immediately, hold still until the gesture expires, return to the walk zone, or cancel the drag. Repeat the flick with an exhausted player.
- Result — A large slide icon (`joystick-tackle-ready`) appears centered in the base, clear of the knob. The neutral base, dashed mint run ring and mint knob keep their colors. The icon disappears on expiry or loss of qualifying reach, even while still running. Release removes the joystick and tackles only if the gesture still qualifies. Cancelling removes the joystick, and an exhausted player gets neither the icon nor a tackle.

## Louder When Closer
- Input: a point with reach 8 heard from 0, 2, 6, 8 and 20 tiles.
- Result: 1 at the point, falling with distance, 0 at 8 and beyond.
- Test: "a speaker is loudest next to it and silent at its radius". Browser check: the audible speaker count dropped from 3 to 2 after walking away.

## Louder Reaches Farther
- Input: speakers whose only part is noise at volume 0, 0.3, 0.4, 0.5, 0.9 and 1; a listener 9 tiles away; a silent speaker at the listener's position; a speaker with noise at 0.2 and an oscillator at 0.9.
- Steps: `loudnessOf()` → the loudest part; `reachOf()` → `2 + 9 × loudness`; `loudnessAt()` → loudness times the distance share.
- Result: reach 2 tiles at volume 0 and 11 at volume 1; the noise 0.2 plus oscillator 0.9 speaker reaches 10.1 tiles; the full-volume speaker is heard at 9 tiles and the 0.4 one is not; a silent speaker is never counted as heard.
- Test: "a louder speaker is heard farther away and a silent one is not heard", "the loudest part decides the reach, and older sounds keep how they sounded". Browser check 2026-11-14: a new speaker's editor showed "reaches 8.3 tiles" with noise volume 70%.

## Two Speakers Blend
- Input: listener between two speakers in range and one out of range.
- Result: both in-range speakers have gain; the third is silent.
- Test: "two speakers in range are both heard".

## Mix Does Not Exceed One Speaker
- Input: three speakers with noise at full volume at the listener's position; one quiet speaker alone.
- Result: total power at most one full speaker; the quiet speaker alone is not turned up (its distance gain stays 1).
- Test: "overlapping speakers never exceed one full speaker".

## Speaker On The Right Sounds Right
- Input: a speaker to the right on screen, in stereo and switched to mono.
- Result: positive balance in stereo; `pan === 0` with unchanged distance gain in mono, and `mono` is preserved across source switches.
- Test: "a speaker to the right on screen pans right", "a mono speaker keeps distance gain, disables panning, and preserves its mode across sources".

## Oscillator Heard In Both Ears
- Input: a speaker with only a 55 Hz sine oscillator (level 0.6) three tiles up and to the right of the listener, and the same speaker on the listener's tile.
- Steps: render the real `GardenAudio` graph in headless Chrome (`OfflineAudioContext`) and measure each channel.
- Result: on the listener's tile left and right are equal; to the side the far ear is about 6 dB down (it was 16 dB down at the edge of reach with the old ±0.8 balance). At the edge of reach the balance stops at `MAX_PAN`, about 8 dB.
- Test: "a speaker far to the side still reaches the far ear" (`tests/domain.test.ts`). Browser render check 2026-12-10 in headless Chrome; not yet checked on Android.

## Sound Values Are Clamped
- Input: noise volume 2, a stored radius, an unknown noise colour, five oscillators, high cut below low cut; and `null`.
- Result: values inside their ranges (noise volume 1), no radius and no overall volume, two oscillators, high cut at least the low cut; `null` gives the default sound.
- Test: "sound values are clamped and broken input falls back to defaults".

## Default Low End
- Input: the default sound; a sound with an explicit empty oscillator list.
- Result: one oscillator, a sine at or below 80 Hz with a level above zero, and no bass field; the empty list stays empty.
- Test: "the default sound gets its low end from oscillator A and holds at most two oscillators".

## Stored Bass Drone
- Input: a stored sound with `bass: {frequency: 60, level: 0.3}` and two oscillators; a drone at level 0; a drone at level 1.
- Steps: `normalizeSound()` turns the drone into a sine oscillator at `level × 0.5 / 0.3` in front and keeps two.
- Result: sine 60 Hz at level 0.5 followed by the first stored oscillator; no oscillator for level 0; level capped at 1; normalising the result again changes nothing.
- Test: "a stored bass drone becomes a sine oscillator of the same loudness". Browser check 2026-11-12: the speakers seeded on the local server with a drone were served with one oscillator each.

## Edit Speakers
- Input: add at (3, 4), put down at (99, -5), rename with spaces, change the noise volume, remove; then add 27 speakers.
- Result: the position is clamped, the name trimmed, the noise volume stored, the list empty after removal; never more than 24.
- Test: "speakers can be added, moved, edited and removed", "a full garden refuses another speaker".

## Presets
- Input: add a speaker, save "Night" twice, apply a built-in preset, apply "Night", delete it, reset.
- Result: one "Night" preset; applying restores its layout; reset equals the first-run garden.
- Test: "user presets are saved, applied, deleted and reset".

## Speaker Preset Editing

- Design: [Speaker Presets](../../../design/app/10-garden.md#speaker-presets)

### Load A Named Preset

- Input — A held speaker named Morning and a saved speaker preset named Rain with a different sound.
- Steps — Open the Presets tab, load Rain, then put down the speaker.
- Result — The speaker editor and the label above the placed speaker show Rain. Its sound matches the preset.
- Browser verification — Load changed the editor name to the saved preset, restored the preset noise setting and showed the same name after Put down.

### Overwrite A Preset With The Current Sound
- Input: presets "Rain" (synth) and "Fire"; the held speaker plays a campfire.
- Steps: Press Save on "Rain"; press Cancel in the popup; press Save again and choose Overwrite. Separately, type "Rain" as a new preset name and press Save.
- Result: The popup asks whether to replace "Rain" with the current sound. Cancel leaves it unchanged; Overwrite gives "Rain" the campfire sound while it keeps its name and place, and "Fire" is unchanged. Saving under the existing name shows the same popup. Checked in Orca's browser 2026-12-15 with a preset "Calm".
- Test: `tests/client.test.ts` → "a preset is renamed and overwritten by its id, and a rename cannot copy another preset's name"

### Rename A Preset
- Input: presets "Rain" and "Fire".
- Steps: Press the pencil on "Fire", type "Night", press Save.
- Result: The second preset is called "Night" and keeps its sound.
- Test: `tests/client.test.ts` → "a preset is renamed and overwritten by its id, and a rename cannot copy another preset's name"

### Rename To A Taken Name
- Input: presets "Rain" and "Night".
- Steps: Rename "Rain" to " Night ".
- Result: The rename is refused with "A preset with that name already exists" and the field stays open.
- Test: `tests/client.test.ts` → "a preset is renamed and overwritten by its id, and a rename cannot copy another preset's name"

### Delete A Preset
- Input: a signed-in player with three presets.
- Steps: Press Delete on the second.
- Result: Two presets remain on every device; a failed request leaves the list and shows the request failure toast.

## Broken Stored Data
- Input: stored garden `"nonsense"`; speakers with an empty id; a preset without an id; settings with wrong types.
- Result: the initial garden; only valid speakers kept; default settings.
- Test: "broken stored gardens fall back to the initial garden", `client.test.ts` → "settings fall back to defaults and keep valid values".

## Chat Cue Depth And Side
- Input: a talker 1 tile away, 9 tiles away and 11 tiles away; a talker on the right and on the left.
- Result: deeper when closer, none beyond 10 tiles; the pan sign matches the side.
- Test: "chat cue is deeper when closer and absent out of range", "chat cue points to the side the talker is on".

## Chat Message Cleaning
- Input: `"  hi\n there  "`, spaces only, a number, 500 characters.
- Result: `"hi there"`, null, null, 200 characters.
- Test: "chat messages are trimmed, limited and never empty".

## Socket Messages Are Validated
- Input: invalid JSON, an unknown type, a chat with a numeric text, a hello with one broken player and one broken speaker.
- Result: dropped, dropped, dropped, and a hello with only the valid player and speaker.
- Test: `client.test.ts` → "server messages are validated and unknown ones are dropped", "socket address uses wss for an https API origin and escapes the ticket".

## Coordinates Are Rounded
- Input: 37.566535 and -126.97796.
- Result: 37.57 and -126.98.
- Test: "coordinates are rounded to about one kilometre before leaving the device".

## Position Of Now On Entering
- Input: the browser remembers a position in another city from an hour ago; the player enters a room.
- Steps: `requestCoordinates()` asks with `maximumAge` 60 s; also a position older than 5 minutes, a failed fix, a refused permission and no answer within the limit.
- Result: the present position is used; in the other cases no coordinates are sent and the place comes from the IP region.
- Test: "entering asks for a fresh position and refuses an old or missing one".

## Noise Loops
- Input: one second of each noise colour from a fixed random source.
- Result: all samples within ±1, none silent; brown noise ends where it starts.
- Test: "noise loops stay within range and brown noise loops without a jump".

## Same Sound Does Not Crackle
- Input: two speakers with the same pink noise sound; the listener stands between them, so both voices are built in the same refresh.
- Steps: each voice starts the shared pink loop at its own random point (`loopOffset()`) → the two noises are unrelated → they add in power, which the mix normalisation expects.
- Result: no clipping and no metallic comb sound. Before the change both voices started at the same sample, summed to about 1.41 and clipped.
- Test: "voices of one noise colour start at different points of the loop". Not yet checked by ear.

## Peaks Are Rounded Off
- Input: two speakers with the same 55 Hz sine oscillator in phase, plus a chat cue, so the mix reaches about 1.4 for a moment.
- Steps: master → makeup ×4 → gain 1/8 → limiter curve → `softClip()` → output clamp.
- Result: output just under 0.85; sound up to 0.6 passes the limiter unchanged; no sample passes 0.891 (-1 dBFS).
- Test: "the limiter leaves quiet sound alone and keeps peaks below one". Not yet checked by ear.

## Louder Output Without Clipping
- Input: master 100% and (a) the default speaker on the listener's tile, (b) the default speaker 2 tiles away, (c) 4 tiles away, (d) brown noise and OSC A at full volume, (e) white noise with a full sine and a full square oscillator, (f) three default speakers one tile away.
- Steps: render the real `GardenAudio` graph in headless Chrome for 3 seconds and measure loudness (BS.1770 K-weighting, ungated) and sample peak.
- Result: (a) -7.4 LUFS, peak -1.4 dBFS; (b) -12.2 LUFS (was -18.1 with makeup ×2 and -24 before any makeup); (c) -18.9 LUFS; (d) -4.6 LUFS; (e) peak exactly -1.0 dBFS at the clamp; (f) -4.5 LUFS. No sample passes -1 dBFS.
- Browser render check 2026-12-10 in headless Chrome; not yet checked on Android.

## Enter The Public Garden As A Guest
- Input: public garden chosen, consent agreed, device location unavailable.
- Result: the garden opens with the place above the character, a visitor count, and a "log in to chat" button instead of the chat box.
- Test: Browser check only (place `Local` against a local API).

## Log In And Chat
- Input: login with an administrator account, a second visitor nearby sends a message, then the player sends one.
- Result: the chat box and the make a speaker button appear; the other visitor's bubble shows with the place `Seoul, South Korea`; both messages are in the server log.
- Test: Browser check only.

## Edit A Public Speaker
- Input: an administrator in the public garden makes a speaker, edits it while holding it, puts it down, lifts it again and discards it.
- Result: the server stores the new speaker with source, noise, oscillators and equalizer only; after discarding, the server list is back to what it was.
- Test: Browser check 2026-11-12 against a local API: four speakers before, five after making, four after discarding; no stored sound had a radius or a bass field. A guest saw no speaker button.

## Ten Characters
- Input: the character list; the values "panda", "dragon" and nothing.
- Result: ten different ids, each with a name; "panda" stays, the others become "bunny".
- Test: `domain.test.ts` → "there are ten characters, each with a name, and unknown ones fall back to the first". Browser check 2026-11-12: the picker shows the characters and choosing the fox changed the title picture and the character in the garden.

## Walking Animation
- Input: the four walking frames, frame 4, and a standing character.
- Result: four different pictures; the left foot lifts on the first step and the right on the second with the body raised; frame 4 equals frame 0; standing is the still pose.
- Test: "a walking character cycles through different pictures and a standing one keeps still".

### Interrupt A Seat While Moving

- Input — A character next to a chair with a movement key held.
- Steps — Start walking, click Sit while continuing to hold the movement key, then release the key.
- Result — Movement cancels the seat approach, the feet continue cycling while the character moves, and releasing the key restores the standing pose.

## Equalizer Curve
- Input: a flat equalizer; one with low shelf +9 dB, bell -12 dB (Q 2) and high shelf +6 dB; one with cuts at 500 Hz and 2 kHz.
- Result: 0 dB in the middle of the flat one with the far ends cut; about +9, +4.5, -12 and +6 dB at 40 Hz, 200 Hz, 1 kHz and 12 kHz; -3 dB at each cut frequency.
- Test: "a flat equalizer changes nothing in the middle and cuts the far ends", "each band shapes its own part of the curve".

## Boost Does Not Lower The Rest
- Input: the default speaker with its low shelf raised by 6 dB.
- Steps: the equalizer chain plays the curve as drawn → nothing after it scales the speaker down → distance gain and pan as before.
- Result: the low end is 6 dB louder and the middle and highs keep their level. Before the change a trim gain lowered the whole speaker by the highest boost, so the low end stayed and everything else dropped by 6 dB. A peak past full scale is rounded by the limiter.
- Test: none; the engine runs only with a real audio context. Not yet checked by ear.

## Dragging Equalizer Bands
- Input: the bell dragged far beyond the graph, the low shelf far below it, the high cut to 300 Hz and then the low cut to 1.5 kHz.
- Result: every value stays inside its limits and the low cut never passes the high cut.
- Test: "dragging a band keeps every value in range and the cuts in order", "graph positions convert both ways and stay on the graph". Browser check 2026-11-12: dragging the bell up and the high cut left redrew the curve and the readout showed 5.9 kHz.

## Spectrum Analyser
- Input: a held speaker playing brown noise with oscillator A at 55 Hz.
- Result: the shadow behind the curve is highest at the low end and falls toward the high end; it changes when a band is dragged.
- Test: Browser check 2026-11-12 only.

## Old Sound Format
- Input: `{low: 3, mid: {...}, high: -3}` with a separate filter `{highpass: 80, lowpass: 7000}`.
- Result: the same values in the five-band model.
- Test: "the first sound format with separate filters is still read".

## Lift Carry And Put Down
- Input: the character walks next to a speaker; lift pressed; walk; put down pressed.
- Result: a lift button appears beside the speaker only within 1.6 tiles and only with free hands; after lifting, the speaker is overhead with the arms up while the feet keep stepping, and put down and edit buttons appear beside the character; after putting down the speaker stands one step in front and the lift button is back.
- Test: "a carrying character keeps its arms up while its feet keep stepping", "a lifted speaker rises from the ground in front to overhead". Browser check 2026-11-12 at phone size: lift button beside the speaker, then put down and edit under the character.

### Silent Campfire Put Down By Another Player
- Input: two players in one public garden; player A holds a campfire at volume 0.
- Steps: A presses put down while B watches.
- Result: B sees bare logs with one line of smoke in A's hands and then on the ground, never flames, sparks or orange light, and only one campfire at any moment.
- Test: `tests/domain.test.ts`, "a speaker being put down keeps its own sound, so a silent campfire stays out", "only speakers another present player is putting down are left off the ground".
- Browser check 2026-12-22 (two headless Chrome pages against a local API, the watching page sampled every 30 ms): at volume 0 no frame showed flames and there was one campfire throughout the put down, lift and discard; before the fix the put down showed flames in 15 frames and two campfires. At volume 1 the flames were there in every frame of the put down and lift.

### Discard Keeps The Sound
- Input: a nature source at volume 0.5 is thrown away; the server removes it before a watcher's animation ends.
- Steps: the watcher draws the rest of the discard animation.
- Result: the object keeps the motion of volume 0.5.
- Test: "a thrown away speaker keeps its sound after it left the list, and a held one uses its current sound".

### Blocked Speaker In An Animation
- Input: a campfire at full volume whose owner is blocked, held and then put down.
- Steps: watch the carry and the put down at night.
- Result: the fire is grayscale and lights nothing.
- Test: "a blocked owner's speaker is grayscale and gives no light while held or in an action".

## Nature Sources Have Oscillators And Equalizer
- Design: [Nature Sources](../../../design/app/10-garden.md#nature-sources)
- Input: stored sounds `{source: "waterfall", level: 0.4, noise: {...}, oscillators: []}`, `{source: "rain", level: 7}`, `{source: "train"}`, a cafe with three oscillators (one at 99999 Hz), a low shelf of +6 dB and a bass drone, `{source: "dragon", level: 0.5}`, an old sound without a source, and `{source: "rain", volume: 0.4}` saved before part volumes.
- Steps: `normalizeSound()` on each.
- Result: the waterfall keeps recording volume 0.4 with no oscillators and a flat equalizer; rain gets 1; the train 0.7 with no oscillator; the old rain gets recording volume 0.4; the cafe keeps two oscillators (the first at 8000 Hz) and its +6 dB shelf, has no noise and ignores the drone; the unknown source and the old sound are synthesiser sounds.
- Test: "a nature source has oscillators and an equalizer but no noise and no default oscillator".

### Nature Motion Follows Volume

- Input — A held rain speaker in the test garden, then every other nature source.
- Steps — Set the Sound volume to 100%, 50%, about 20% and 0% for each.
- Result — Rain drops: 6, 3, 1 and none (checked in Orca's browser 2026-12-15 by counting drop shapes). The waterfall narrows and stops falling at 0%; the reeds sway less and stand still at 0%; the train smokes less and rocks slower and stops at 0%; the heart beats smaller and stops at 0%; the stream's ripples slow and vanish; the airplane's propeller slows and stops; the campfire's flames shrink to bare logs with a smoke line (at 100% in Orca's browser 2026-12-15 the held fire was visibly larger than a quieter placed one); the sea wave shrinks away to flat water; the coffee's steam thins and stops. Oscillator volume does not change the motion.
- Test — `tests/domain.test.ts`, "a nature object's motion follows its sound volume in tenths" (the volume mapping; the motion itself is checked by eye).


### Sea Wave Follows Volume

- Input — A held waves speaker at volume 0, 50% and 100%, then the same speaker put down, and the source picker.
- Steps — Watch the object.
- Result — At 0 flat water with sand and no wave; at 50% a middle wave rolls toward the shore and breaks into small foam; at 100% the tallest, fastest wave tips over into a large splash with drops. The picker shows a resting wave. Headless Chrome on the web build 2026-12-22.
- Test — `tests/domain.test.ts`, "the sea is calm at volume 0 and its waves grow, speed up and break harder with the volume" (the numbers; the drawing is checked by eye).

### Nature Motion Keeps Running While Dragging Volume

- Input — A held campfire speaker at 100% in the test garden.
- Steps — Drag the Sound volume from 60% up to 100% and back to 91% and sample the held flame's scale at each step.
- Result — The flame flickers at every step (for example 0.986/1.009 at 60%, 1.038/0.904 at 66%, 0.951/1.078 back at 97%) while its overall size follows the volume at once; nothing restarts or pauses. Checked in Orca's browser 2026-12-15.


### Heart Beats At Its Tempo

- Input — A held heartbeat speaker at about 90% volume in the test garden.
- Steps — Count the heart's beats for 4 seconds at 60 BPM, then move the Tempo slider to 120 BPM and count again.
- Result — 4 beats at 60 BPM and 8 at 120 BPM (8 and 16 lub and dub peaks in Orca's browser 2026-12-15); the beat changes speed at once without a pause.
- Test — `tests/domain.test.ts`, "the heart object beats once per beat of its tempo".

## Choose A Nature Source
- Input: a held synthesiser speaker (OSC A a 55 Hz sine) with white noise at volume 0.35 and a +3 dB low shelf.
- Steps: choose the waterfall → add OSC A at 80 Hz → choose rain → choose the synthesiser.
- Result: waterfall with recording volume 0.35, no oscillators and the +3 dB shelf → rain keeps the 80 Hz oscillator and the shelf → the synthesiser keeps them, with brown noise at volume 0.35. In the browser all three tabs stay for a nature source, the noise controls give way to the note about the recording, the oscillator added to the waterfall shows in its own spectrum, the held speaker turns into the chosen object, and putting it down leaves that object on the ground with its own waves.
- Test: "choosing a source keeps the Sound tab volume and the equalizer; a nature source starts without oscillators". Browser check in Chrome 2026-11-14.

## Ten Nature Objects
- Input: a stored private garden with one of each nature source at recording volume 0.25.
- Steps: enter the private garden and look at the objects over time.
- Result: each source is drawn as its own object with its own movement, in its own wave colour; without oscillators no audio plays for them; no errors.
- Test: Browser check in Chrome 2026-11-14 (screenshots of all of them; thunder and wind chime were removed the same day).

## Nature Recording Chain
- Design: [Nature Recording Playback](../../../design/app/10-garden.md#nature-recording-playback)
- Input: an hour of layers planned for a 10-chunk recording from a fixed random source.
- Steps: `nextLayers()` repeatedly; sum the squared `layerGain()` of the chained layers every 0.37 s.
- Result: every section stays inside its chunk, chained layers are 20 to 45 s, the chained power is 1 at every moment after the first fade-in, at least 8 different chunks are used, and between 15 % and 45 % of the layers get a quieter extra layer.
- Test: "a nature recording plays as a chain of random sections that never leaves a gap". Browser check in Chrome 2026-11-14: choosing a stream started a 35 s section of a 60 s chunk.

## Heartbeat At A Tempo
- Input: 200 beats at 60 BPM; one beat at 120 BPM with no wander.
- Steps: `nextBeat()`.
- Result: every spacing is within ±3 % of 1 s and 200 beats take about 200 s; at 120 BPM the next beat is 0.5 s later.
- Test: "heartbeat beats follow the tempo with a little wander". Browser check in Chrome 2026-11-14: beats started about 1 s apart.

## Nature Sound Patch
- Design: [Nature Sound Patch](../../../design/app/10-garden.md#nature-sound-patch)
- Input: a manifest of three files with one already stored and an old file; then offline with a complete earlier download; offline with nothing; a server that fails every download.
- Steps: `runPatch()` with an in-memory store.
- Result: only the two missing files are downloaded, progress starts at the stored file's size and only grows, it ends ready with 600 of 600 bytes, the old file is removed and the manifest saved; offline with an earlier download it is ready without downloading; offline with nothing and with failing downloads it ends failed and saves no manifest.
- Test: "the sound patch downloads what is missing, reports progress and removes old files", "the sound patch works offline from a complete earlier download and fails without one", "a failed download leaves nature sources unavailable". Browser check in Chrome 2026-11-14: 231 MB from a local server in 2.4 s with the status counting up; with the sound files blocked the status said the download failed and the nature pictures were disabled.

## Asked Before Downloading
- Design: [Nature Sound Patch](../../../design/app/10-garden.md#nature-sound-patch)
- Input: a device missing 500 of 600 bytes that declines; one that has everything; in the browser a fresh profile entering three times.
- Steps: `runPatch()` with an `ask` that answers no, then with everything stored; in Chrome: enter → Later → enter again → tick "Don't ask again" → Later → enter again → settings → Download nature sounds.
- Result: asked once with 500 bytes, nothing downloaded, phases checking → asking → declined; nothing asked when nothing is missing. In the browser the question (231 MB) appears, Later keeps the garden working without nature sources, it is asked again, after the tick it is not asked, and the settings button downloads: the status pill turns into a gauge and back.
- Test: "the sound patch asks before downloading and does nothing when declined". Browser check in Chrome 2026-11-14.

## Test Garden Only In Development
- Design: [Test Garden And Developer Options](../../../design/app/10-garden.md#test-garden-and-developer-options)
- Input: the dev server; the exported web build.
- Steps: open the first screen in both; in the dev server enter the test garden and use each developer option; then open the private garden's settings.
- Result: the dev server shows "Test garden", the export does not; the temporary notice slides down as a toast and closes on a tap; the private garden has no developer options.
- Test: Browser check in Chrome 2026-11-14.

## Notices As Toasts
- Design: [Platform Notices](../../../design/app/10-garden.md#toasts-and-platform-notices)
- Input: `{schemaVersion: 1, announcements: [{id: 7, title: " Maintenance tonight "}, {id: "x"}, null, {title: "no id"}]}`, schema 2, a 503, a network error; two notices queued, one queued twice, one queued again after it was shown.
- Steps: `parseNotices()`, `fetchNotices()`, `showNotices()`, `dismissToast()`.
- Result: only `{id: "7", title: "Maintenance tonight"}` is kept; schema 2, the 503 and the error give no notices; the queue holds each notice once, the next follows a dismissed one, a shown notice is not queued again unless asked.
- Test: "platform notices are read defensively", "each notice is queued once per app run unless asked again".

## Messages Share The Toast
- Design: [Toasts And Platform Notices](../../../design/app/10-garden.md#toasts-and-platform-notices)
- Input: a lasting connection toast; then a short message; then the connection text changes; in the browser a full test garden (24 speakers) and the developer option for a temporary notice.
- Steps: `showToast()`, `showMessage()`, `dismissToast()`; in Chrome press "New speaker", wait, then show the temporary notice.
- Result: the lasting toast shows, the message takes its place for 3.5 s and the lasting one comes back; the same id replaces the text rather than queueing twice. In the browser "A garden holds up to 24 speakers." slides down without a label and is gone after 3.5 s, the notice slides down with the "Notice" label, no strip under the top bar remains, and there is no alert option.
- Test: "messages and notices share one toast; a lasting one waits for passing ones". Browser check in Chrome 2026-11-14.

## Recordings And Heartbeat Tempo
- Design: [Nature Sources](../../../design/app/10-garden.md#nature-sources)
- Input: a stream with its second recording; a stream naming a rain recording; a heartbeat without tempo, with 300 and with 71.6; a stored `thunder` and a stored `windchime`; the editor with a stream and then a heartbeat.
- Steps: `normalizeSound()`, `withSource()`; in the browser choose the stream, then Recording 2, then the heartbeat.
- Result: the second recording stays; the rain recording falls back to the stream's first; the heartbeat gets 60, 120 and 72 BPM; thunder becomes rain with `fs-737691`; the wind chime becomes a synthesiser sound. In the editor the stream shows Recording 1 to 3 where the noise colours were, the heartbeat shows a tempo slider instead, and an old stored thunder speaker appears as rain.
- Test: "a nature source plays one of its recordings, and the heartbeat has a tempo". Browser check in Chrome 2026-11-14.

## Edit Only While Holding
- Input: a speaker on the ground; then the same speaker held.
- Result: no way to open the sound controls for a speaker on the ground; while held, edit opens the three tabs; putting down or discarding closes them.
- Test: Browser check 2026-11-12.

## Make A Speaker
- Input: make a speaker pressed with free hands, for each of the ten characters; and with 24 speakers in the garden.
- Result: the character plays its own making animation for 1 to 2 seconds without walking. At the end a default speaker is overhead with the arms up and the body back to normal, and the top-left button shows a trash icon labeled Discard speaker. With 24 speakers nothing is made and a notice says the garden holds 24.
- Test: "making a speaker ends with it held overhead, for every character", "an action glides between keyframes and shows its effects only briefly". Browser check 2026-11-12 in slow motion: fox, penguin, chick, panda, bunny, cat, bear, frog and pig.

## Discard A Speaker
- Input: discard pressed while holding, for each of the ten characters.
- Result: the character plays its own discarding animation starting from the held speaker; at the end nothing is in its hands, the speaker is gone from the garden and the count of speakers heard drops.
- Test: "discarding starts from the held speaker and ends with nothing, for every character". Browser check 2026-11-12 in slow motion: fox, penguin, chick, panda, bunny, cat, bear, frog and pig.

## Twenty Different Animations
- Input: the keyframes of making and of discarding for the ten characters.
- Result: no two characters share a making list or a discarding list; keyframe times only increase.
- Test: "every character makes and discards a speaker in its own way".

## Sound Shadows
- Input: the starting private garden with a brown, a pink and a white speaker; a speaker made and carried.
- Result: each speaker has a soft shadow in its noise colour without pressing anything; shadows fade outward and blend where they overlap; the held speaker's shadow follows the character.
- Test: Browser check 2026-11-12.

## Sound Waves At An Uneven Pace
- Input: the starting private garden, three speakers shown at the same moment.
- Steps: each `SoundShadow` waits `firstRippleDelay()` before its first ring, then `nextRippleInterval()` before each next one.
- Result: the speakers start at different moments and the gaps between rings vary between 0.6 and 1.4 s, differently for each speaker; no speaker pulses at a fixed period.
- Test: "speakers send their sound waves at an uneven pace". Browser check in Chrome 2026-11-14: first rings at 0.35, 0.45 and 0.9 s, gaps between 0.6 and 1.15 s.

### Volume Flipped Between Silent And Full
- Input: a held speaker without oscillators, its editor open.
- Steps: click the Sound volume slider at its two ends twelve times at 40 to 300 ms intervals, end on full, and compare each visible ring 250 ms apart; then set it to 0.
- Result: no visible ring stands still, and a silent speaker shows none. Headless Chrome on the web build 2026-12-22: before the fix up to 5 of 5 rings stood still, after it none in six rounds. The native driver was not run on a device.
- Test: "stopping a speaker's sound waves rests every ring, and they start again cleanly" (the scheduler; the view behaviour is checked in a browser).

## Speaker Cabinet At Different Distances
- Input: a synthesiser speaker in the private garden with its noise volume above zero.
- Steps: Start outside its sound range, then walk into the ground rings and up to the speaker.
- Result: The cabinet has no side arcs at any distance, and the ground rings continue to spread from the speaker.

## Oscillator Panels
- Input: the oscillator tab of a new speaker; add pressed; the square wave picture pressed on OSC A; the OSC A level knob dragged up 57 px; the OSC B frequency knob dragged right 50 px.
- Result: OSC A at 55 Hz and 55%; OSC B appears at 165 Hz and 20% and the add button goes away; the display of OSC A shows a square wave; the level reads 82%; the frequency of OSC B reads 676 Hz.
- Test: "wave pictures stay in range and differ by wave". Browser check 2026-11-12 at 375 by 812.

## Top Bar And Menu
- Input: the garden at phone size; the menu button pressed.
- Steps: open the garden at phone size and press the menu button.
- Result: speaker button left, centre status hidden below 820 px, sound button and menu button right; the menu opens on Settings with master volume, chat cue, tackle start distance under Controls, language and character name; Garden shows presets and leave the garden.
- Test: Browser check 2026-11-12; sound button and settings without the on and off button checked in Chrome 2026-11-14; menu checked in Orca Chromium 2026-12-18.

### Wide Menu Layout
- Input: the test garden in a 1280 by 800 browser; then the private garden at 390 by 844.
- Steps: press the menu button; choose About; close; at phone width open the menu and choose Garden; press Escape twice.
- Result: at 1280 px a 760 px menu shows Settings, Garden and About in a left column, Settings in two columns (sound and controls left, name, character and chat colour right) and About with the platform buttons and developer options. At 390 px the sections are a row of buttons above one column and Garden shows Presets and Leave the garden. Escape closes the menu, and the next Escape opens it again on Settings.
- Test: Browser check in Orca Chromium 2026-12-18 (mouse input; emulated touch taps did not reach any button, including the unchanged ones).

## Sound Button And M Key
- Input: the private garden on a desktop browser with sound on; then a phone-size touch browser.
- Steps: on a wide screen, hover the sound button, click it, drag the horizontal slider, move away, and press M twice. On a compact screen, press the button, drag vertically, press the icon again and press outside.
- Result: wide hover extends the same container from 44 to 212 px and leaving folds it. Compact first press extends the same container from 44 to 214 px tall without muting; a second press toggles sound. Vertical dragging adjusts volume and outside press folds it. No M hint appears; the M shortcut remains available.
- Design: [Top Bar And Menu](../../../design/app/10-garden.md#top-bar-and-menu).

## Languages
- Input: every text key in Korean, English and Japanese; device locales `ja-JP`, `ko_KR`, `fr-FR` and none; Korean chosen in settings while the screens were English.
- Result: every key has a non-empty text with the same `{name}` parts in all three languages; the locales give Japanese, Korean, English and English; the open settings card and the top bar switched to Korean at once.
- Test: "every text exists in every language and fills in its values", "the language follows the device and unknown values fall back", "settings fall back to defaults and keep valid values". Browser check 2026-11-12.

## Character Name Rules
- Input: "  Mina   Kim ", spaces only, a number, 17 characters, 16 Korean characters; "Admin", "ADM1N", "a d m i n", "the_moderator", "관리자", "운 영 자", "GM", "jace-s", "Hush Garden", "@dmin", "0wner"; "Gmail fan", "Modest", "Devon", "정원사", "ねこ", "Robot", "Guest".
- Result: "Mina Kim"; empty; empty; too long; accepted; every staff-like name refused; every ordinary name accepted.
- Test: "character names are cleaned and limited", "names that look like staff or the service are refused, ordinary words are not". Browser check 2026-11-12: "Adm1n" showed the refusal text and was not stored; "Momo" was stored and shown.

## Not Yet Verified
- Name change and other players' characters in the public garden were not checked in a browser after these features were added (the server rules are tested in the platform repository).
- The mouse's two animations were not watched in a browser; the other nine characters were sampled at one to five moments each in slow motion, not watched at full speed.
- Knobs, sliders and the equalizer were dragged with a mouse at phone size, not with a finger on a phone. Japanese screens were not looked at.
- Sound and chat cue by ear on real earphones (the signal was measured in the browser: running context, non-zero level, strongest below 200 Hz).
- Android: installation, background playback with the screen off, lock screen buttons, vibration, device location.
- Windows desktop app: login through the HTTP plugin (refused by the server's origin rule as of 2026-12-22), location prompt, start without a network connection.
- iPhone: no build.

## Desktop Chat Focus
- Input: Authenticated public garden on desktop web with a fine hover pointer, and separately on a touch-primary phone or native mobile.
- Steps: Open chat, type a message, submit with Enter or Send.
- Expected result: Desktop chat focuses on appearance and after either submission. Enter keeps focus. Mobile does not auto-focus on appearance and retains existing submit behavior.
- Design: [Desktop Chat Focus](../../../design/app/10-garden.md#desktop-chat-focus).
- Verification: TypeScript check passed. Physical mobile and authenticated production interaction not run.

## Account Character Name Restore
- Input: A signed-in public garden entry with characterName Momo and cached name Old.
- Steps: Apply the entry response; change the name online; reconnect on another device.
- Expected result: Momo replaces the local name; successful rename is saved; save failure is shown. Guests and private offline mode do not fetch an account profile.
- Design: [Account Character Name Restore](../../../design/app/10-garden.md#account-character-name-restore).

## No Text Selection Scenario
- Input: The web app on the home screen, and separately the chat field with typed text.
- Steps: Drag across the "Hush Garden" title; then drag across the text in the chat field.
- Expected result: The title drag selects nothing (`getSelection()` is empty, computed `user-select` is `none`). The chat drag selects the text.
- Design: [No Text Selection](../../../design/app/10-garden.md#no-text-selection).
- Verification: The title drag was checked in headless Chromium against the local dev server on 2026-11-15. The chat field drag was not run.

## Compact Top Bar

- Design: [Compact Top Bar Scenario](../../../design/app/10-garden.md#compact-top-bar-scenario).
- Input: compact viewport below 820 px, mouse or touch, permission to create speakers, sound playing at 80 percent.
- Steps: enter the garden; hover without pressing; press sound once; inspect intermediate animation frames; drag the slider up and down; press the icon again; press outside; reopen while closing; resize to 820 px and hover.
- Result: compact hover alone leaves the button closed. First press smoothly extends one 44 px wide capsule from 44 to 214 px tall and reveals a vertical slider, without changing playback. Volume rises toward the top and falls toward the bottom. Repressing toggles sound. Outside press folds the capsule and a quick reopen reverses smoothly. No shortcut hint appears. At 820 px the status returns and hover extends left with the horizontal slider.
- Verification: Orca Chromium on 2026-11-15: compact container measured 44, 95, 142, 176 and 214 px during opening; vertical dragging changed 80 percent to 4 percent and back to 99 percent; repressing changed the sound icon and action; clicking settings folded the capsule to 44 px and hid the slider from accessibility. Wide hover measured 212 by 44 px with a 112 by 36 px horizontal slider and no shortcut hint. Native touch and rapid reversal remain manual checks.

## Speaker Access And Player Block Scenarios

- [Design](../../../design/app/10-garden.md#speaker-access-and-player-blocks).

### Character Info And Mutual Block

- Input — A signed-in visitor and another player with a speaker.
- Steps — Click the other character and block them. From the other side, also set a block. Remove the first visitor's block.
- Result — Character info shows name, region and participant type. The character and speaker turn grayscale, and the speaker's sound and waves are suppressed. Grayscale and silence remain after only one direction is released.
- Test: `tests/client.test.ts` → Room socket ownership and personalized block state.
- Verification — A local browser with a real room socket showed two grayscale filters and no speaker waves after blocking. The same effects remained after releasing only the browser player's block.

## Keyboard Movement And Focus

- Design — [Keyboard Movement And Focus](../../../design/app/10-garden.md#keyboard-movement-and-focus).

### Shift Released Before Direction

- Input — A desktop player presses Shift and D.
- Steps — Release Shift first and then D.
- Result — The player stops when D is released.
- Test: `tests/domain.test.ts` → Movement releases the same physical key after Shift changes the reported letter.
- Browser verification — The same simulated press sequence moved the camera after release in the previous build and left it stationary after release in the fixed build.

### Chat Focus While A Direction Is Held

- Input — A desktop player is moving with the keyboard.
- Steps — Click the chat field, type a message, release the movement key and send the message. Hold a direction across the focus transition so the browser emits a repeat.
- Result — Keyboard movement stops as soon as chat takes focus and stays stopped on repeat. Typing and sending work. A fresh movement key press moves the player again.
- Test: `tests/domain.test.ts` → A held-key repeat cannot restart movement after focus resets the keys.
- Browser verification — Focusing chat stopped movement. After sending a message, auto-repeat left the character stationary. A fresh direction press resumed movement and release stopped it.

## Emotes

- Input — A guest and a signed-in participant in the same room, with a chat field available to the signed-in participant.
- Steps — Use the smiley emote button and Q to open the picker, choose a fixed icon, type Q in chat, wait for the overlay to expire, and try a frame with an unknown icon. Repeat after either participant blocks the other.
- Result — Both entry points open the same picker. A valid icon appears above the sender on both screens and expires. Q in chat remains text. Unknown IDs and blocked emotes are discarded.
- Test: `tests/client.test.ts` → room signaling and mesh messages parse defensively. The platform room tests cover approved guest frames, unknown IDs and blocked relay.
- Browser verification showed Sweat above the local character after using the smiley emote button and Heart above a remote character after a room relay. The local overlay expired, Q opened the picker outside chat, and blocking the remote participant removed their overlay.
- [Design](../../../design/app/10-garden.md#emote-overlays).

### Keyboard Picker

- Input — A focused garden with a chat draft available.
- Steps — Press Q, press Right, and send with Enter. Reopen with Q, press Escape, then focus chat and type Q.
- Result — The picker focuses Joy on open, Right moves to Sweat without moving the character, and Enter shows Sweat. Selection and Escape return focus to the emote button. Q in chat adds a letter to the draft.

### Repeat Emote With Chat

- Input — Two Test Garden tabs and an active two-line chat bubble from the sender.
- Steps — Send Heart, reopen the picker during the 650 ms cooldown, then send Heart again once the choices become available.
- Result — The picker stays open during cooldown. Both views play a fresh Heart entrance after the accepted repeat. The bubble and icon remain separate, and the icon fades within 2.4 seconds of the last accepted send.

### Touch And Reduced Motion

- Input — A narrow viewport with the system's reduced-motion setting enabled.
- Steps — Open the picker with plus, tap the scene, reopen it, focus chat, then reopen it and select Sweat.
- Result — The scene tap and chat focus close the picker. The chat controls remain usable, and Sweat appears at full size and disappears without animation.

The web checks used two Test Garden tabs and a 320 px touch viewport. Both tabs received the repeated Heart, and the two-line bubble and icon had separate bounds. All five touch targets were 44 px wide. With reduced motion emulated, opacity stayed at one until the icon expired.

### Picker Overlay With A Draft

- Input — A chat draft and an open chat log at 320 px or 360 px viewport width.
- Steps — Open the picker using the emote button, inspect the bounds during each stage of the entrance, and close it. Repeat with reduced motion enabled.
- Result — Chat log and composer bounds remain identical, the draft remains in the field, all five buttons fit, and only the individual buttons paint a background. Under normal motion, the first bubble becomes visible before the last.
- Test — `tests/domain.test.ts` covers the bubble timing. Both viewports passed the browser layout check with a draft.

## Building Structures

- Input — An empty-handed player in a private garden or a room.
- Steps — Open Build with B or click, navigate with Up/Down/Enter/Escape, and choose Structures. Build and place a chair, planter and lantern, selecting their kinds in the private garden's held editor or building until each appears in a room. Sit on the chair (G or button), move to stand up, verify occupied removal rejection and room seat races/cancel-before-ack/late-join, apply a speaker preset, and reset the garden.
- Result — The dropdown anchors below the top-left button without blocking the scene, closes on emote picker/chat/ground gesture/other panels, and returns focus to the Build button. Sitting eases the character onto the chair, blocks tackles/lifting, stands on movement, and cancels pending sits cleanly before rebroadcasting position on authoritative release. Planter and lantern persist offline, sync separately from chairs in rooms, survive speaker presets, and clear on garden reset.
- Test: `tests/domain.test.ts` covers decoration normalization, old payload compatibility, speaker-only presets, garden reset, structure helpers (`setLanternLit`, `isLanternLit`, `moveStructure`, `readCarriedStructure`, `sameStructure`), and the room seat state machine (`requestRoomSit`, `cancelOrStandRoomSeat`, `applyLocalSeatAck`, `applyLocalSeatDenied`, `applyLocalStandAck`). `tests/client.test.ts` covers `roomHello` capability detection (`chairs`, `decorations`, `seats`, `structureActions`), member `carryingStructure`, `decorations` with `lit`, `seat`, `stand`, `sitDenied`, `structureHeld`, `structureReleased`, `structureDenied` and `watered` decoding. Platform `services/api/scripts/test-hush-garden-rooms.ts` covers simultaneous guests, late join, occupied removal rejection, carrying/sitting mutual exclusion, block invariants, leave/kick/reconnect release, and decoration permissions/limits.
- [Design](../../../design/app/10-garden.md#building-structures).

### Approach And Sit

- Input — A chair within reach and the character standing a short distance away.
- Steps — Sit with F or the action bubble. Observe the approach and seated pose from both screens in a room. Try again and move before reaching the seat.
- Result — The character walks toward the chair and settles into the seated pose. The local camera follows smoothly. Moving resumes from the current position and frees the chair. With reduced motion, the seated pose appears immediately.
- Test — `tests/domain.test.ts` checks the start, intermediate and final animation positions.

### Nearby Structure Actions

- Input — A chair, planter and garden lantern in a private garden or a room with an editor and a guest.
- Steps — Check the order and color of the nearby action bubbles. Sit on the chair, try lifting it while occupied, stand, then lift and put it down. Water the planter and switch off the lantern. Rejoin the room and disconnect while carrying a decoration.
- Result — For editors, the green Lift bubble appears on the left, before Sit, Water or the lantern switch. Sitting and carrying exclude each other. The planter shows droplets to both players. A guest can water while lantern editing follows room permissions. The lantern remains off for a late joiner, and disconnect releases the carry at its last placed position.
- Test — `tests/client.test.ts` and `tests/domain.test.ts` cover protocol decoding and structure state. The platform room tests exercise permission, occupancy and disconnect. Local browser checks covered chair carry and seating, lantern toggle and carry, and watering effects in both room tabs.

### Nearest Target And Action Keys

- Input — A private garden with a chair next to the character, then a planter, then a lantern, at desktop width and at 320 × 640 with touch emulation.
- Steps — Use F beside each structure; lift the chair with E, try B, walk and press E; reload after switching the lantern off.
- Result — Only the nearest structure shows bubbles, with Sit and Lift fitting inside 320 px with 44 px targets. F sits and stands, waters (the planter dries after about 2.4 seconds), and switches the lantern. E lifts the chair; while it is held, B does nothing and E puts it down one step ahead. The lantern is still off after the reload. Taps on Lift and Put down work with touch emulation.

### Older Room Server

- Input — A room whose `roomHello` has no `structureActions`.
- Steps — Stand by a planter, a lantern and a chair.
- Result — Sit remains available; Water, the lantern switch and Lift stay hidden.
- Test: `tests/client.test.ts` → room socket parses structure actions and keeps older servers without them.

### Make And Carry

- Input — A player with empty hands in a private garden or a room with building enabled.
- Steps — Open Build and select Structures. Wait for the animation and put the object down. Repeat with only one collection under its limit and then with all allowed collections full. Observe room building from another participant's screen.
- Result — Selection starts creation immediately and the character ends holding an unnamed random structure of an available kind. A full collection is excluded from the draw. When every allowed collection is full, the limit message appears. Room observers see the same creation and carry.
- Test: `tests/domain.test.ts`, "random building chooses uniformly from allowed structure kinds with capacity".

### Move While Carrying A Structure

- Input — A chair, planter or lantern in a private garden or shared room, with keyboard or joystick controls.
- Steps — Create or lift the structure, wait for it to reach the overhead position, then move. In the development build, repeat after Fast Refresh with the garden still open.
- Result — The character moves with the structure overhead. The held actions remain available, and releasing the movement input stops the character.
- Test — Local web checks covered keyboard and joystick movement after lifting a chair following Fast Refresh, and keyboard movement with a newly built planter offline and lantern in a room.

### Put Down A Structure

- Input — A character holding a chair, planter or lantern in a private garden or a shared room.
- Steps — Select Put down or press E. In a room, watch the same placement from another participant's screen.
- Result — The character lowers the structure from overhead to the new ground position. The floor copy and its action bubbles appear only after the animation. With reduced motion, the structure appears at its destination immediately.
- Test — Local web checks covered the three structure types in a private garden and an observer watching a lantern placement in a shared room.

### Edit A Held Structure

- Input — A held chair, planter or lantern in a private garden or a room supporting structure editing.
- Steps — Open Edit after the lift or creation. Enter a name and submit it or leave the field. Flip the chair or switch off the lantern, then close the panel. Put the item down and reload or join as another participant.
- Result — Edit uses the speaker panel in both gardens. The switch changes the held item. The name is applied once when committed. The label, chair direction and lantern light state persist after placement. A seated character faces the direction of the chair. Room editing keeps its existing permissions.

### Change The Held Kind

- Input — A named chair held in a private or Test Garden, with room for decorations.
- Steps — Open Edit and choose Garden lantern, then Chair. Try changing to a kind whose collection is full. Open Edit again in a shared room that supports structure editing.
- Result — The object changes in hand and keeps its id, name and position while moving between collections. The lantern starts lit and the chair starts unflipped. Full destinations are disabled. The room editor offers the supported field edits.
- Test: `tests/domain.test.ts`, "changing a private held structure moves it between collections and resets kind specific properties".

### Editor Panel Motion

- Input — A held structure or speaker on wide and narrow screens, with reduced motion off.
- Steps — Open Edit and close it. Repeat for each held item, then repeat with reduced motion on.
- Result — Both panels slide from the right on wide screens and from the bottom on narrow screens. The garden resizes throughout and the editor stays visible while sliding out. With reduced motion, the garden and panel resize immediately.
- [Speaker Editor Design](../../../design/app/10-garden.md#speaker-editor).

### Lift And Discard

- Input — An empty-handed player near a chair, planter or lantern.
- Steps — Lift the object. When the lift finishes, check the held action bubbles and activate the top-left trash button labeled Discard structure.
- Result — The held bubbles offer Put down and Edit where permitted. The trash button plays the character's discard animation, clears the player's hands, removes the object and returns to Build. In a room that supports structure discard, the layout updates for everyone. The trash button is disabled in rooms without that capability.
- Test — `services/api/scripts/test-hush-garden-rooms.ts` covers room discard ownership and carry release.

### Discard Button Width

- Input — An empty-handed player in a private garden, with Build visible.
- Steps — Measure the laid-out Build button (its label is Build; the B shortcut is only in the tooltip). Carry a speaker and measure the trash button, then repeat with a structure.
- Result — Both trash buttons match Build's measured width and height. The icon is centered.
- [Top Bar And Menu design](../../../design/app/10-garden.md#top-bar-and-menu).

### Discard Lid Motion

- Input — A held speaker or structure, with reduced motion off.
- Steps — Move a mouse pointer over the trash button and then away. Repeat while pressing and releasing on a touch device. Repeat with reduced motion enabled and while the button is disabled.
- Result — Only the lid and handle tilt around the left hinge. They open and close over about 150 ms with ease-out. Reduced motion switches the angle immediately. The lid remains closed and stationary while disabled.
- [Top Bar And Menu design](../../../design/app/10-garden.md#top-bar-and-menu).

## Time Of Day
- Design: [Time Of Day](../../../design/app/10-garden.md#time-of-day)

### Day And Night Curve

- Input — Times of day 00:00, 06:00 to 08:00, 12:00, 18:00 to 20:00, -01:00 and 24:30.
- Steps — `daylightAt()` for each.
- Result — Midnight is shade 0.68 in `#0e1533` with full lantern glow; noon is clear with no glow; mornings get lighter and evenings darker hour by hour; 07:00 is the warm `#ff9a6b`; dusk gives a partial glow; times wrap around midnight.
- Test — `tests/domain.test.ts`, "the garden is dark at night, clear by day and blends through dawn and dusk".

### Host Clock

- Input — 12:00 UTC on 2026-12-15, with the zones `Asia/Seoul`, `Europe/Berlin`, none and `Mars/Olympus`.
- Steps — `minutesOfDay()` and `daylightNow()`.
- Result — Seoul is 21:00 and night; Berlin is 13:00; no zone and an unknown zone use the device clock.
- Test — `tests/domain.test.ts`, "a room's time of day follows the host's time zone".

### Layer Coverage

- Input — A 900 by 600 view at zoom 0.45, 1 and 2.2, with the camera at several positions.
- Steps — `coverArea()`.
- Result — The area always covers the whole view, and small camera moves inside one grid cell give the same area.
- Test — `tests/domain.test.ts`, "the daylight layer covers the whole view at any zoom and moves in coarse steps".

### Lantern Light At Night

- Input — The test garden with the Time slider at 22:00 and a lit lantern.
- Steps — Hold the lantern, put it down, switch it off and on, then set the Time slider to 18:00 and 12:00.
- Result — A held or placed lit lantern clears a warm oval in the dark tint; its buttons stay bright; switching it off removes the pool; the evening pool is faint and noon shows no tint and no pool.

### Lantern Brightness

- Input — A held lantern with the Time slider at 22:00 and layouts with missing, fractional, invalid or out-of-range brightness.
- Steps — Drag and release the brightness slider, put the lantern down and reload the layout. In a room, edit the value and inspect the layout broadcast.
- Result — The label previews the percentage and the pool scales on release. The value persists in tenths from 0.1 to 3 and omits the default of 1. A room edit requires the holder's edit access and broadcasts the normalized value.
- Test: `tests/domain.test.ts` covers normalization, saved values and pool scaling. `tests/client.test.ts` covers decoration snapshots. Platform `services/api/scripts/test-hush-garden-rooms.ts` covers edit permissions, normalization and broadcasts.

### Campfire Light At Night

- Input — An unmuted speaker with the campfire source with the Time slider at 22:00.
- Steps — Carry, place and mute the speaker. Unmute it, lower its volume to 0, then raise it to half and full. Set the Time slider to 12:00.
- Result — A steady orange pool follows the carrier, stays at the placement point and disappears when muted. At volume 0 there is no pool; half volume gives a lantern-sized pool and full volume a larger, brighter one. There is no pool at noon.
- Test: `tests/domain.test.ts`, "a campfire lights the night in proportion to its loudness".

### Room Follows The Host

- Input — A host in `Asia/Seoul` and a player in `Europe/Berlin` in one room at 21:00 Seoul time.
- Steps — Both look at the garden; the host leaves so the Berlin player becomes host.
- Result — Both see night first and an afternoon garden after the host change. With an older server without `hostTimeZone`, each sees their own clock.

### Host Sets The Room Time

- Input — An ordinary room with a host and a guest, the permanent room and an older server response without a time setting.
- Steps — Set 23:50 in running mode and advance 15 minutes. Transfer the host, choose fixed time, then switch back to the host clock. Attempt edits as a guest, then set fixed noon as the permanent room's host and switch it back.
- Result — The running clock crosses midnight to 00:05 and keeps its anchor through the host change. Fixed mode holds its selected minute. Host mode follows the current host's zone. The guest cannot edit the clock. The permanent room's host can set and clear the time like any host; the time setting is shown in its room panel while its player limit and interaction settings stay hidden. Old responses default to host mode.
- Test: `tests/domain.test.ts` covers the three clock modes and wrapping. `tests/client.test.ts` covers room socket parsing. Platform `services/api/scripts/test-hush-garden-rooms.ts` covers server validation, permissions, the timestamp and host handoff.

### Nature Sources Before Download In Test Garden

- Input — The test garden after "download the nature sounds again" failed or was declined, and the private garden in the same state.
- Steps — Hold a speaker, open Edit and choose Rain, then Campfire with the Time slider at 22:00. Repeat the first step in the private garden.
- Result — In the test garden the pictures are selectable, the note says nature sources stay silent until downloaded, the character holds the rain cloud and then the campfire, no nature sound plays, and the campfire still lights the ground. In the private garden the pictures stay locked with the download message. Checked in Orca's browser 2026-12-15 for Rain.

### Light Stays On While Lifting

- Input — The test garden at night with a placed lit lantern and a placed sounding campfire speaker.
- Steps — Stand by the campfire, press E to lift it and E again to put it down; repeat at the lantern.
- Result — Both lights stay on through the whole lift and put down and move smoothly with the object, ending exactly at the placed or carried light. Checked in Orca's browser 2026-12-15 by sampling the light centre every 60 ms: the lantern's light rose from its ground point to overhead in steps of at most about 25 px and came back to within 1 px of its start.

### Lift Shortcut And Button Colours

- Input — A player on the web standing by a lantern, a chair, a planter and a speaker in turn.
- Steps — Look at the action bubbles and press E at each, then F.
- Result — Lift (E) is green and the other actions (Turn off (F), Sit (F), Water (F)) are white. E lifts the object and, while holding, puts it down; F runs the interaction. With nothing nearby both do nothing.

### Sun And Moon

- Input — Times 06:00, 06:55, 12:00, 17:00, 18:30, the middle of the night and 05:59; field ends at (0, 432) and (1728, 432); arc `{ inset: 0.25, drop: 0.1, height: 0.6 }`.
- Steps — `skyBodyAt()` and `skyArcPoint()`; in the test garden at 1400 px wide, zoom out and set the Time slider to 06:00 and 06:55.
- Result — The rising and setting points are a quarter of the half width inside the field's ends and 0.1 of it below the corners' line, the top is 0.6 of it above the line over the middle, and with no inset or drop the path runs corner to corner. In Orca's browser 2026-12-15 the sun was fully hidden behind the field at 06:00 and peeked out behind the left-edge trees at 06:55; no fading was used.
- Test — `tests/domain.test.ts`, "the sun crosses the sky by day and the moon by night" and "the sun and moon rise and set inside the field's ends, below its corners, and peak above the middle".

### Room Time Slider And Mode Button

- Input — A host in a room on a wide screen and on a phone-width screen, with another player in the room.
- Steps — Choose Runs from a time and drag the time slider slowly; on the phone-width screen press the mode button three times.
- Result — The host's garden follows the slider while it moves and does not jump back when it stops; the other player sees the time update a few times a second and end on the released value. The wide panel shows the three modes on one line; on the phone the button reads Host's clock, Runs from a time, Fixed time and Host's clock again. Not yet checked in a live room.

### Change A Held Structure's Kind In A Room

- Input — A host holding a chair named "Corner" in a room whose server supports kind changes, and a second player watching.
- Steps — The second player tries the change (refused); the host picks the lantern picture, then the planter, then the chair, and puts it down.
- Result — Everyone sees the held object become a lit lantern named "Corner", then a planter, then the chair again, with the same id and owner; it is put down as a chair. With an older server the pictures do not appear in rooms.
- Test — Platform `services/api/scripts/test-hush-garden-rooms.ts` (shape-shifter block); `tests/client.test.ts`, "a room announces kind changes of carried structures".

## My Room Scenarios

- Design: [My Room](../../../design/app/10-garden.md#my-room)

### Create, Save On Owner Leave, And Restore

- Input — A signed-in account with no saved room, a signed-in friend, a banned user, and a guest.
- Steps — Create a room with `saved: true`, place speakers, chairs, and decorations as both guest and friend, set time of day, approve friend, kick banned user, reconnect owner (replaced), then close owner socket, close remaining sockets, and call `/hush-garden/rooms/mine/open`.
- Result — Duplicate-connection replacement does not save; owner leave saves layout, settings, time, code, bans, and approvals with guest objects transferred to owner; closed room is hidden from the public list and cannot be opened by non-owners; restore preserves invite code, layout, settings, and bans.
- Test: Platform `services/api/scripts/test-hush-garden-rooms.ts` → "10. Saved room" block; `tests/client.test.ts` → "saved room summary and room.saved flag parse cleanly".

### Create My Garden From The Lobby

- Input — A signed-in account with no saved room, then the same account with one.
- Steps — Open the lobby and look at the create card; create a room; return to the lobby.
- Result — The card is titled "Create my garden", has no save checkbox, shows the save hint and creates a saved room. Afterwards the same card slot is the My garden card with Open and Delete; there is no separate create card.

### Running Join, Host Handoff Save, Shutdown Save, Delete, And Account Cascade

- Input — A running saved room whose owner leaves while another player stays and becomes host.
- Steps — Make edits while owner is away and call shutdown save; rejoin owner via `/hush-garden/rooms/mine/open` and leave while non-host; restore, edit, and call shutdown save while owner is inside; delete saved room while running; delete an account with a saved room.
- Result — Edits while owner is away are not saved until owner rejoins and leaves (even when not host); shutdown saves only when owner is inside; deleting while running removes the DB row and turns the live room temporary (`saved: false`); deleting the account cascades and removes the row.
- Test: Platform `services/api/scripts/test-hush-garden-rooms.ts` → "10. Saved room" block.

### Rename My Garden From Lobby And Garden Info

- Input — A signed-in owner with a saved garden (both closed and running) and a host inside a non-permanent room.
- Steps — Click the pencil rename button on the My garden card in `RoomLobby`, enter a new name, and save (calling `POST /hush-garden/rooms/mine/rename`); inside the room, open Garden info (`RoomPanel`), edit the name input, and save (sending `updateSettings { name }`).
- Result — Lobby rename updates the saved garden name whether closed or running (broadcasting `roomUpdated` if running); Garden info rename updates the live room name for all members (ignored for permanent default room and forbidden for non-hosts) and persists when the owner leaves a saved room.
- Test: Platform `services/api/scripts/test-hush-garden-rooms.ts` → "6. P2P RoomManager" & "10. Saved room" blocks; `tests/client.test.ts` → "saved room summary and room.saved flag parse cleanly".

### Test Garden Opens Muted

- Input — The home screen in a development build.
- Steps — Enter the test garden, then press M.
- Result — The garden opens muted as if M had been pressed; pressing M turns the sound on and it stays on.

### Edit With F While Holding

- Input — A player on the web in the test garden.
- Steps — Build a speaker and press F three times; discard it, build a structure and press F twice.
- Result — The hold buttons read Put down (E) and Edit (F). Each F press opens the side panel editor if it is closed and closes it if it is open, for the speaker and the structure alike; the Edit button disappears while the editor is open.

### Keyboard Zoom And Tackle With Shift Z

- Input — A player on the web in the test garden, outside any text field.
- Steps — Press `-` and `=` to zoom out and in; hold Shift + a movement key and press Z; focus chat and press `-`, `=`, and Shift + Z.
- Result — `-` zooms out and `=` zooms in by the same steps as the mouse wheel; Shift + Z while running triggers a slide tackle; while typing in chat none of the three shortcuts fire.
- Test: `tests/domain.test.ts` → "keyboard zoom keys map Minus to zoom out and Equal to zoom in using nextZoom steps".

### Settings Keyboard Shortcuts Dialog

- Input — The menu's Settings section opened on web/desktop (and checked on native phone gating).
- Steps — Click the Keyboard shortcuts button (`settings-shortcuts`), inspect the Move, Objects, and Menus groups in `shortcuts-dialog`, then close with Escape and reopen and close with the Close button.
- Result — The dialog lists all 11 shortcuts in the three groups in the active language; Escape closes only the dialog while leaving the menu open; the button is hidden when `Platform.OS !== "web"`.
- Test: `tests/domain.test.ts` → "keyboard shortcut catalog groups all shortcuts with localized labels in every language".

### Live Lantern Brightness And Editor Buttons

- Input — The test garden at night with a held chair, then the same item changed to a lantern.
- Steps — Open Edit; press Flip horizontally; change the kind to lantern; press Turn off and Turn on; drag the brightness slider right without releasing, then release.
- Result — Chairs and lanterns show buttons, not switches. Flip and the light change at once. The held lantern's light grows while the slider is still held (pool radius 124 → 157 → 192 px in Orca's browser 2026-12-15) and stays at the released value. In a room the brightness messages are sent at most every 120 ms with the last value last.

### Test Garden Time Slider

- Input — A development build's test garden.
- Steps — Enter the test garden, read the Time slider, drag it to 12:00 and wait 35 seconds.
- Result — It opens at 00:00 with the night tint (shade 0.68) and the moon. At 12:00 the tint is gone and the sun is up, and the slider still reads 12:00 after 35 seconds: the test garden never follows a clock. Checked in Orca's browser 2026-12-15.

## Desktop Content Security Policy

- Design: [Desktop Content Security Policy](../../../design/app/10-garden.md#desktop-content-security-policy).

### Release App Runs Under The Policy

- Input — A Windows release build started with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222`, with a debugger recording `securitypolicyviolation` events and console errors.
- Steps — Enter the private garden; open the menu; choose Test notification; open Guide and Privacy Policy; from the public garden lobby press Log in without typing anything.
- Result — Every screen renders with its styles, the notification request is accepted, both dialogs show the jace-s.com pages, the sign-in card renders, and the app's own page reports no violation. Checked 2026-12-22 on WebView2 159: the only violation was the Cloudflare beacon script blocked inside the dialog frame by jace-s.com's own policy. Google's button did not appear (API 403 for the desktop origin); loaded by hand, Google's script and frame passed the policy and Google refused the origin.

### Desktop Policy Follows The Web Policy

- Input — The policies in `vercel.json` and `src-tauri/tauri.conf.json`.
- Steps — Compare them directive by directive.
- Result — They differ only by `ipc:` and `http://ipc.localhost` in `connect-src`, and Tauri is told not to modify `style-src`.
- Test: `tests/csp.test.ts` → "the desktop policy is the web policy plus only the Tauri IPC sources".

## Sound Level Tuning Scenarios

- Design: [Sound Level Tuning](../../../design/app/10-garden.md#sound-level-tuning)

### Gains Default To Zero

- Input: the gain table as committed, and a stored table with missing, invalid or out-of-range values.
- Steps: read `RECORDING_GAIN_DB`; pass the stored table to `normalizeGains()`.
- Result: every recording has an entry and an unknown id is 0 dB; missing or invalid values take the code table's value and others are clamped to -24 to +30 dB.
- Test: `tests/nature-gains.test.ts`

### Per Source Values Are Migrated

- Input: a browser that stored `{rain: 6}` with the per-source version of the screen.
- Steps: open the tuning screen; `migrateSourceGains()` reads the old value.
- Result: all three rain recordings start at +6 dB, the others at their shipped values, and the old storage key is removed.
- Test: `tests/nature-gains.test.ts`
- Test: `tests/nature-gains.test.ts`

### Gain Heard In The Tuning Screen

- Input: the development server from `npm run tune:sounds` and the heartbeat at +12 dB.
- Steps: open `?sound-tuning`, solo the heartbeat, measure the output at 0 dB and at +12 dB.
- Result: the output is louder at +12 dB and its peak stays at or below -1 dBFS.
- Checked: 2026-12-22 in headless Chrome (RMS -19.3 → -12.2 dBFS, peak -1.4 dBFS; less than 12 dB because the limiter rounds peaks).

### Not In Production Builds

- Input: `npm run export:web`.
- Steps: search `dist/` for `tuning-gain-` and `Sound tuning`.
- Result: neither is found.
- Checked: 2026-12-22.

### Stored Values Default To The Shipped Table

- Input: a browser that stored 0 dB for every recording with the earlier screen.
- Steps: open the tuning screen.
- Result: every recording shows its shipped value; a value changed by hand is kept after a reload.
- Test: `tests/nature-gains.test.ts`

### Boosted Recording Stays Under The Ceiling

- Input: the built heartbeat beats at +30 dB, airplane chunks at +4 dB and campfire chunks at +3.5 dB.
- Steps: limit each decoded file with `limitBoost()`, render the beats at 60 per minute or two chunks in a row, measure with ffmpeg.
- Result: no sample of the boosted recording passes -2 dBFS.
- Test: `tests/boost-limiter.test.ts`
- Checked: 2026-12-22 (true peak: heartbeat -2.0, airplane -2.0, campfire +0.6 dBTP, between samples).

### Boost Makes A Beat Louder

- Input: the built heartbeat at +30 dB.
- Steps: limit the beats and measure the loudness of the recording before the master chain.
- Result: clearly louder than unboosted, with the body of each beat raised, not only the gaps.
- Test: `tests/boost-limiter.test.ts`
- Checked: 2026-12-22 (-24.8 LUFS unboosted, -16.2 boosted without the band filters).

### Low Tone Is Not Modulated

- Input: a steady 30 Hz tone boosted past the ceiling.
- Steps: limit it.
- Result: the tone is turned down as a whole and keeps its shape.
- Test: `tests/boost-limiter.test.ts`

### Limiter Sliders In The Tuning Screen

- Input: the development tuning screen with the heartbeat playing.
- Steps: move the ceiling and release sliders, press "Copy values", reload, then press "Reset to the code table".
- Result: the sound follows after the slider rests, the values text holds `BOOST_CEILING_DB` and `BOOST_RELEASE_MS`, the changed values are kept over the reload, and the reset restores the shipped ones.

### Heartbeat Sub Bass Is Removed

- Input: the built heartbeat beats at +30 dB with the 35 Hz high-pass.
- Steps: filter each beat with `highPass()`, limit it, render 60 per minute and measure the recording with ffmpeg.
- Result: louder than without the filter at the same trim, with no sound ahead of the thump.
- Test: `tests/band-limit.test.ts`
- Checked: 2026-12-22 (-16.2 LUFS without, -14.3 with).

### Other Recordings Are Not Filtered

- Input: any recording without an entry in `RECORDING_HIGH_PASS_HZ` or `RECORDING_LOW_PASS_HZ`.
- Steps: decode it.
- Result: the filters leave it alone.
- Test: `tests/band-limit.test.ts`

### Heartbeat Is Only The Thump

- Input: the built heartbeat beats at +30 dB with the 35 Hz high-pass and the 150 Hz low-pass.
- Steps: filter and limit each beat, render 60 per minute, measure the recording above 150 Hz between the thumps.
- Result: the noise there is lower than with the high-pass alone, the thump is as loud, and nothing sounds ahead of it.
- Test: `tests/band-limit.test.ts`
- Checked: 2026-12-22 (-14.3 LUFS with and without the low-pass; 150 Hz and up between thumps -36.8 dB without, -42.0 dB with).

### Band Controls In The Tuning Screen

- Input: the development tuning screen with the heartbeat playing.
- Steps: switch a filter off, move the other cutoff, reload, then press "Reset to the code table".
- Result: the sound follows after the control rests, the copied values hold both tables (a table is empty when its filter is off), the choice is kept over the reload and the reset restores the shipped one.

### Recordings Without A Boost Are Unchanged

- Input: a rain recording at 0 dB.
- Steps: play it.
- Result: the decoded samples are used as they are.
- Test: `tests/boost-limiter.test.ts`

## Remote Movement Scenarios

- Design: [Remote Movement](../../../design/app/10-garden.md#remote-movement)

### Follows At The Senders Speed

- Input: a sender walking, running or tackling, reporting every 64 ms, in the screen's horizontal and vertical directions.
- Steps: run `followStep()` frame by frame.
- Result: the copy stays within 0.12 s of movement behind and looks equally fast in both directions, at 30, 60 and 144 fps.
- Test: `tests/follow.test.ts`

### Stops With The Sender

- Input: a sender that stops after 1.5 s.
- Steps: follow its reports.
- Result: the sender's stop mark arrives with the stop: the copy reaches the same spot within 0.1 s, never passes it and stops walking 150 ms after the last report.
- Test: `tests/follow.test.ts`

### Large Gaps Jump

- Input: a target more than 4 screen tiles away.
- Steps: one frame.
- Result: the copy is on the target without walking across the garden.
- Test: `tests/follow.test.ts`

### Sender Without Speed

- Input: positions from an earlier version, spaced like running.
- Steps: `remoteTarget()` estimates the speed.
- Result: the running speed.
- Test: `tests/follow.test.ts`

## Live Speaker Edit Scenarios

- Design: [Speaker Editor](../../design/app/10-garden.md#speaker-editor)

### Drag Is Heard While It Goes On
- Input: a room, one player dragging a speaker's volume for 2 s, another player listening.
- Steps: the editor saves the first value at once and the latest one every 100 ms.
- Result: the listener's volume follows during the drag and ends at the released value.
- Test: `tests/speakerSave.test.ts` → "a continuous drag is sent at once, then every interval, ending with the last value"

### Older Echo Does Not Move The Control Back
- Input: a broadcast carrying a value older than the one now under the editor's finger.
- Steps: the list is merged with the local speaker.
- Result: the local name and sound stay; position and owner are taken from the server. 2 s after the last send the broadcast applies as it is.
- Test: `tests/speakerSave.test.ts` → "a stale echo keeps the newer local name and sound but takes the rest"

### Speaker Removed Or Taken Over
- Input: a value waiting to be sent when the speaker is discarded, or another player picks it up.
- Steps: the waiting value is dropped.
- Result: nothing more is sent for it and later broadcasts apply as they are.
- Test: `tests/speakerSave.test.ts` → "removing a speaker cancels the value still waiting", "broadcasts apply as they are once another player takes the speaker"

### One Speaker Reported At A Time
- Input: `speaker`, `speakerRemoved` and `error` messages from a room that sends changes one speaker at a time.
- Steps: the messages are read and applied to the local list.
- Result: the speaker is replaced in place or added at the end, or removed; unreadable messages are ignored; a speaker being edited keeps its local name and sound until its save is refused.
- Test: `tests/speakerSave.test.ts` → "room messages for one speaker are read and applied to the list", "a changed speaker that is being edited here keeps the local sound"

### Walking Is Sent Twenty Times A Second
- Input: a player walking for one second, reporting its position all the time.
- Steps: the throttle sends the latest position every 50 ms.
- Result: 20 `move` messages in that second.
- Test: `tests/moveChannel.test.ts` → "a walk is sent 20 times a second"


### Walk Start Does Not Pause
- Input: the first position of a walk, one frame of travel, with no newer one yet.
- Steps: run `followStep()` for several frames.
- Result: the copy moves every frame, for at most 70 ms of walking past the position.
- Test: `tests/follow.test.ts` → "walks on past the newest position, so a walk does not pause after its first report", "goes no farther than the lead when nothing new comes, at any frame length"

### Error After Walking On Is Blended
- Input: a copy that walked on, then a position behind it on the same line, a 90 degree turn, or a stop.
- Steps: follow the new position.
- Result: on the same line it does not step back; after a turn it walks to the new position and on in the new direction; after a stop it returns to that spot. None of these jumps.
- Test: `tests/follow.test.ts` → "does not step back to a new position it has already walked past on the same line", "turns toward a new direction and walks on that way", "returns to the spot where the sender says it stopped"

### No Walking On Without A Walk
- Input: a stop mark, a tackle speed, a knocked-down or acting character, a sender without speed, a far position, a position at the garden edge.
- Steps: follow it for several seconds.
- Result: the copy ends on the position, and never leaves the garden.
- Test: `tests/follow.test.ts` → "does not walk past a stop, a tackle, a held character, an old sender or a jump", "stays inside the garden"

### Walk End Is Sent At Once
- Input: a walk that ends between two sends.
- Steps: `stop()` is called, twice.
- Result: one reliable `move` with the final position and `stop: true`; nothing when there was no walk.
- Test: `tests/moveChannel.test.ts` → "the end of a walk goes out at once as a stop, once"

### Watchers See A Structure Discarded
- Input: a room, one player throwing away a carried chair or lantern, another watching.
- Steps: the thrower sends `action` `discard` with the structure's kind and id as the animation starts; the watcher draws it with that structure's look from its own layout.
- Result: the watcher sees the discard animation with the lantern's light or the chair's facing, then the structure is gone. An earlier version drops the message and sees it vanish as before.
- Test: `tests/moveChannel.test.ts` → "a structure discard is read without a look, so earlier versions drop it"

### Waves Follow Another Players Put Down
- Input: a room, one player carrying a speaker away from its place and putting it down, another watching.
- Steps: the watcher receives `release` with the spot and plays the put-down.
- Result: the speaker's waves are at the holder while carried and at the spot from the start of the put-down, never at the old place and never twice.
