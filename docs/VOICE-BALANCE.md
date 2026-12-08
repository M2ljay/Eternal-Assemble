# Game ↔ Chat balance (Windows)

One slider in the Quick Access voice panel, under Mute, Deafen, Go Live and
Leave (and in the expanded view's call page, under its buttons), works like the party chat mix on a PlayStation.

- **Centre**: the game and the call both at 100 %.
- **Towards Chat**: the game gets quieter (Chat end: the game is silent).
- **Towards Game**: the call gets quieter (Game end: the call is silent).

The levels under the slider show both values. The position is kept between
calls and restarts (`assemble-voice-balance.json` in the plugin's settings
folder).

## What changes, and what never does

The balance moves Windows' per-application volumes: the sliders of the
Volume Mixer, one per audio session. It changes:

- the game's audio sessions (towards Chat), and
- the sessions of the plugin's own private Discord client (towards Game).

It never changes the system (master) volume, the output device, the volume
Discord sends to other people, your microphone, or any other application: a
music plugin, a browser, the Discord or Vesktop you may run yourself, or
Steam's own sounds.

It works only **in a voice call while Steam runs a game**. Outside that, the
slider can be moved but changes nothing until both are true; a moved slider
without game audio says "No game audio yet".

## Which audio is "the game"

1. Steam must report a running game (the same running app that the panel's
   "Now playing" and Rich Presence use). Nothing running in Steam, no game.
2. The game is every process Steam started, at any depth, except Steam's own
   programs and their children (`steamwebhelper`, the overlay, Remote Play's
   streaming client and the like). Non-Steam shortcuts are started by Steam, so
   emulators and launchers added to Steam count too.
3. If none of those processes plays audio (a launcher that hands the game to a
   detached process), the foreground window's process and its children are the
   game, unless that is Steam, Windows' shell or a Discord client. That choice
   is kept while the process lives, so opening the Quick Access Menu, which
   brings Steam to the front, does not lose it.
4. Never the game: Windows' system sounds, the plugin's Discord client, any
   other Discord or Vesktop, and anything running under Decky (other plugins and
   the programs they start).

## Putting volumes back

Windows remembers each application's volume, also after it closes. A game left
at 40 % would start at 40 % next time. So the balance remembers every volume it
changes, and writes that note to disk *before* it changes the volume
(`assemble-voice-balance-state.json`, next to the setting). It contains Windows'
session identifiers and volume levels, nothing else.

Volumes are put back when:

- the call ends,
- Steam reports that the game ended,
- the slider returns to the centre,
- the plugin unloads normally,
- the plugin starts again after Decky stopped it without unloading it (Decky on
  Windows ends plugin backends with TerminateProcess), and
- an application that was closed while lowered opens again and still has the
  volume the balance gave it.

If you change an application's volume yourself (in the Volume Mixer or in the
game's own options) while the balance is on, your value becomes its normal
volume, and the balance never overwrites it on the way back.

## How it is built

- `defaults/volume_balance.py`: the levels, the choice of game sessions, the
  restore records and the controller. No Windows calls, fully unit-tested.
- `defaults/win_audio.py`: Core Audio through `ctypes` (no native helper, no
  PowerShell, no console window): every active output device,
  `IAudioSessionManager2`, `IAudioSessionControl2` and `ISimpleAudioVolume`.
  `IAudioEndpointVolume`, the system volume, is not used. All COM calls run on
  one dedicated thread. The interface layouts follow Eternal-Mix's
  AppVolumeBridge (`AppVolumeBridge/Program.cs`, same author, MIT).
- `main.py`: `get_voice_balance`, `set_voice_balance`, a background pass (every
  second while lowering, every few seconds otherwise; no audio calls at all when
  there is nothing to do), a wake-up when Steam's running game changes, and the
  restore at unload.
- `src/components/VoiceBalance.tsx`: the slider. It is shown only on Windows.
  When Windows audio sessions cannot be used, the panel shows one line with the
  reason instead.

Limits: a new game sound starts at its normal volume and is lowered within about
a second. A game that runs outside Steam is not detected. While you Go Live with
your screen's sound, Windows captures the game after its own volume, so lowering
the game also lowers it for your viewers.
