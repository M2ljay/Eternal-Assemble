# Voice panel

The voice panel sits at the top of the plugin's Quick Access tab. It answers
"who is in my voice channel, and am I muted?" without opening anything.

## In a call

- A compact strip (translucent, edged in Discord's green) with the channel name
  and server (or the other people in a private call), and how many are in the
  channel.
- **Mute**, **Deafen**, **Go Live** and **Leave**, as four buttons in one row
  inside the strip. A button turns crimson while it is on. **Go Live** starts
  or stops sharing your screen, with the same short wait between presses as
  the call view's button; stopping asks whether to keep sharing game audio. The buttons send the command to Discord and
  show the state Discord reports back. They never assume the change worked: a
  refused command shows an error line.
- Every member, you first, then by name, as rows under the strip. The order
  never changes when someone speaks, so the controller focus stays on the same
  row. A green dot (Discord's speaking colour) shows who is speaking. Crimson labels show **Muted**, **Deafened**, **Server muted** and
  **Server deafened**. A server mute is set by a moderator. Your own Mute
  button cannot lift it, so the panel explains it under the buttons.
- Press a member's row to open their volume (0–200 %), and press again to close
  it. This is the same Discord setting as the slider in the Voice tab. Your own
  row has no volume: Discord does not apply a local volume to your own voice.

- On Windows, a **Game ↔ Chat** slider under the buttons, inside the strip,
  balances the game against the call in your headset. See [Game ↔ Chat balance](VOICE-BALANCE.md).

The Voice tab below the panel still has the detailed participant cards, with
streams, cameras, stream volume, local mute and the soundboard.

## Outside a call

When the Voice tab is open, the panel shows **Not in a voice channel**.
Below it are up to three server voice channels you joined recently on this PC,
newest first. **Join last channel** is the largest button. With no recent
channel, the panel points to the channel list below it.

Only server voice channels are listed. Joining a private call starts a call
that rings the other people, so private calls are never offered here.

## Data and transport

The panel uses the plugin's existing connection to its private Discord client
(Vesktop). It adds no sign-in or token handling and reads no settings file.

- Speaking, mute and deafen come from the voice events the client already
  forwards, plus the client's 2-second voice-state check. The check now also
  sends the server flags separately (`serverMute`, `serverDeaf`).
- Your own Mute and Deafen state comes from Discord's media engine. Your server
  mute or deafen comes from your voice state in the channel you are in on this
  PC. A voice connection on another device does not count.
- Recent channels are stored in `~/.config/steamcord-voice-recents/<account
  id>.json`, next to the private-message pins. The file holds at most five
  entries: channel ID, server ID, channel name and server name. A join takes the
  server ID from this file, never from the request.
