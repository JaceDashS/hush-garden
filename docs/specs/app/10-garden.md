# Garden

- Design: [Garden Design](../../design/app/10-garden.md)
- Scenarios: [Garden Scenarios](../../testing/test-cases/app/10-garden.md)

## Purpose

Hush Garden masks surrounding noise. The player walks a small quarter-view garden; each speaker plays noise that gets louder as the player comes closer. It is used with earphones to block out a room.

## Walking

- The garden is a 24 by 24 tile square drawn in quarter view with cute pastel vector art.
- The character moves up, down, left and right on screen, and diagonally when two directions are held.
- Walking, running and tackling move the same distance on screen in every direction, so going up or down the screen is as fast as going sideways.
- Keyboard: arrow keys or WASD. Releasing a movement key stops that direction regardless of Shift's release order. Focusing a text field or leaving the window clears held movement keys. A fresh press resumes keyboard movement. [Keyboard Movement And Focus](../../design/app/10-garden.md#keyboard-movement-and-focus).
- Touch or mouse: pressing anywhere on the garden shows a joystick at that point; dragging moves the character; releasing hides it.
- The joystick has two stages. A short pull walks, faster the farther it is pulled; past a dashed ring at about two thirds of the stick the character runs, and the knob turns mint. Running uses stamina like Shift; without stamina a long pull walks.
- The character cannot leave the garden. The camera follows the character.

## Parachute Spawn

- Entering a garden, the character drifts down from the sky under a striped parachute, swaying, and lands where it starts. A shadow on the ground shows the landing spot and grows as it comes down. The canopy folds and disappears after landing, and the name label appears.
- The character cannot move or tackle until it lands, about 1.4 seconds after entering.
- Players who join later also parachute in on everyone else's screen. Players already in the garden when you enter are drawn standing.

## Sprint Tackles

