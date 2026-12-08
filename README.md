# Assemble

Discord voice and conversations in Steam Big Picture on Windows, for
[Core](https://github.com/M2ljay/Eternal-Core) by Eternal. Assemble is M2ljay's
(Eternal) fork of **Discord for Playhub** by LoZazaMastro, itself a Playhub Windows
fork of [Steamcord 1.48.2](https://github.com/Necrosiak/Steamcord) by Necrosiak,
with its own interface and a private Vesktop client included in the package.

The plugin's name in Decky is **Assemble**; it installs into the
`eternal-assemble` folder. All original credits and the BSD-3-Clause license are kept
(see [Credits and licenses](#credits-and-licenses)).

## Install and updates

Core installs and updates Assemble from this repository's published releases
(`Eternal-Assemble-<version>.zip` with its `.sha256`). Assemble never updates itself.
To install by hand, use Decky's **Install plugin from ZIP** with the release ZIP.

### Coming from the "Discord" plugin

On its first start, Assemble copies the old plugin's folders from Decky's
`settings/Discord`, `data/Discord` and `logs/Discord` (or `playhub-discord`) into its
own `eternal-assemble` folders, so your saved Discord sign-ins and settings carry
over. It only copies: the old folders are left as they are, nothing already in
Assemble's folders is overwritten, and the copy runs once (the marker
`settings/eternal-assemble/.eternal-assemble-migration.json` records `done`, `none`
or `partial`). Not copied, because Assemble rebuilds them: the unpacked private
client (`data/Discord/vesktop`) and the private client's caches. Quit the old
plugin's Discord first (or uninstall it): a file it still holds open makes the copy
`partial`, and the next start finishes it. Remove the old plugin once Assemble works.

## Use

Open **Assemble** from Decky's Quick Access Menu. Scan the QR code with your
Discord phone app and confirm the sign-in there. The private session is saved
for the current Steam account. A CAPTCHA, when required by Discord, can be
opened from the panel. The plugin never imports the official desktop client's
profile or asks you to paste a token.

The panel provides:

- Servers, voice channels, direct conversations and an expanded chat view.
- Discord server folders, threads and forum posts (read, reply, search and
  create), and switching between several Discord accounts saved in the
  private client.
- Settings grouped into Account, Status, Sound, Alerts, Video and General.
- A voice panel at the top of the Quick Access tab: the channel and server,
  everyone in it with a live speaking dot and their mute and deafen state
  (yours or a server moderator's), Mute, Deafen, Go Live and Leave buttons, and
  each member's volume one press away. On Windows it also has a Game ↔ Chat
  balance, like a PlayStation's party chat mix. Outside a call, the Voice tab shows
  "Not in a voice channel" with your recent server voice channels to join.
- Participants, individual voice volume, soundboard and native screen sharing.
- Message and incoming-call notifications, subject to your notification settings.
- Optional Steam status synchronization and game activity, both off by default.
  Retro games started by The Collector show as the ROM and its console
  (`docs/ROM-PRESENCE.md`).
- Play Retro Games Club: another plugin (Core) can open a game's thread on the
  club's server, with what to send for `/completed` and a QR code that opens
  the same thread on your phone. Commands are never typed or sent for you
  (`docs/CLUB-COMPLETION.md`).
- A confirmed stop action that frees the private client's resources and keeps the
  saved login. Starting it again is separate from signing out.

Windows controls use the supported Vesktop/Discord functionality, plus
Windows' own per-application volumes for the Game ↔ Chat balance. Linux-only
PipeWire routing, game-audio mixing, evdev shortcuts and Linux in-game overlays
are not presented as Windows features. The plugin does not interact with the
user's other Discord or Vesktop installation.

Windows x64 is the packaged target. First launch unpacks the included, verified
runtime; it does not download another installer. Discord itself needs internet
access. Login, voice and sharing depend on Discord's service and the user's
account permissions.

## Build

Use Node.js, pnpm and Python 3.11 or later as development tools:

```text
pnpm install --frozen-lockfile
node node_modules/typescript/bin/tsc --noEmit
node node_modules/rollup/dist/bin/rollup -c
node --test tests/*.cjs
python -X utf8 -m unittest discover -s tests -p "test_windows_*.py"
python -X utf8 -m unittest tests.test_legacy_migration
python scripts/package.py
```

The Python loopback integration tests use `aiohttp` and `aiohttp-cors`, which
are supplied by Decky in production. Test dependencies are in
`requirements-dev.txt`. No test starts Discord, Steam, a game or a voice call.
The upstream Linux test fixtures require Linux; the Windows runtime tests and
frontend tests are the supported Windows build gate.

`runtime/Vesktop-1.6.8-playhub.1-win.zip` is a private x64 runtime derived from
the pinned official Vesktop archive. It contains one arRPC process-scan error
guard; executable and other runtime payloads are unchanged. See `runtime/SOURCE.md`
for the reproducible derivation command, original source, patch and exact hashes.
The package builder refuses any different runtime SHA-256. The four Vencord assets and their exact
hashes are in `runtime/vencord/manifest.json`. The release ZIP contains all of
these files, the source archives and the notices.

The package builder creates `out/Eternal-Assemble-<version>.zip` (one top folder,
`eternal-assemble`, with a per-file SHA-256 manifest) and
`out/Eternal-Assemble-<version>.zip.sha256`. Runtime settings and saved logins remain
outside the plugin folder. Updates are managed by Core; the upstream self-updater
cannot overwrite this fork or restart the loader.

Releases are made by the **Eternal release** workflow
(`.github/workflows/eternal-release.yml`, run by hand). It runs the checks above (the
Windows runtime tests on a Windows runner), packages the ZIP and its `.sha256`, and
with **publish_release** ticked creates the tag `v<version>` from `package.json` and
publishes the release with both files. Bump the version and add its `CHANGELOG.md`
section first; an existing tag is never reused.

The bundled Vencord build omits its optional Translate plugin, which embedded
an upstream Google API key. The package and CI checks inspect both the runtime
and corresponding source archives for embedded API credentials.

## Verification status

Automated checks cover the Windows runtime, exact process/listener identity,
CDP target restrictions, authenticated loopback WebSockets, private profile
preservation, offline runtime seeding, QR/CAPTCHA state rendering, call-action
failures and the existing frontend regression suite. Native Windows APIs are
used for the local identity and listener checks. A clean ZIP installation,
sign-in and repeated opening and closing of the Quick Access Menu have been
tested on Windows. Live voice, calls and screen sharing still need a hands-on
test.

## Credits and licenses

Steamcord is by Necrosiak, based on the Steam Deck Homebrew plugin template.
Original notices and contributors are preserved in `LICENSE` and `CREDITS.md`.
Playhub's Windows fork (Discord for Playhub) is by Andrea Sgarro (LoZazaMastro).
Assemble, the Core fork, is by M2ljay (Eternal). See `NOTICE.md` and `runtime/SOURCE.md`
for Vesktop, Vencord, arRPC, Electron, dependency licenses and corresponding
source archives. This community project is not affiliated with Discord Inc.
