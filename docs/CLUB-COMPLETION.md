# Play Retro Games Club completions

The [Play Retro Games Club](https://www.playretrogamesclub.com) (part of Joey's
Retro Handhelds) logs a beaten game with the club bot's slash command, run in
the game's thread on the club's Discord server:

```text
/completed event:<event> ra_username:<name> screenshot:<image>
```

Another plugin (Core shows the club's current picks) can ask this plugin to
open that thread. The plugin **opens** it; it never types, sends or runs
anything. The user reads what to send and sends it.

## What the user sees

The expanded Discord view opens on a **Log completion** page:

- At the top: the event, the server, the command and its options
  (`event`, `ra_username` when the caller knows it, `screenshot`), and a QR
  code.
- Below: the game's thread, as in any chat, with controller focus in the
  message box. B closes the view (or goes back, if the view was already open),
  L1/R1 move through the view's history.
- When the thread cannot be picked for certain, the event's channel instead:
  the closest threads first (when several match), then the channel's own list
  with its search. Choosing a thread opens the same page on that thread.

### Why the command is not typed in for you

`/completed` is a Discord *application command*. Discord runs it only from
its own message box, which builds the command and its options (including the
screenshot upload) and sends an interaction to the bot. This plugin's chat
view is its own Steam interface: its message box posts plain messages. Typing
`/completed` into it and pressing Send would post the literal text in the
club's thread, and the bot would log nothing. Running the command for the
user through the account's token is self-botting, which Discord's terms
forbid, so the plugin does neither.

What it does instead:

- The QR code opens the same thread in the Discord app on the user's phone
  (`https://discord.com/channels/<server>/<thread>`). The command, and its
  screenshot, are sent from there.
- If a message starting with a command (`/completed`, `/shrug`, ...) is sent
  from any chat in this plugin, the first Send only warns that Discord would
  post it as plain text; a second Send posts it as text.

The private Vesktop window stays minimised and never takes focus from Big
Picture; bringing it forward would need a mouse.

## Finding the server and the thread

Only what the user's own Discord client already holds is used: its server,
channel and thread stores, read inside the Discord page (`$club_locate` in
`defaults/steamcord_client.js`). No request is sent to Discord to find them.
Showing the event's channel afterwards loads its thread list the same way as
opening that channel from **Servers**.

- **Server**: the id `1237837907679772672` ("Joeyverse (Joey's Retro
  Handhelds)", the server behind `joeysrh.link/discord`), otherwise a server
  whose name contains *Joeyverse*, *Joey's Retro Handhelds* or *Play Retro
  Games Club*. Only those servers are read.
- **Event channel**: a text, announcement or forum channel whose name (or
  category) says the event: *game of the week* / *gotw*, *game of the month* /
  *gotm*, *romhack of the month* / *rhotm* / *romhack*, *game of the season* /
  *gots*, *special*.
- **Thread**: matched by name. Case, accents, punctuation, `&`/`and`, brackets
  such as `(Romhack)` or `[GBA]`, console names, years and event words do not
  count. A different sequel number never matches (*Mega Man 2* is not *Mega
  Man*). Threads in the event's channels are tried first, active threads win
  over archived ones, and two matches equally good open the channel with both
  offered.

Discord's client holds active threads it has synced and threads already
opened; an old archived thread may not be among them. Then the event's
channel opens with its full list.

## The bridge

```ts
window.__eternalAssemble = {
  version: 1,
  openClubCompletion(req: {
    event: "gotw" | "gotm" | "rhotm" | "gots" | "special";
    title: string;          // the game as the club site names it, 1-200 characters
    raUsername?: string;    // letters, digits, underscore
  }): Promise<
    | { success: true; opened: "thread" | "channel"; detail?: "thread_not_found" | "thread_ambiguous" }
    | { success: false; reason: string; message: string }
  >;
};
```

`window.dispatchEvent(new Event("eternal_assemble_ready"))` fires every time
the bridge is (re)installed, after a plugin reload too. The promise never
rejects. `detail` comes only with `opened: "channel"`. `message` is short,
user-facing text in the Steam language (English when not translated).

| `reason` | When |
| --- | --- |
| `bad_request` | Unknown event, empty or too long title, malformed `raUsername`. |
| `discord_not_running` | Discord is stopped, waiting for Gaming Mode, still connecting, or the page did not answer. |
| `discord_starting` | Discord is loaded but its stores are not ready yet. |
| `discord_internals_changed` | Discord's stores cannot be found: an update is needed. |
| `not_signed_in` | Discord runs but no account is signed in. |
| `not_in_club_server` | The account is not in the club's server. |
| `thread_not_found` | The server has neither a matching thread nor a channel for the event. |
| `open_failed` | The view could not be opened. |
