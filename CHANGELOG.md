# Changelog

## 1.1.9

Ships with Core 3.5.5 (Mark V).

- Settings follow Core's design: with Core 3.5.1 or newer, every switch in Assemble's settings (Status, Sound,
  Notifications, Video, General) is drawn with Core's own plugin kit, so it looks and moves exactly like Core's
  settings: a row straight on the starfield, Core's grey plate and crimson bar when selected, Core's crimson switch.
  Without Core, Assemble keeps its own switches in the same colours.
- The game/voice balance under the call shows the Steam icon in Core's grey instead of Steam's blue.

## 1.1.8

Ships with Core 3.4.25.

- The expanded view (Direct messages, servers, the call) shows Core's slowly drifting starfield behind it again. On the
  TV it had gone plain black: Assemble hid its own stars as soon as Core said it would draw them, even when Core's
  stars never appeared. Assemble now steps aside only while Core's stars are really on screen.
- Assemble no longer uses a kind of style rule that Steam re-checks on every change on screen, which Core found
  making the Library stutter. The rows, the tab line and the spacing between settings look the same.

## 1.1.7

Ships with Core 3.4.24.

- The expanded view (Direct messages, servers, the call) closes when Steam moves to another page, so it no longer stays
  painted over The Collector's console page or the Store after you leave it. It still closes with B and the
  "Back to panel" button as before; an ongoing call, Go Live or stream is not touched.

## 1.1.6

Ships with Core 3.4.23. Quick Access, from the TV photo of 3.4.22: the title fits, and the last light blue-grey boxes
are gone.

- The Quick Access title is the Assemble mark and "Assemble" only, so it no longer shortens to "Assem...". The status
  pill beside it is gone: the status dot on your name row just below shows it, and the status picker is there.
- The tabs, Servers / DMs, the list tools, the server rows, the account row and the expanded-view button still showed
  as light blue-grey boxes on the TV: another stylesheet painted Steam's buttons over Assemble's own look. Their look
  now comes from Assemble's controls stylesheet, which outranks it, and is there from the first frame.
- Voice / Text / Config are text only, at rest and focused: one short crimson line (28 x 3 px) under the open tab, or
  under the focused tab while you move along the row. Never a box, never two lines.
- Servers / DMs is a slim switch on a faint track; the chosen part is tinted crimson, the focused one takes Core's
  grey plate with the short crimson line.
- Sort and refresh are compact (32 px) gunmetal buttons; focused, the grey plate with the short crimson line. The same
  for the reorder and hide buttons and the status picker.
- Server, folder, channel and conversation rows sit straight on the starfield over thin lines; focused, the grey plate
  #4B545D with Core's 3 px crimson bar in the left margin. An open server keeps the bar alone.
- Your name row and the expanded-view button are compact (44 px). The name row has no box; focused, Core's grey
  plate and crimson bar. The expanded-view button is compact gunmetal with Core's compact focus.

## 1.1.5

Ships with Core 3.4.22. Core's Option B look in the expanded Discord view and in Quick Access: rows sit straight on
the starfield with thin dividing lines, and the solid dark boxes are gone.

- Lists (conversations, friends, servers, events, settings, the club page and every Quick Access list) have no box
  behind them: each row stands on the stars over a faint 1 px line, which disappears while the row has the focus.
  Only small buttons, the call tiles and the voice strip keep a see-through dark fill.
- Focus follows Core everywhere: a wide row turns grey with Core's crimson bar in its left margin; small buttons and
  tabs turn grey with a short crimson line underneath. Primary buttons (Send, Disconnect, Join the last channel, Log
  out) rest dark gunmetal and turn flat crimson with a short white line when focused. No rings, no gradients, no glow.
- Switches are Core's: crimson with a white knob when on, dark gunmetal when off, fully rounded. Sliders are Core's:
  a thin 4 px track, crimson up to the value, a small round white knob.
- Discord's green (#3AD28A) now marks only what Discord marks green: online, speaking, live and calls in progress
  (status dots, the Live pills, speaking rings and tiles).
- Expanded view: the side panel has a light black veil and a thin line on its right, the Assemble mark in crimson with
  "ASSEMBLE by Eternal", green Live pills on Call (while you are in one) and Events (while one is live), and at the
  bottom a Voice Connected strip (Open, Mic, Deaf, Leave) above your avatar, status and name. Conversations show the
  person's status dot. Events are grouped under Live now and Upcoming. The call page has Mute, Deafen, Go Live and
  Disconnect in one row, the Game / Voice balance under them, and the people as a three-column grid of tiles that
  turn green while someone speaks. The club page lists Event, RetroAchievements username and Proof screenshot as
  clean rows.
