# Assemble on Windows

Assemble is M2ljay's (Eternal) fork of Discord for Playhub, LoZazaMastro's Windows
fork of Steamcord 1.48.2. The plugin is named **Assemble** and installs into the
`eternal-assemble` folder (earlier versions: **Discord**, folder `Discord`). Windows x64
with Steam Big Picture is the packaged target. See the [current README](../README.md)
for the fork's features and verification status.

## Installing

1. Install [Core](https://github.com/M2ljay/Eternal-Core) and use Steam Big Picture.
2. Core installs and updates Assemble from
   [this fork's releases](https://github.com/M2ljay/Eternal-Assemble/releases)
   (`Eternal-Assemble-<version>.zip`). You can also install that ZIP through Decky's
   **Install plugin from ZIP**.
3. Open **Assemble** from the Quick Access Menu. On first start it verifies and
   unpacks the private Vesktop runtime already included in the ZIP, then shows
   the QR code to sign in. No separate Vesktop installation or runtime download
   is required; Discord's service still needs an internet connection.

Start Decky from your Windows desktop session. Started
from a remote shell, Windows denies Discord access to the microphone.

## Your own Discord stays untouched

Discord uses a private, portable Vesktop derived from the official Vencord release,
with a localized arRPC process-scan error guard,
bundled in the plugin ZIP and checked against a pinned SHA-256. Nothing is installed
into Windows, no administrator prompt is needed, and it is not added to
Windows startup. A Discord or Vesktop you already use is never stopped,
reused or imported.

Each Steam account gets its own Discord login, as on Linux.

After a plugin update, the private Vesktop started by the previous install is
stopped on the next start (Decky on Windows ends the old backend without letting
it clean up). Only processes from the plugin's own runtime folder are stopped. A
restart of the same build keeps the running Vesktop and any call in progress.

If the server list says "Discord's internals changed – update needed", Discord
loaded but its server stores were not found by any known route a minute later.
The log has a line starting `[clientdiag] [stores]` that names which route found
what; include it when reporting.

## Windows features

These controls are provided by the Windows client. Live voice, calls and screen
sharing still need a hands-on test; see the [verification status](../README.md#verification-status).

- Voice chat: microphone, hearing others, mute and deafen
- The Quick Access voice panel: who is in your channel, who is speaking, who
  is muted or deafened (by themselves or by the server), Mute, Deafen and
  Leave, per-member volume, and quick join for your last server voice channels.
  See [Voice panel](VOICE-PANEL.md).
- The Game ↔ Chat balance in the voice panel: lowers the game or the call in
  your headset, through Windows' per-application volumes. See
  [Game ↔ Chat balance](VOICE-BALANCE.md).
- Private messages, notifications and game activity (Rich Presence), with
  retro games from The Collector shown by title and console. See
  [Retro games from The Collector](ROM-PRESENCE.md).
- Go Live with your screen and its sound, without echoing the call
- Watching other people's streams, with a preview of your own stream in the
  Quick Access Menu and the expanded view

## Linux-only features

These depend on Linux system components and are hidden on Windows: audio
device pickers and Steamcord's PipeWire game/voice balance (Windows has its
own Game ↔ Chat balance, above), sharing game audio as a separate source, the virtual camera, the
in-game voice and POV overlays, keeping the screen awake, and the
controller push-to-talk/mute shortcut.

## Reporting a problem

Logs are in `%USERPROFILE%\homebrew\logs\Discord`. Please include your
Windows and Playhub versions and the step that fails.
Never post tokens, passwords or QR codes, and check logs for personal
information before attaching them.

The Windows port was made possible by
[@SilvertongueRED](https://github.com/SilvertongueRED)'s
[fork](https://github.com/SilvertongueRED/Steamcord-for-Windows), which showed
the way.
