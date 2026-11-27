// Play Retro Games Club: open the place where a completion is logged.
// Completions are logged with the club bot's `/completed` slash command, run
// in the game's thread on the club's Discord server (docs/CLUB-COMPLETION.md).
// This module is pure: it finds the server, the event's channel and the
// game's thread in a snapshot of what the user's own Discord client already
// has loaded (`$club_locate` in steamcord_client.js). It never sends anything.

export type ClubEvent = "gotw" | "gotm" | "rhotm" | "gots" | "special";
export const CLUB_EVENTS: ClubEvent[] = ["gotw", "gotm", "rhotm", "gots", "special"];

export type ClubRequest = { event: ClubEvent; title: string; raUsername?: string };

// The server behind the club's invite (joeysrh.link/discord), as Discord's
// server directory lists it: "Joeyverse (Joey's Retro Handhelds)". The id is
// tried first; the names cover a re-created server.
export const CLUB_GUILD_IDS = ["1237837907679772672"];
export const CLUB_GUILD_NAMES = ["joeyverse", "joey's retro handhelds", "joeys retro handhelds", "play retro games club"];

// Words that name an event in a channel or category name, after `norm`.
const EVENT_KEYS: Record<ClubEvent, string[]> = {
  gotw: ["game of the week", "games of the week", "gotw"],
  gotm: ["game of the month", "games of the month", "gotm"],
  rhotm: ["romhack of the month", "romhacks of the month", "rom hack of the month", "rhotm", "romhack", "romhacks"],
  gots: ["game of the season", "games of the season", "gots"],
  special: ["special", "specials"],
};

// What the bot's `event` option is called on the club site.
export const CLUB_EVENT_LABELS: Record<ClubEvent, string> = {
  gotw: "Game of the Week",
  gotm: "Game of the Month",
  rhotm: "Romhack of the Month",
  gots: "Game of the Season",
  special: "Special",
};

export type SnapChannel = { id: string; name: string; type: number; parent_id?: string | null; category?: string | null };
export type SnapThread = { id: string; name: string; parent_id: string; archived?: boolean };
export type SnapGuild = { id: string; name: string; channels: SnapChannel[]; threads: SnapThread[] };
export type ClubSnapshot = { guilds: SnapGuild[] };

export type ClubPlan =
  | { kind: "thread"; guild: SnapGuild; channel: SnapChannel | null; thread: SnapThread }
  | { kind: "channel"; guild: SnapGuild; channel: SnapChannel; why: "thread_not_found" | "thread_ambiguous"; candidates: SnapThread[] }
  | { kind: "none"; why: "not_in_club_server" | "thread_not_found"; guild: SnapGuild | null };

export type ClubFailure = { success: false; reason: string; message: string };

const TEXT_TYPES = new Set([0, 5, 15, 16]);

// Lower case, accents and emoji gone, punctuation as spaces. Apostrophes are
// dropped inside words ("Joey's" -> "joeys"), so both spellings compare equal.
export function norm(s: unknown): string {
  return String(s ?? "")
    .replace(/[™®©]/g, "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’ʼ`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// Tokens that say nothing about which game a thread is: consoles, event
// words, "romhack", years and joining words. Removed from both sides.
const NOISE = new Set([
  "nes", "snes", "sfc", "n64", "gc", "ngc", "gamecube", "wii", "gb", "gbc", "gba", "nds", "ds", "3ds", "vb",
  "ps1", "psx", "ps2", "ps3", "psp", "vita", "sms", "md", "genesis", "megadrive", "gg", "32x", "scd", "segacd",
  "saturn", "dc", "dreamcast", "pce", "tg16", "turbografx", "pcfx", "ngp", "ngpc", "ws", "wsc", "lynx", "jaguar",
  "atari", "2600", "7800", "arcade", "mame", "fbneo", "msx", "c64", "amiga", "dos", "famicom", "fds",
  "romhack", "romhacks", "hack", "rom", "gotw", "gotm", "rhotm", "gots", "special", "specials",
  "game", "games", "of", "the", "week", "month", "season", "a", "an", "and",
]);
const JOINERS = new Set(["the", "a", "an", "of", "and"]);
const SEQUEL = /^(\d+|[ivx]+)$/;

// "(Romhack)", "[GBA]" and similar brackets are tags, not part of the name.
const stripBrackets = (s: string) => String(s ?? "").replace(/\(([^)]*)\)|\[([^\]]*)\]/g, " ");

function tokens(s: string, dropNoise: boolean): string[] {
  const words = norm(stripBrackets(s)).split(" ").filter(Boolean);
  return dropNoise ? words.filter((w) => !NOISE.has(w) && !/^(19|20)\d\d$/.test(w)) : words.filter((w) => !JOINERS.has(w));
}

// How well a thread name matches a game title, 0..1. 1 = same words; a thread
// with an extra sequel number ("Mega Man 2" for "Mega Man") never matches.
export function titleScore(threadName: string, title: string): number {
  const a = tokens(title, false), b = tokens(threadName, false);
  if (!a.length || !b.length) return 0;
  if (a.join(" ") === b.join(" ")) return 1;
  const ta = tokens(title, true), tb = tokens(threadName, true);
  const sa = ta.length ? ta : a, sb = tb.length ? tb : b;
  const setA = new Set(sa), setB = new Set(sb);
  const extraB = sb.filter((w) => !setA.has(w));
  const extraA = sa.filter((w) => !setB.has(w));
  if (extraB.some((w) => SEQUEL.test(w)) || extraA.some((w) => SEQUEL.test(w))) return 0;
  if (!extraA.length && !extraB.length) return 0.95;
  // The thread carries the whole title plus words that are not a sequel
  // ("Mega Man - Blue Bomber edition"): a good match, less than exact.
  if (!extraA.length) return extraB.length <= 2 ? 0.8 : 0.65;
  // The thread is a shortened title ("Spyro" for "Spyro: Year of the Dragon").
  const covered = sa.length - extraA.length;
  if (!extraB.length && covered / sa.length >= 0.75) return 0.6;
  return 0;
}