- Quick Access: the tab title shows the Assemble mark, the name and your Discord status as a pill (green for
  Online). In a call, the voice strip is a compact see-through card with Mic, Deaf, Live (Go Live) and Leave and the
  Game / Voice mix under them; the members follow as rows. The Voice / Text / Config tabs are plain uppercase text
  over a faint line, with one short crimson line on the open or focused tab. Servers / DMs is a two-part switch
  instead of a drop-down.

## 1.1.4

- Expanded Discord view: when Core is not drawing its starfield behind the view, Assemble now draws Core's own
  starfield (the same stars and slow drift as Core's pages, from a copy of Core's generator) at the screen's full
  resolution, so it stays sharp on a 4K TV. It replaces the still, tiled pattern of a few dots. The stars hold
  still while a game runs or with reduced motion, are not drawn while the view is hidden, and step aside when
  Core's own starfield is already behind the view.
- Primary buttons follow Core's rule (the same in Armory, Awesome Mix and The Collector): Join the last voice
  channel, Watch a stream, the share buttons, Log out and its Yes, and the confirm-Delete chip no longer sit in
  crimson at rest. They look like Assemble's other buttons (Log out, Yes and confirm Delete keep crimson words),
  and only when focused turn crimson #E0314A with a short solid white line underneath (28 x 3 px, centred, 4 px up
  from the bottom, inside the button). No gradient, no ring. Mute, Deafen and other switched-on states keep their
  colour.

## 1.1.3

- Expanded Discord view, Core look: no large gunmetal boxes. Conversations, friends, servers and events sit
  straight on the starfield, and only the focused item takes the grey plate. Rows and side-panel entries have
  rounded corners (9 px), inset from the panel's edges; the open section shows Core's crimson bar in the row's
  left margin, clear of the text. The page title has one short crimson line under its start instead of the
  full-width underline and rule, and the thin line between the side panel and the page is gone.
- Compact controls take a short crimson line underneath, inside the box, never a bar at the side: the button
  that opens the expanded view, the Voice / Text / Settings tabs, the status picker, Mute / Deafen / Leave, the
  reorder and refresh buttons, pin buttons, Call, and the small buttons in lists. A tab shows one line only: the
  open tab's line and the focus line are the same line.
- Quick Access: the "Not in a voice channel" card and the in-call panel have rounded corners, and so do lists,
  rows and buttons (members, recent channels, settings rows).

## 1.1.2

- Quick Access: the button beside your name (it opens the expanded Discord view) shows its icon, a window
  with the Discord logo, instead of a blank white square. It is a raised button with rounded corners and
  says what it does to screen readers.
- The reorder and refresh buttons above the server list are the same size, with centred icons, and sit at
  the list's right edge instead of floating in the middle.
- Core's colours: crimson #E0314A and platinum #D6DCE4 replace the older crimson and steel everywhere; the
  smallest text (times, counts, labels) is at least 12 px.
- Core's focus look everywhere in Assemble: lists (servers, conversations, your name) show the grey fill with
  a crimson bar at the left; tabs, buttons, the Browse menu and the search field the grey fill with a crimson
  line underneath; a crimson or coloured button keeps its colour and takes a white line; screenshots and
  clips a crimson ring. Nothing lifts or glows any more.

## 1.1.1

- The Steam menu entry is now called **Assemble**, like the Quick Access tab (it still opens Discord).

## 1.1.0

First Eternal release: the Discord plugin is now **Assemble**, M2ljay's (Eternal) fork
for Core, based on Discord for Playhub by LoZazaMastro and Steamcord by Necrosiak.
Includes everything in 1.0.6 below.

- Shown as **Assemble** in Decky's Quick Access Menu; the incoming-call shortcut and
  the reload-after-update request use the new name. Discord itself is still called
  Discord (Steam menu entry, notifications).
- Installs into the `eternal-assemble` folder; the release ZIP is
  `Eternal-Assemble-<version>.zip` with a `.sha256` file, published from
  M2ljay/Eternal-Assemble. Core installs and updates it; the settings say "Updates
  are managed by Core."
- On first start, copies the settings (saved Discord sign-ins included), data and logs
  from the old `Discord` folders. It never moves, deletes or overwrites anything, runs
  once, and skips what Assemble rebuilds (the unpacked private client and its caches).

## 1.0.6