- With touch or mouse, push outward quickly to at least 95% of the radius and release within 250 ms to slide in the release direction. The push must start at or beyond the player's tackle start distance and gain at least 20% of the radius at four radii per second or faster. The default starts past the drawn edge at 120% of the radius, so the push reaches at least 140%. At 0%, a quick drag straight from the center can tackle. Steering at the same distance, pushing slowly, holding steady and easing back only stop movement on release. A mouse release can occur outside the garden or the window. Exhausted stamina blocks the flick.
- Above 75% tackle start distance, aim past the drawn joystick edge to gain the required distance. At 200%, the push starts at least two radii from the center and gains at least another 20% of a radius. [Sprint Tackles Design](../../design/app/10-garden.md#sprint-tackles)
- A slide icon appears in the center of the joystick base only while releasing would tackle. The knob keeps its walk or run look and the run ring stays dashed. The icon disappears when the gesture expires, the stick leaves a qualifying position or the character can no longer tackle. Ending or cancelling the drag hides the joystick.
- Keyboard: hold Shift to run and press Z while running (Shift + Z; ignored while typing). Walking, standing, exhaustion and cancelled touches do not trigger a tackle. There is no Run button: a long joystick pull runs.
- Starting a tackle spends 30 of the character's 100 stamina immediately, even on a miss. With less than 30 left, it spends the remainder and leaves the character exhausted.
- Example input — With the default tackle start distance and a 52 px radius joystick, hold your finger 63 px to the right of the center. Steps — Push farther right to 75 px in 50 ms and release. Result — The character tackles right and spends 30 stamina if available.
- A completed tackle input plays a short sliding sound even on a miss. A valid contact adds a soft impact sound. Nearby players hear each effect from its position. These sounds follow the game's master volume and mute and respect player blocks.
- The runner slides feet first in the current movement direction like a football slide tackle: the body leans back, the leading feet kick up a trail of dust, and a last cloud rises when the slide stops. Every player in the room sees the same slide and dust. In an online room that allows tackling, the first player hit falls and is stunned for 1.2 seconds. They cannot move during the stun and drop any speaker they are carrying.
- The private garden allows the slide for practice. In the web test garden, a slide can also stun another tab's player. The toy hammer button is temporarily hidden.

## Characters

- The player chooses one of ten characters on the title screen: bunny, cat, bear, frog, chick, fox, penguin, pig, panda and mouse. The choice is kept on the device. A logged-in player may also use a character of their own: [Character Images](30-character-images.md).
- Every character has a walking animation: while it moves, its feet step in turn, its body bobs, its arms swing and its ears sway. It stands still when it stops. No character is a single fixed picture.
- Other players are drawn with the character they chose, facing the way they move and walking while they move.

## Character Name

- A name is shown above every character, with the place under it in the public garden.
- The player can change the name in settings at any time, also while in the public garden.
- A name is 1 to 16 characters. An empty name means the account name, or "Guest" without a login.
- Names that could pass for staff or for the service are refused, also when written with spaces, symbols or look-alike digits: for example admin, administrator, moderator, staff, official, system, support, owner, operator, developer, GM, 관리자, 운영자, 매니저, 공식, and the service names.
- The server decides. A refused name at entry falls back to the account name instead of blocking the visit.

## Speakers And Sound

- A speaker plays either the synthesiser or one nature source. The synthesiser has noise (white, pink or brown); for a nature source its recording takes that place. Both have up to two oscillators and one equalizer.
- There is no overall speaker volume. The noise (or the recording) has its own volume, and each oscillator has its own volume, so each part is set on its own.
- There is no hearing distance setting. A louder speaker is heard farther away: its reach follows its loudest part (the noise or recording, or an oscillator) and grows evenly from 2 tiles at volume 0 to 11 tiles at full volume.
- A speaker is loudest next to it and fades smoothly to silence at its reach.
- The master volume starts at 100%. There, the default speaker two tiles away plays at about -12 LUFS and right beside the player at about -7 LUFS; loud speakers close by are rounded off by the limiter. No sample passes -1 dBFS, so the output never clips.
- Speakers in range are heard together. The mix is turned down as a whole only when it would be louder than one speaker at full volume.
- Speakers with the same sound are heard as separate sources: standing between them never crackles or sounds metallic.
- A speaker to the left on screen sounds from the left, and likewise for the right, but every sound (oscillators included) is still heard in both ears: the far ear is at most about 8 dB quieter. A speaker may be switched between stereo (the default) and mono: in mono, left/right panning is turned off and the speaker's sound itself is downmixed to mono.
- Low sound helps masking, so the default sound carries a low tone: oscillator A starts as a 55 Hz sine. There is no separate bass control.
- Sound never starts before the player presses a button.

## Nature Sources

- Ten nature sources, in the order the picker shows them: rain, stream, waterfall, reeds in the wind, airplane, campfire, waves, cafe, train and heartbeat. Thunder is one of the rain recordings rather than a source of its own; there is no wind chime.
- Each nature source has one or more recordings chosen by the user (rain, stream, waterfall, reeds, campfire, waves and train three each, cafe two, airplane and heartbeat one). Where the synthesiser chooses its noise colour, a nature source with several recordings chooses one of them, shown as Recording 1, 2, 3. A new nature source plays its first recording.
- The heartbeat is not a long recording but one beat played again and again at a tempo. Where the others choose a recording, it has a tempo from 40 to 120 beats per minute, 60 at first.
- Every recording is cut to 10 minutes. It is played as random sections of random length with a random number of random crossfades, so the listener does not notice it repeating. The recordings credit their makers where the license asks for it (the heartbeat is CC BY 4.0; the others are CC0).
- A new speaker is made as before. While it is held, the Sound tab of its controls chooses what it plays: the synthesiser or one nature source, shown as pictures. The held speaker turns into the chosen object at once.
- Each nature source stands in the garden as its own object with its own movement, not as a speaker cabinet: drops fall from the rain cloud, the stream flows, water falls, reeds sway, the airplane bobs with a spinning propeller, the campfire flickers and sparks, a sea wave rolls in and breaks on a small shore, steam rises from the cafe cup, the train rocks with turning wheels and smoke puffs, and the heart beats. Equal objects do not move in step.
- Every nature object shows its own sound volume (the recording's volume in the Sound tab; oscillators do not count). At 0% it stops: no rain falls, the stream lies still, no water falls, the reeds stand still, the airplane's propeller stops and it stops bobbing, the campfire goes out to bare logs with one line of smoke, the sea lies flat with no wave or foam, the coffee gives no steam, the train neither smokes nor rocks and the heart does not beat. Louder means more: more and faster rain drops (up to six), faster ripples with a second row from 50%, a wider waterfall that narrows toward 0%, reeds swaying wider and a little faster, a faster propeller and bigger bobbing, bigger flames and up to four sparks, taller and faster waves that break harder, with foam from 30% and flying drops from 60%, more and faster steam (up to three wisps), more smoke puffs and faster rocking and wheels, and a stronger heartbeat. The heart beats once (lub-dub) per beat of its Tempo setting, so 60 BPM is one beat a second and 120 BPM two. Carried objects show it too. The sound picker always shows them at rest.
- A nature source has no oscillator by default. Changing the source always keeps the Sound tab volume (noise or recording) and the equalizer. Going from the synthesiser to a nature source empties the oscillators; between nature sources they stay; going back to the synthesiser keeps them and uses the default noise.
- Like speakers, nature sources are lifted, carried, put down and discarded, and send sound waves in a colour of their own over the area they reach.
- The recordings are not part of the app or web download. When some are missing on entering a garden, the player is asked whether to download them, with their size, and can tick "don't ask again". Download fetches all of them (about 230 MB) from the platform server and keeps them on the device; later visits only check for changes and download changes without asking. Later without the tick asks again on the next entry; with it, it does not ask. The settings always offer the download while it is not complete. Until every file is there, nature sources cannot be chosen and are not heard at all (oscillators included); placed ones are still drawn with their waves. Synthesiser speakers play from the start.
- While downloading, the garden status turns entirely into a gauge, with no text or numbers, and turns back when done. If the download fails, the status says so, nature sources stay unavailable, and entering a garden again tries again. Without a connection, a complete earlier download is used.
- The public garden accepts nature sources too.

## Oscillators

- A speaker has at most two oscillators, named OSC A and OSC B. The player adds and removes them.
- Each oscillator is a panel in the manner of synthesiser panels: a display that draws its wave, four picture buttons that choose the wave (sine, triangle, square, sawtooth; pictures, not words), and two knobs: frequency (20 Hz to 8 kHz) and level.
- A knob is turned by dragging up or right to raise and down or left to lower.
- A sound saved while speakers still had a bass drone keeps its low tone: the drone becomes a sine oscillator of the same loudness in front of the others, and anything beyond two oscillators is dropped.

## Sound Shadows

- Every speaker always shows its sound on the ground as concentric sound waves: rings that keep spreading from the speaker and fade out at the speaker's reach, over a faint fill of the area it is heard in. Each speaker sends its rings at its own uneven pace, so the speakers never pulse in step. No mode has to be switched on to see it.
- The waves have the colour of the noise: brown for brown noise, pink for pink noise, white for white noise. A nature source has a colour of its own, such as blue for rain and orange for the campfire.
- A louder speaker is heard further away, so its waves spread wider, and they are brighter. A silent speaker sends none, and its waves start again from the speaker when it sounds again, however fast the volume changes.
- Where waves overlap, their colours blend.
- The synthesiser speaker cabinet shows the same artwork at every listening distance.
- A held speaker's shadow moves with the character.

## Equalizer

- The equalizer and the low and high filters are one control: a single curve with three points, in the style of graphical parametric equalizers. A new speaker starts with a low boost, a bell and a high boost.
- Every point can be switched to any of five filter kinds: bell, low cut, low boost (low shelf), high boost (high shelf) and high cut. Every kind has a Q.
- The curve is drawn on a graph of frequency (20 Hz to 20 kHz, by octave) against gain. Each point is numbered on the curve. Dragging a point sideways changes its frequency and dragging it up or down changes its gain. A cut point only moves sideways.
- Selecting a point shows its filter kind as choices and its Q on a knob.
- With a mouse the grab cursor shows only over a point that can be grabbed.
- A spectrum analyser is drawn behind the curve: the live spectrum of the held speaker after its equalizer, or of the whole mix when that speaker is out of hearing range.
- The selected point's number, kind, frequency and gain are shown under the graph.

## Handling Speakers

- There is no edit mode and no edit button in the top bar. A speaker is handled with the character's hands.
- Lift: when the character stands within 1.6 tiles of a speaker and its hands are free, a "lift" button appears beside that speaker. Pressing it lifts the speaker overhead.
- While holding, the character walks as usual with both arms up, and the speaker's sound and shadow move with it. Two buttons appear beside the character: "put down" and "edit".
- While a speaker is lifted or put down, its sound and its waves move along the ground with it, by how far it has moved sideways toward or away from the character; raising it overhead does not move them.
- A speaker shows its real state all through every animation, for the player and for everyone watching: its own volume (so a silent campfire stays out), its heartbeat tempo, its light and, for a blocked owner's speaker, grayscale with no light. While another player puts one down, only the speaker in their hands is shown until it reaches the ground.
- Lifting starts on the speaker exactly where it stands and putting down ends exactly where it will stand, so neither moment jumps. The speaker keeps its full size while held and while moving. Put down plays the lift animation backwards and places the speaker one step in front of the character.
- Edit opens the sound controls in the same panel used for structures. It slides in from the right on wide screens or up from the bottom on narrow screens, and slides back out when closed. The garden resizes with the panel. With reduced motion the change is immediate. A speaker can be edited only while it is held; putting it down or discarding it closes the controls.
- Make — Choose Speaker from Build to play the character's making animation. When it ends, a new speaker with the default sound is in the character's hands.
- Discard — While holding a speaker, Build becomes a trash button with a localized Discard speaker label and tooltip. Activating it plays the character's discard animation and removes the speaker when the animation ends. See [Handling Speakers design](../../design/app/10-garden.md#handling-speakers).
- Each of the ten characters has its own making animation and its own discarding animation, twenty in all. For example the chick lays an egg that hatches into a speaker and pecks a speaker to crumbs; the penguin slides away on its belly and comes back pushing one, and slaps one away over the ice.
- The character cannot walk or start another action while an animation plays.
- In the public garden only players who may edit see these buttons. Other players see the result (a speaker appearing, moving or disappearing), not the holding or the animations.

## Speaker Presets

- The speaker controls have a fourth tab, Presets, that keeps up to five speaker sounds by name. Signed-in players keep them on their account and see them on every device; without a login they stay on the device.
- A new name with Save in the tab's top row adds the sound being edited; an existing name there replaces that preset's sound.
- Every saved preset shows its name with a pencil and three buttons: Load, Save and Delete. Load applies the preset's name and sound to the held speaker. Save overwrites that preset with the sound being edited, keeping its name, after a confirmation popup (Overwrite or Cancel). Saving a new preset under a name that already exists asks the same way. Delete removes it.
- The pencil turns the name into a field; Save keeps the new name, Cancel keeps the old one. A name another preset already has is refused with a message.
- Design: [Speaker Presets](../../design/app/10-garden.md#speaker-presets)
- Example: Input "Rain" and "Fire" are saved and the player is editing a louder rain. Steps: press Save on "Rain", then the pencil on "Fire", type "Rain", press Save. Result: "Rain" now plays the louder rain; the rename is refused with "A preset with that name already exists" and "Fire" keeps its name.

## Speaker Controls On A Phone

- Every speaker control works with a thumb on a phone as well as with a mouse.
- The controls are three tabs so each fits a phone screen: Sound (source, noise colour for the synthesiser, and the noise or recording volume), Oscillators (each with its own volume), Equalizer. A nature source has the same three tabs.
- While a slider, a knob or an equalizer point is dragged, the page does not scroll.

## Top Bar And Menu

- Top left — Build opens the creation menu. When the player holds a speaker or structure, a centered trash icon replaces Build at the same width and height as the Build button. The icon lid opens on hover or while pressed on touch devices. Reduced motion switches the lid position immediately. The lid stays closed while the button is disabled. The button has a localized accessibility label and a web tooltip for the held item.
- Top centre: the garden name, the number of visitors in the public garden, and the number of speakers heard.
- Top right: a sound button, then a menu button (three lines).
- Below 820 px, the first click or tap on the sound button smoothly extends its own container downward to reveal a vertical master volume slider. A subsequent press toggles sound; pressing outside folds it back. On wider screens, mouse hover extends the container left to reveal the horizontal slider, and pressing toggles sound. The M key still toggles sound on web and desktop, without a shortcut hint. Its picture shows waves while sound is on and a cross while it is off.
- Screens are prepared before they are shown, so a half-drawn state never flashes: the menu is kept laid out while closed and opens at once, with all three of its sections laid out so switching sections is instant; the speaker editor and other panels appear only once laid out; the editor keeps all three tabs laid out so switching tabs is instant.
- Entering the public garden sends a random device id (kept on the device; per tab in a browser). If the app was killed without closing its connection and comes back, the server replaces the character left behind at once. When a newer visit from the same id takes over, this one shows a notice and does not reconnect.
- Escape opens the menu and closes it, or any other open panel, again (web and desktop). The menu always opens on Settings.
- The menu holds everything else in three sections: Settings (master volume, nearby chat cue, chat notifications, tackle start distance, nature sound download, language, floating bubble, character name, character, custom characters and chat colour), Garden (account in the public garden, presets in the private garden, and leaving the garden) and About (platform links, guide, privacy policy, feedback and, in the test garden, developer options).
- On a wide screen the menu is up to 760 px wide, lists the sections in a column on the left and lays Settings out in two columns: sound, controls, nature sounds and language on the left; name, character and chat colour on the right. On a narrow screen the sections are a row of buttons above a single column.
- Example: Input — A desktop browser 1280 px wide in the private garden. Steps — Press Escape, then choose Garden. Result — The menu opens on Settings with two columns of settings; Garden shows Presets and Leave the garden.
- Under Controls, Tackle start distance ranges from 0% to 200% of the joystick radius in 5% steps. The default is 120% and applies when there is no valid saved choice. The slider changes only the joystick tackle gesture. The dashed run ring stays at 65%, and the keyboard shortcut is Space while running.
- On web and desktop, Controls also shows a Keyboard shortcuts button (`settings-shortcuts`) that opens a grouped shortcut reference dialog (Move, Objects, Menus), closable with its Close button or Escape; the button is hidden on native phones.
- On web and desktop, `-` and `=` zoom out and in using the same steps as the mouse wheel (ignored while typing).

## Languages

- The screens are in Korean, English, Japanese or Chinese (simplified). The player chooses in settings; the choice is kept on the device.
- Until the player chooses, the device language is used, or English when the device uses another language.

## Private Garden

- Works with no network, no login and no location consent.
- The player makes, carries, tunes and discards speakers (at most 24).
- Built-in presets give ready layouts; the first one is the starting garden.
- The player saves the current layout as an own preset (at most 20; the same name replaces), applies and deletes presets.
- Reset returns the garden and the own presets to the first-run state after a confirmation.
- Everything is kept on the device only.

## Test Garden

- Only when the app runs from the development server, the first screen also offers a test garden. The Vercel site and release apps never show it.
- It works like the private garden but keeps its own speakers, so testing never changes the private garden.
- It opens muted, exactly as if M had been pressed once on entry: the sound button shows muted and M or the button turns the sound on. The master volume setting is unchanged.
- In the web development build, players who enter Test Garden in tabs under the same browser profile and origin can see one another move and tackle each other. Player names show a short tab identifier. Speaker edits are local to the open tab until it reloads its saved garden.
- Players in the web test garden can send nearby chat without signing in.
- In the test garden nature sources can be chosen before the recordings are downloaded (or when the download failed or was declined). They are drawn and light the night like any nature source but stay silent until the recordings are on the device; a note under the source pictures says so.
- Labels of things only the test garden shows end in "(test)" in every language: the Developer options group, the Time slider and the test garden notification note. Its menu adds developer options under About: download the nature sounds again from scratch (asking again), show a temporary notice, fetch the platform notices again (showing them again), and show a short message.
- The test garden has no clock: it opens at 00:00 (night) and its time of day changes only with the Time slider at the bottom of the screen, above the chat, in 5-minute steps. The light, the sun and the moon follow the slider at once.

## Notices And Messages

- Everything the app tells the player appears as one kind of toast that slides down from the top of the screen; there are no other alerts or message strips.
- Notices published on the platform for Hush Garden (or for every app) are fetched on entering a garden. They carry a "Notice" label, stay about seven seconds or until tapped, and each is shown once per app run; several follow one another.
- The app's own short messages (a refused action such as a full garden, sound that could not start, a failed delete or logout) have no label and stay about three and a half seconds.
- While the public garden's connection is lost or taken over by another window, a toast says so and stays until that is over; other toasts show before it and it comes back after them.
- Failing to fetch notices never disturbs the garden.

## Public Garden

- One garden shared by everyone, served by the jace-s API.
- Entering needs location consent. The consent card says what is used and that chat is recorded.
- With device location permission the place is the city nearest to where the device is now; a position remembered from earlier is not used. Without permission or a present position it is estimated from the internet address. Coordinates are rounded to about 1 km before they leave the device. Coordinates and the internet address are never shown.
- The city-level place is shown above every character.
- Guests can walk and listen. Chat needs a jace-s account login.
- Speakers can be made, moved, tuned and discarded only by an administrator or an account or role granted the edit permission. Others do not see the speaker buttons.

## Room Connections

- In a room, every player sees the others move, chat, tackle and handle speakers, whatever network each one is on (home Wi‑Fi, mobile data, a company network).
- Players connect directly to each other when their networks allow it. Otherwise the jace-s server passes their messages on. Players see no difference and no message about it.
- Guests cannot chat on either path.
- Design: [Room Message Delivery](../../design/app/10-garden.md#room-message-delivery)

## Default Room

- The room list always starts with one default room (Default Garden / 기본 정원), marked "Always open", even when nobody is in it. It is a room like the others: players connect to each other directly or through the server as in [Room Connections](#room-connections).
- It stays when the last player leaves, with its speakers where they were. A server restart or update brings it back with the starting speakers.
- The first signed-in participant becomes host. When they leave, the earliest remaining signed-in participant succeeds them. Guests can enter an unhosted room, and the next signed-in participant becomes its host.
- The default room's host can configure speaker access. The default is All signed-in players. Capacity and tackling stay fixed, and the room retains its speakers when empty.
- Design: [Default Room Design](../../design/app/10-garden.md#default-room)
- Example: Input two players move a speaker in the default room and both leave. Steps: later a third player opens the room list and joins it. Result: the default room is listed first with 0 players, and the moved speaker is where they left it.

## My Room

- Each signed-in account may keep at most one saved room, shown as "My garden" (내 정원). Guests cannot create rooms and have no saved room.
- Every room a player creates is their saved room. The lobby has one My garden slot: without a saved room it is the "Create my garden" (내 정원 만들기) form with no save option; once the garden is created the same slot turns into the "My garden" card with inline rename (pencil button → Input with Save/Cancel, working whether the garden is running or closed), Open, and Delete (with confirmation). No second card appears.
- Only the owner can open their saved room when it is not running. If it is already running (other players stayed after the owner left), Open joins the running room instead of restoring a second copy. When closed, a saved room is not listed in the public room list.
- Saved state includes all placed speakers, chairs, and decorations (guest-owned objects transfer to the owner; signed-in accounts keep ownership), room settings (name, visibility, max players, interaction, edit access, time of day), the reserved invite code, ban list, and edit approvals. Members, seats, held state, guest blocks, and chat are not saved.
- The server saves the room when the owning account's last connection leaves (disconnect, leave, or kick — not a duplicate-connection replacement, regardless of current host) and on graceful server shutdown while the owner is inside. Changes made after the owner leaves are not saved unless the owner returns and leaves again.
- The saved room is kept until deleted from the lobby (if running, it continues as a temporary room) or until the account is deleted. Inside a room, the top-bar button and panel are titled "Garden info" / "Garden settings & members" (정원 정보 / 정원 설정 및 참가자); inside a saved room, the panel shows a "Saved garden" note, and the host of any non-permanent room can rename the garden there (Input + Save).
- Design: [My Room Design](../../design/app/10-garden.md#my-room)
- Example: Input — A signed-in player presses "Create my garden", places a lantern, and leaves. Steps — The player returns to the lobby, where the create slot now shows the My garden card, and presses Open. Result — The room reopens with the same invite code, settings, and lantern, and shows the "Saved garden" note in the room panel.

## Nearby Chat

- A message appears as a speech bubble above the sender for 6 seconds, to players within 10 tiles.
- One Enter sends the message, also when typing Korean, Japanese or Chinese with the last character still being composed.
- A nearby message must be noticeable without breaking the masking, so no notification sound is played. The default cue keeps volume and bass and briefly darkens the tone of the noise (about 0.3 s with 0.05 s fades), deeper when the sender is closer and leaning toward the sender's side. On phones a light vibration accompanies it.
- Settings offer two alternatives: a short volume dip, or no cue.
- Chat notifications are enabled by default. In a regular room, a browser tab or installed desktop window in the background requests a notification for an incoming nearby message, even with garden sound paused. Browsers need site permission. Turning the setting off stops these requests.
- Test Garden also attempts delivery while focused. Browser and desktop settings offer a test notification that works with the window focused. Browser settings show how to allow notifications and desktop settings explain where the system can suppress them.
- If an eligible notification request fails, show the incoming message in an in-game toast and mark the background window's title until the player returns to it. In Test Garden, the title mark also appears for a failed request while focused and clears on interaction.

## Platforms

- One codebase builds the web app (hosted on Vercel), the Android app and the Windows desktop app. The iPhone app is configured but not built yet.
- In the phone apps sound keeps playing while the app is in the background or the screen is off, with play and pause on the lock screen. A phone browser tab may be paused by the system; background play needs the app.

## No Text Selection

- Dragging across labels, buttons or the garden on the web never selects text, so a drag that moves a knob or the character does not highlight words. Text fields (name, chat) stay selectable and copyable.
- Design: [No Text Selection](../../design/app/10-garden.md#no-text-selection)

## Example

- Input: A player in the private garden stands 2 tiles from a new brown noise speaker (noise volume 0.7, OSC A volume 0.5), then walks 10 tiles away.
- Steps: The loudest part is the noise at 0.7, so the reach is `2 + 9 × 0.7 = 8.3` tiles. Each part is heard at its own volume times `(1 - distance / reach)²`.
- Result: About 58% of each part's volume at 2 tiles, silence beyond 8.3 tiles; the brown shadow on the ground ends there too.

## Desktop Chat Focus
- Desktop web chat focuses when available and after sending. Enter sends without losing focus. Phones retain manual focus.
- Example: Input an authenticated PC player; steps send nearby chat; expected result the empty chat field stays ready for the next message.
- Design: [Desktop Chat Focus](../../design/app/10-garden.md#desktop-chat-focus).

## Account Character Name Restore
- Public garden entry after login restores the account nickname instead of the device nickname. Explicit online name changes persist on the server. Private gardens and guests retain device settings.
- Example: Input a second device with an old name. Steps: Log in and enter the public garden. Expected result: The saved account nickname appears.
- Design: [Account Character Name Restore](../../design/app/10-garden.md#account-character-name-restore).

## Compact Top Bar

- Below 820 px, hide the centre garden status pill to leave room for speaker creation and the sound and menu buttons.
- Scenario: Input: 390 px viewport with speaker creation available. Steps: enter the garden, press the sound button, adjust the vertical slider, then press outside. Result: the centre pill is absent; the same button container smoothly extends downward and folds back after the outside press.
- Design: [Compact Top Bar Scenario](../../design/app/10-garden.md#compact-top-bar-scenario).

## Speaker Editing And Player Blocks

Under Editing other players' speakers, the host can choose Host and approved players, All signed-in players or Everyone. In the restricted mode the host grants or revokes permission from the participant list. Signed-in participants can create, move, tune and delete their own speakers in every mode. The host has edit permission for every speaker.

Tapping another character opens Character info with that character's name, region and participant type. A signed-in player can block any other participant. Both views show the other character and their speakers in grayscale, silence those speakers and incoming chat, and stop tackles between them. Each player can remove only their own block. Account blocks carry across rooms and sign-ins, and guest blocks stay within the room.

- Input — Two players have each blocked the other.
- Steps — One player opens Character info and selects Remove my block.
- Result — The other player's block keeps both views in grayscale and muted.
- [Design](../../design/app/10-garden.md#speaker-access-and-player-blocks).

## Emotes

Open emotes using the button near chat, which shows a single smiling face in its centre, or Q on a keyboard. The keyboard shortcut applies while playing outside text fields. In the picker, use Left or Right to choose between joy, sweat, surprise, sadness and heart. Enter sends the focused option and Escape closes the picker. Either returns keyboard focus to the emote button. Starting a scene gesture, focusing chat or opening another panel dismisses the picker.

Each choice opens as a separate animated bubble above the composer. The chat log, input field and draft keep their positions and contents while the bubbles open, stay open and close. Reduced motion shows the bubbles immediately.

The icon appears briefly above the character and beside any active chat bubble. Sending the same emotion again after the cooldown replays its appearance. While a repeat is on cooldown, the picker remains available and its choices are temporarily dimmed. When the system requests reduced motion, the icon appears without animation. Room participants, including guests, can share the fixed icons. Player blocks hide the other participant's emotes and the chat log stays free of emote entries. The offline garden shows the player's own emote.

- Input — A guest in a room opens the emote button and chooses Sweat.
- Steps — Watch the guest's character from another participant's view.
- Result — Sweat appears above the character and disappears on its own.
- [Design](../../design/app/10-garden.md#emote-overlays).

## Building Structures

Build opens an anchored dropdown with Structures and Speaker. Speaker starts the speaker creation animation. Structures immediately builds a uniformly random chair, planter or garden lantern from the kinds the player can build within the garden's limits. The character ends holding an unnamed object. Lanterns start lit and chairs face their usual direction. If every available kind is at its limit, the garden shows the existing limit message.

The choice bubbles animate in sequence. Reduced motion shows them immediately. On web, B toggles the menu outside text fields, Up and Down move focus, Enter selects, and Escape closes the menu. Ground gestures, chat focus, other panels and the emote picker dismiss the dropdown.

Each structure has a nearby action. Only the nearest structure within reach shows its actions, as a row of separate bubbles below it, so close structures never stack buttons. Players can carry and tune speakers, sit on chairs, water planters and switch garden lanterns on or off. Sitting and watering are available to guests. Lifting, moving, removing and changing a lantern follow existing room edit permissions. Watering briefly shows droplets to the participants. Lantern state is kept with the layout and shared with late arrivals.

When Lift is available, its green button appears on the left of the action row; the other actions (sit, water, switch the light) are white buttons. E lifts the nearest speaker or structure that shows Lift and puts down what the character holds. F performs the nearest object's interaction: sitting, standing up, watering or switching the light. While holding a speaker or structure the player may edit, F opens its editor and pressing F again closes it, keeping a typed name like Escape does. On the web the buttons show their keys, such as Lift (E), Put down (E), Edit (F), Sit (F) and Turn off (F).

A lit lantern or a sounding campfire keeps lighting the night while it is being lifted or put down; its light moves smoothly with the object from the ground to overhead and back, without jumping.

A player can carry one structure at a time. An occupied chair cannot be lifted or removed, and a chair being carried cannot be used as a seat. Standing, being knocked or leaving the room clears occupancy. Disconnecting returns a carried chair or decoration to its last placed position or its creation spot if it has never been put down. An older server continues to offer the interactions it supports. Private seating and watering are transient. Speaker presets affect speakers, and garden reset clears placed structures.

Making a chair, planter or lantern plays the character's speaker-making animation with the selected object. When it ends, the character holds the structure overhead. Put down remains in the action bubbles and places the structure at the chosen spot. The top-left trash button has a localized Discard structure label and tooltip, plays the character's discard animation, and removes the structure when the animation ends. In rooms, discarding requires room support and server permission. Other players see the same discard animation.

Edit opens the same right-side panel or bottom sheet used for speakers. The pictures at the top let the player change the kind while keeping the object's name and position. Choices whose collection is full are disabled, and a converted lantern starts lit or a converted chair faces its usual direction. The editor offers the name, a Flip horizontally button for chairs, and for lanterns a Turn on or Turn off button and a brightness slider where applicable, under the existing edit permissions. Kind changes work in private and Test Gardens and in rooms whose server supports them (everyone in the room sees the held object change); with an older server the pictures are hidden in rooms.

Submit the name, leave the field or close the editor to apply it. The flip and light buttons apply as soon as they are pressed. The brightness slider applies while it is dragged, so the light grows and shrinks live; in a room the other players see it update a few times a second and end on the released value. A character sitting in a flipped chair faces the other way. Putting an object down, discarding it or losing it or edit access closes the panel.

Lifting a placed chair or decoration plays the same pose and timing as lifting a speaker, with the selected object rising from the ground. After creating or lifting a structure, the character can walk while holding it overhead. Put down plays the reverse motion and lowers the structure from the character's hands onto its new spot. Participants see it settle in the same place. With reduced motion, placing is immediate. Rooms advertise in-hand building and discarding support separately.

Room seating waits for the server and displays a pending state followed by an occupied or unavailable message when it fails. On acceptance, the character takes a short step toward the chair and settles onto the seat. Nearby participants see the same transition for built-in and custom characters. Movement interrupts the approach and releases the chair. With reduced motion, the character takes the seated pose immediately. Seated players cannot tackle or lift. On web, F performs the nearby interaction and stands up.

- Input — A player in a private garden opens Build with B and chooses Structures.
- Steps — Open Edit on the held structure and choose Chair. Put it down, sit with F, then walk away. Build again, choose Planter in Edit, put it down and apply a speaker preset.
- Result — The dropdown closes cleanly on selection, the character sits on the chair and stands immediately on movement, and the chair and planter survive the speaker preset change.
- [Design](../../design/app/10-garden.md#building-structures).

## Time Of Day

The garden is clear by day, turns warm at sunrise and sunset, and darkens to a deep blue at night. The change is gradual and checked about every 30 seconds. A new time setting applies immediately.

- Private and test gardens follow the device's own clock.
- A room starts on the host's clock. The sky follows the current host's time zone. If no zone is available, each player sees their own clock.
- The host can choose Host's clock, Runs from a time or Fixed time in the room panel. Running time advances from a selected time and wraps at midnight. Fixed time holds at the selected minute. The host can set these times with a 24-hour slider in 15-minute steps; the garden follows the slider while it is dragged, as in the test garden, and the other players see it update a few times a second. The panel is wide enough to show the three modes on one line; on a narrow screen (a phone) the modes are one button that moves to the next mode on each press (Host's clock → Runs from a time → Fixed time → Host's clock). A host change preserves the mode and any selected time. The host of the permanent default room can set it too; there it lasts until changed, also across server restarts.
- Night (20:30 to 05:00) is darkest. It brightens from 05:00 through a blue and then warm dawn to full day at 08:30, stays clear until 16:30, and darkens through a warm sunset and a purple dusk to night at 20:30.
- The sun rises at 06:00 near the field's left end, is highest around 12:15 and sets near its right end at 18:30, turning orange when low; then the moon rises on the left and sets on the right at 06:00, highest a little after midnight. They move behind the field: they come up from behind it and go down behind it, with no fading. Their rising and setting points lie a little inside the field's ends and a little below its corners so the field can hide them, and their path is never higher than the half-ellipse whose diameter joins the field's ends. They zoom and scroll with the garden, follow the same clock as the light (device, host or room setting), stay bright at night and never take taps.
- A lit garden lantern clears the darkness around it in a soft oval and adds a warm glow. The pool grows stronger as the garden darkens: faint at dusk, full at night, none by day. Each lantern has its own brightness from 10% to 300% in 10% steps, starting at 100%. Higher brightness makes the pool wider and stronger. A switched-off lantern keeps its brightness setting. A lit lantern held overhead lights the ground around its carrier.
- A campfire speaker casts a steady orange pool when placed and unmuted or when held overhead. Its light follows its volume (its loudest part): silent gives no light, half volume lights like a lantern at 100%, and full volume like one at 200%.
- Buttons beside objects and the character (lift, put down, edit and the structure actions) stay bright at night.
- Input — A room whose host is in Seoul, joined by a player in Berlin at 21:00 Seoul time (13:00 in Berlin), with one lit lantern.
- Steps — Both players look at the garden; the host switches the lantern off, then leaves so the Berlin player becomes host.
- Result — Both first see a night garden with a warm pool around the lantern. Switching it off removes the pool. After the host change both see an afternoon garden.
- Design: [Time Of Day](../../design/app/10-garden.md#time-of-day). Test cases: [Time Of Day](../../testing/test-cases/app/10-garden.md#time-of-day).
