# Retro games from The Collector

The Collector (Eternal-Collector) starts RomM games as Steam shortcuts. Steam
tells this plugin only the shortcut's name, so Discord would show the shortcut
or the emulator. When The Collector is installed, Discord shows the ROM:

- **Playing** the ROM's title, for example *The Legend of Zelda: Ocarina of Time*
- the console on the line below, for example *Nintendo 64*
- the time played since The Collector saw the game start
- the game's cover, when Discord knows the game (see [Covers](#covers))

Settings > Discord status > **Show retro games from The Collector** turns it
off (on by default). It applies only while **Show current game on Discord** is
on, and a title typed in **Force a game title** still wins. Without The
Collector the setting does nothing and the Steam name is used as before.

Neither plugin needs the other. They share a small record, described below.

## The shared record

The Collector writes one record per running ROM when the game starts, and
removes it when the game ends. Version 1:

```json
{
  "v": 1,
  "source": "collector",
  "records": {
    "3000000123": {
      "app_id": 3000000123,
      "rom_id": 42,
      "name": "The Legend of Zelda: Ocarina of Time",
      "platform": "Nintendo 64",
      "started_at": 1764190000000,
      "cover_url": "https://images.igdb.com/igdb/image/upload/t_cover_big/co3nnx.jpg"
    }
  }
}
```

`app_id` is the Steam shortcut's app id, `started_at` is in milliseconds since
1970 (UTC), `cover_url` may be `null`. Readers ignore fields they do not know
and any other `v`.

The same record exists in two places:

1. **On the Steam window** (`window.__eternalNowPlaying`), with the event
   `eternal_now_playing` fired on `window` after every change. Every Decky
   plugin's interface runs in Steam's one shared JavaScript context, so this
   is immediate and needs no file access. This is the main path: when Steam
   reports a game, the interface passes the record for that app id to the
   backend with the game's name.
2. **In a file**, `<Decky home>/data/eternal-now-playing/now-playing.json`
   (`%USERPROFILE%\homebrew\data\...` on a default Windows install), written by
   The Collector's backend. Each plugin's backend is its own process with its
   own folders, so `data` (the parent of every plugin's data folder) is the
   place both can reach. The backend reads it only when the interface had no
   record, and only a record that started during the current Steam session of
   that app, so one left behind by a crash is never shown.

Either way a record is used only for the Steam app it names, and the backend
checks it again (types, lengths, no control characters) before anything is sent
to Discord.

## Covers

Discord shows an image from outside its own servers only through a Discord
application's external assets. So:

- The cover is used only when the ROM's title matches a game in Discord's list
  of known games (the same list that gives Steam games their icon). Otherwise
  the activity is text only: title, console and time.
- Only a public metadata image is ever sent: an `https` address on IGDB,
  SteamGridDB, MobyGames, LaunchBox or RetroAchievements, with no query, port or
  user name. RomM's own cover addresses would expose your server and are never
  used; The Collector does not even put them in the record. ScreenScraper
  addresses carry account details in their query and are refused too.

## Diagnostics

The game diagnostics report two booleans, `collector_games_enabled` and
`collector_game_matched`, never the title or the console.