- Quick Access panel, Core look (fixes from the TV photos). Visual only: no
  behaviour, text or credit changes.
  - The "Not in a voice channel" card and the in-call panel are square
    gunmetal; 10 px stays for things that float.
  - Your status beside your name is a plain dot in its status colour, and the
    caret is the hint-grey chevron. The reorder and refresh buttons above the
    server lists are full-size raised squares (crimson bar under them on
    focus).
  - Voice / Text / Settings tabs have no box: the active tab is the crimson
    underline alone; a focused tab lifts and shows the same bar.
  - The Browse dropdown is drawn square gunmetal with steel text, raised with
    the crimson bar when focused (scoped to Assemble's own panel).
  - Forum and thread lists: one full-width search field under a one-line hint
    caption, with "+ New post" on its own full row lined up with it. Tag chips
    are square gunmetal with steel text (a chosen tag is raised with the
    crimson bar); a tag's own emoji is kept. Post titles are all left-aligned
    on one line with ellipsis, tags under them in hint grey and the reply
    count right-aligned in hint grey. The nested list no longer draws a
    crimson rule down its left side, and loses its extra indent.
- Expanded view, Core look:
  - The view is opaque. It sits in a black frame, so the Steam page behind
    the modal no longer shows through, even when Core treats the view as a
    host inside another one and clears it. Core's Starfield is drawn when Core
    hosts the view; otherwise the still star field on black.
  - No thin outline around the window (it keeps the 10 px floating radius).
  - Direct message rows: one gunmetal row with everything centred vertically;
    Call (or Join) is a raised square phone button inside the row, with the
    lift and crimson bar on focus, instead of a separate full-height block.
  - Side navigation: the selected item uses Core's selected style, raised
    with the crimson bar.

## 1.0.5

- Steam menu: follows Core 3.3.12's shared menu contract. An entry that hides
  native items (Core hides Friends & Chat) is never drawn — no more blank row
  after Library — and its native item stays hidden whichever plugin draws the
  menu, whether the hiding entry is in the shared `entries` map (Core 3.3.11)
  or in the separate `hiders` map (Core 3.3.12). While Core's own menu code is
  live and hiding something, Assemble adds its Discord entry to the shared map
  and leaves the menu to Core instead of taking it over on every reload; a
  hidden item comes back when its hider goes. Unregistering never removes
  Core's patch.
- Core look, second pass (board 3c, "Discord in Core's look"). Visual only: no
  behaviour, text or credit changes.
  - The expanded view is black with stars. Its root carries the class
    `assemble-core-page`, which Core can list as a page host to draw its
    animated Starfield inside; until Core marks it (`data-core-ui-host="1"`),
    a still field of faint stars stands in. The window floats, so it takes
    Core's 10 px radius.
  - Square side rail: black, gunmetal plus a 4 px crimson bar on the selected
    section, raised gunmetal on focus. No rounded pill, no crimson fill.
  - The page title carries the crimson underline of Core's tabs on a gunmetal
    rule; hints and section labels are hint grey small caps.
  - Rows (servers, channels, DMs, events, friends) and their highlights are
    square; a selected row is raised with the crimson bar. Server icons are
    square at rest (still round once open); icons without art are gunmetal.
  - Focus is Core's lift everywhere (a 2 px raise over a soft shadow, filled
    controls brighten; rows in scrolling lists keep still and show the crimson
    bar). The crimson focus ring is gone.
  - Voice status (Quick Access) is one floating gunmetal card: "Join last
    channel" is the crimson button, older channels and the mute/deafen/leave
    controls are square raised buttons.
  - Buttons, tabs and section headers are square; floating cards, toasts and
    overlays keep 10 px. The CAPTCHA warning uses the Core amber bar instead of
    a yellow box.

## 1.0.4

- Play Retro Games Club: `window.__eternalAssemble.openClubCompletion` (version 1)
  lets another plugin (Core) open a game's thread on the club's Discord server
  in the expanded view, focused on the message box, with the `/completed`
  options to send and a QR code that opens the thread in Discord on a phone.
  The server, the event's channel and the thread are found by name in what the
  Discord client already holds (no request); when the thread is unsure, the
  event's channel opens with the closest threads. Nothing is typed or sent:
  this view cannot run slash commands. `eternal_assemble_ready` fires on every
  registration. See `docs/CLUB-COMPLETION.md`.
- Chat: a message that starts with a command (`/completed`, `/shrug`) is not
  posted on the first Send; the composer explains Discord would post it as
  plain text, and a second Send posts it.

- Server lists: Discord's server stores are now found by several routes in
  turn (the 1.48 compatibility registry, Vencord's `findStore`, Vencord's
  `Common`, a method-signature search), and the route that worked is logged
  once. Without `GuildChannelStore`, channels are read from `ChannelStore`.
  If Discord has been loaded for a minute and the stores are still missing,
  the panel says "Discord's internals changed – update needed" instead of an
  endless "still starting up… retrying", and the log gets one line naming
  which route found what. The panels retry for about 90 s, then stop saying
  "retrying".
