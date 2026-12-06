# Third-party software

Assemble is M2ljay's (Eternal) fork of Discord for Playhub for Core. It keeps every
notice below unchanged.

Discord for Playhub is a Windows fork of **Steamcord**, by Necrosiak, forked at
1.45.1 (commit `65b183e39e31c253dad7cb9b42c799d67f878f2f`) and updated to
**1.48.2** (commit `463fee2dea363d61486edeb5e94e837aa9f97e68`). Its BSD-3-Clause
license, original copyright notices and community credits are retained in
`LICENSE` and `CREDITS.md`. The Windows runtime isolation, offline packaging,
Playhub interface and associated tests are changes by LoZazaMastro.

The Windows Game ↔ Chat balance (`defaults/win_audio.py`) follows the Core Audio
interface layouts of AppVolumeBridge (`AppVolumeBridge/Program.cs` in
Eternal-Mix, MIT, by the same fork maintainer). No code or binary from it is
shipped; the Python version is a reimplementation with ctypes.

Core's look (`src/coreFocus.ts`, Core's focus standard, and `src/coreStarfield.ts`, Core's starfield
generator, drawn by `src/components/CoreStars.tsx` behind the expanded view) is copied from Eternal Core
(`Source/GamingModeDeckyPlugin/src`; MIT, Copyright (c) 2026 Andrea Sgarro (LoZazaMastro)), the same fork
maintainer's fork of Playhub. Keep both copies equal to Core's; only their header lines differ.

The plugin includes the runtime components below. The private x64 Vesktop ASAR
has a localized arRPC process-scan error guard by LoZazaMastro; its corresponding
modified source, patch and reproducible derivation are documented in
`runtime/SOURCE.md`. Vencord is rebuilt without its optional Translate plugin
and embedded upstream Google key. Electron executables remain unchanged.

| Component | Version/source | License |
| --- | --- | --- |
| Vesktop | 1.6.8-playhub.1 derived from 1.6.8, `4bf170e0acaf6488d3b97b19dba53bbc3c1d655d` | GPL-3.0-or-later |
| Vencord | 1.15.17, `d07030c0968e31e41caa0c35fda0ef8ae63a079e` | GPL-3.0-or-later |
| arRPC | `1dc801e8ea14d96ce8dccff416417614f058afb8` + localized scan guard | MIT |
| Electron | 44.9.3, unchanged executable from the official Vesktop base | MIT and bundled third-party notices |

The preferred source archives for Vesktop, Vencord and arRPC are included in
`runtime/sources`. They contain their build scripts and dependency locks.
`runtime/SOURCE.md` documents source provenance and build entry points.
`runtime/licenses` contains full licenses and dependency notices verified
against the corresponding locks. The portable archive retains Electron's
`LICENSE.electron.txt` and `LICENSES.chromium.html` unchanged; both are also
kept when the runtime is unpacked.

Electron source is available at
https://github.com/electron/electron/tree/v44.9.3. Its DEPS and third-party
notices identify the corresponding Chromium and Node sources. Electron's
build instructions are at https://www.electronjs.org/docs/latest/development/build-instructions-gn.

The plugin's vendored Python modules retain their licenses in
`py_modules/dbus_next/LICENSE` and `py_modules/segno/LICENSE`. The frontend
dependency notices are included in `FRONTEND-NOTICES.txt`.

Discord and the Discord logo are trademarks of Discord Inc. This community
plugin, Steamcord and Vesktop are not affiliated with or endorsed by Discord.