export const MATCH_MIN = 0.6;

export function eventScore(channel: SnapChannel, event: ClubEvent): number {
  const name = " " + norm(channel.name) + " ";
  const cat = " " + norm(channel.category) + " ";
  const has = (hay: string) => EVENT_KEYS[event].some((k) => hay.includes(" " + k + " "));
  // Whole words only: "game of the month" is not inside "romhack of the month".
  let s = 0;
  if (has(name)) s += 2;
  if (has(cat)) s += 1;
  if (s && (channel.type === 15 || channel.type === 16)) s += 0.5;
  return s;
}

export function pickClubGuild(snapshot: ClubSnapshot | null | undefined): SnapGuild | null {
  const list = Array.isArray(snapshot?.guilds) ? snapshot!.guilds : [];
  const byId = list.find((g) => CLUB_GUILD_IDS.includes(String(g?.id)));
  if (byId) return byId;
  const named = list.filter((g) => CLUB_GUILD_NAMES.some((n) => norm(g?.name).includes(norm(n))));
  if (named.length <= 1) return named[0] ?? null;
  // Two servers with a club-like name: the one with the club's event channels.
  const score = (g: SnapGuild) => (g.channels || []).filter((c) => CLUB_EVENTS.some((e) => eventScore(c, e) >= 2)).length;
  return [...named].sort((x, y) => score(y) - score(x))[0];
}

export function eventChannels(guild: SnapGuild, event: ClubEvent): SnapChannel[] {
  return (guild.channels || [])
    .filter((c) => TEXT_TYPES.has(c.type))
    .map((c) => ({ c, s: eventScore(c, event) }))
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s)
    .map((x) => x.c);
}

type Scored = { thread: SnapThread; score: number };

function best(threads: SnapThread[], title: string, preferred: Set<string>): Scored[] {
  return threads
    .map((thread) => {
      let score = titleScore(thread.name, title);
      if (score < MATCH_MIN) return { thread, score: 0 };
      if (preferred.has(String(thread.parent_id))) score += 0.04;
      if (!thread.archived) score += 0.05;
      return { thread, score };
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score);
}

// Two matches this close are a coin toss: open the channel and say so.
const TIE = 0.03;

export function planClubOpen(snapshot: ClubSnapshot | null | undefined, req: ClubRequest): ClubPlan {
  const guild = pickClubGuild(snapshot);
  if (!guild) return { kind: "none", why: "not_in_club_server", guild: null };
  const channels = eventChannels(guild, req.event);
  const preferred = new Set(channels.map((c) => c.id));
  const threads = Array.isArray(guild.threads) ? guild.threads : [];
  // The event's channels first; the rest of the server only when nothing there matches.
  let ranked = best(threads.filter((t) => preferred.has(String(t.parent_id))), req.title, preferred);
  if (!ranked.length) ranked = best(threads, req.title, preferred);
  const chan = (id: string) => (guild.channels || []).find((c) => c.id === id) ?? null;
  if (ranked.length && (ranked.length === 1 || ranked[0].score - ranked[1].score > TIE)) {
    return { kind: "thread", guild, channel: chan(String(ranked[0].thread.parent_id)), thread: ranked[0].thread };
  }
  const near = ranked.filter((r) => ranked[0].score - r.score <= TIE).map((r) => r.thread).slice(0, 5);
  const fallback = channels[0] ?? (near[0] ? chan(String(near[0].parent_id)) : null);
  if (!fallback) return { kind: "none", why: "thread_not_found", guild };
  return { kind: "channel", guild, channel: fallback, why: near.length ? "thread_ambiguous" : "thread_not_found", candidates: near };
}

// Checks what another plugin sent. Returns the cleaned request, or the failure.
export function cleanClubRequest(req: unknown): { ok: true; value: ClubRequest } | { ok: false; reason: string } {
  const r = req as any;
  if (!r || typeof r !== "object") return { ok: false, reason: "bad_request" };
  if (!CLUB_EVENTS.includes(r.event)) return { ok: false, reason: "bad_request" };
  const title = typeof r.title === "string" ? r.title.replace(/[\x00-\x1f\x7f]/g, " ").trim() : "";
  if (!title || title.length > 200) return { ok: false, reason: "bad_request" };
  let raUsername: string | undefined;
  if (r.raUsername !== undefined && r.raUsername !== null && r.raUsername !== "") {
    // RetroAchievements user names: letters, digits, underscore; up to 20 here.
    if (typeof r.raUsername !== "string" || !/^[A-Za-z0-9_]{2,32}$/.test(r.raUsername.trim())) return { ok: false, reason: "bad_request" };
    raUsername = r.raUsername.trim();
  }
  return { ok: true, value: { event: r.event, title, raUsername } };
}

// Opens the same place in Discord on a phone (the QR code on the club page).
export function discordLink(guildId: string, channelId: string): string {
  const id = (s: string) => /^\d{1,25}$/.test(String(s)) ? String(s) : "";
  return id(guildId) && id(channelId) ? `https://discord.com/channels/${guildId}/${channelId}` : "https://discord.com/app";
}

// The command line to show the user, e.g.
// "/completed event: Game of the Week ra_username: Vonn screenshot: (your clear screen)".
export function commandParts(req: ClubRequest): { name: string; value: string | null }[] {
  return [
    { name: "event", value: CLUB_EVENT_LABELS[req.event] },
    { name: "ra_username", value: req.raUsername ?? null },
    { name: "screenshot", value: null },
  ];
}