- Windows plugin updates: Decky stops the backend with TerminateProcess, so
  the previous install's private Vesktop could keep running. On start the
  backend now stops it when another build launched it (only processes from
  the plugin's own runtime folder; the user's Discord or Vesktop is never
  touched). A backend restart of the same build keeps it, and a call with it.
  `prepare_for_plugin_install` stops it right before an installer replaces
  the plugin.
- Diagnostics: bridge connections are numbered with their close time, and
  each injected client names its document, so a page reload is visible in the
  log.

- Rich Presence for retro games started by The Collector: Discord shows the
  ROM's title, its console and the time played instead of the Steam shortcut,
  with the cover when Discord knows the game. Only public metadata images are
  sent, never a RomM address. Settings > Discord status > "Show retro games from
  The Collector" (on by default); without The Collector nothing changes. See
  `docs/ROM-PRESENCE.md`.

- Windows: a Game ↔ Chat balance in the Quick Access voice panel, like the
  party chat mix on a PlayStation. Centre leaves both at 100 %; towards Chat the
  game's Windows audio session goes down, towards Game the private Discord
  client's. Only per-application session volumes change (never the system
  volume), only in a call while Steam runs a game, and they are put back when
  the call or the game ends, the slider is centred, or the plugin unloads (after
  a killed backend, on its next start). The position is kept between calls.
  Core Audio is driven through ctypes; no new native program. See
  `docs/VOICE-BALANCE.md`.

- Merge upstream Steamcord 1.45.2 to 1.48.2 (details in
  `docs/UPSTREAM-CHANGELOG.md`): Discord server folders, threads and forums,
  multiple Discord accounts (Settings > Account), settings split into six
  categories, Steam menu and notification hooks cleaned up on unload, Discord
  module lookups through one compatibility registry, GeForce NOW title and
  diagnostics fixes, video fullscreen fixes, and local-service hardening.
- Security (upstream #108/#114 on this fork's bridge): the private bridge
  listens on 127.0.0.1 on every host; all of its routes (socket, keyboard,
  voice view, clips, POV feed) need the per-start key, sent as `bridge=` or
  `k=`; CORS is limited to `/clip`, Discord origins, GET and no credentials;
  Vesktop's debugging port no longer accepts web origins.
- Vesktop's debugging port moves from 9223 to 39223 (upstream #95). After the
  update the private client restarts once on its own.
- Kept: Playhub manages updates. The upstream self-updater, its checksum
  download and its loader restart stay disabled; the panel's reload request
  uses this plugin's name, Discord.
- New upstream screens use the Core palette.

- Replace the call strip with a voice panel at the top of the Quick Access tab:
  channel and server, every member with a live speaking dot, self and server
  mute/deafen state, large Mute, Deafen and Leave buttons, and per-member volume
  on the member row.
- Outside a call, the Voice tab shows "Not in a voice channel" with up to three
  recent server voice channels to join. Recent channels are stored per Discord
  account (IDs and names only); private calls are never listed.
- A server mute or deafen on you is explained under the buttons instead of
  looking like your own mute.
- Core look: the whole panel uses the Core palette (src/palette.ts): black and
  gunmetal surfaces, steel secondary text, one crimson accent with a crimson
  focus ring, no glows or gradients. Discord blurple and the yellow accent are
  gone. Status: online/connected muted green, idle/away/pending muted amber,
  do not disturb/errors/muted crimson, offline steel. Crimson words use
  #EA5A68 for contrast; text on green or amber fills is black. Speaking is a
  white ring, as in the voice panel. The Discord and Steam logos keep their
  colours.

## 1.0.3

- Remove an embedded upstream Google API key by rebuilding the bundled Vencord runtime without its optional Translate plugin.
- Check source archives and release packages for embedded credentials before publishing. Saved Discord accounts are preserved.

## 1.0.2

- Keep Discord running when Windows process detection returns malformed JSON.
  Skip that scan and retry without clearing the last detected game.
- Include the narrowly patched private arRPC runtime, source patch and exact
  provenance. Preserve saved sessions and all other runtime payloads.

## 1.0.1

- Fix the Windows connection when the system reserves the previous local port.
- Add a bounded connection screen with Retry and clearer phone sign-in guidance.
- Preserve saved accounts and reconnect the existing private client.

## 1.0.0 — Playhub Windows fork

- Add Discord to Playhub with a private, bundled Windows client and QR sign-in.
- Organize voice, conversations and settings around a persistent call strip.
- Keep the runtime isolated per Steam account and preserve saved sessions.
- Verify the client process, local debugging endpoint and Discord page before
  connecting; authenticate the private loopback channel.
- Include pinned runtime assets, original licenses and corresponding sources.
- Keep Steam status and game activity sharing opt-in; manage updates in Playhub.

Based on Steamcord 1.45.1 by Necrosiak. The original release history is retained
in `docs/UPSTREAM-CHANGELOG.md`.
