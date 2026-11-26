// Quick Access voice panel: pure state derivation, no React and no Decky.
// The panel re-renders on every "state" event (a burst while people talk), so
// it renders from this flat model and memoized rows compare primitives only.

export type MemberStatus = "server_deafened" | "deafened" | "server_muted" | "muted" | "speaking" | "idle";

export interface VoiceMember {
  id: string;
  name: string;
  isSelf: boolean;
  speaking: boolean;
  selfMuted: boolean;
  serverMuted: boolean;
  selfDeafened: boolean;
  serverDeafened: boolean;
}

export interface VoicePanelModel {
  inCall: boolean;
  channelName: string;
  guildName: string;
  privateCall: boolean;
  // The user's own controls. Mute/Deafen toggle the self flags only; a server
  // mute or deafen is a moderator's decision and is shown, not toggled.
  selfMuted: boolean;
  selfDeafened: boolean;
  serverMuted: boolean;
  serverDeafened: boolean;
  members: VoiceMember[];
}

export interface RecentVoiceChannel {
  channel_id: string;
  guild_id: string;
  channel_name: string;
  guild_name: string;
}

const EMPTY: VoicePanelModel = {
  inCall: false, channelName: "", guildName: "", privateCall: false,
  selfMuted: false, selfDeafened: false, serverMuted: false, serverDeafened: false, members: [],
};

function memberFrom(user: any, meId: string): VoiceMember | null {
  if (!user || typeof user.id !== "string" || !user.id) return null;
  // Older backends only send the combined flags: treat them as self flags.
  const split = "self_muted" in user || "server_muted" in user;
  return {
    id: user.id,
    name: String(user.global_name || user.username || ""),
    isSelf: user.id === meId,
    speaking: !!user.is_speaking,
    selfMuted: split ? !!user.self_muted : !!user.is_muted,
    serverMuted: split ? !!user.server_muted : false,
    selfDeafened: split ? !!user.self_deafened : !!user.is_deafened,
    serverDeafened: split ? !!user.server_deafened : false,
  };
}

// Stable order: self first, then by name. Never by speaking, or rows would
// jump under the controller focus whenever someone talks.
function byName(a: VoiceMember, b: VoiceMember) {
  if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
  const n = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  return n || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function deriveVoicePanel(state: any): VoicePanelModel {
  const vc = state?.vc;
  if (!vc?.channel_id) return EMPTY;
  const meId = String(state?.me?.id || "");
  const seen = new Set<string>();
  const members: VoiceMember[] = [];
  for (const user of Array.isArray(vc.users) ? vc.users : []) {
    const member = memberFrom(user, meId);
    if (member && !seen.has(member.id)) { seen.add(member.id); members.push(member); }
  }
  members.sort(byName);
  const self = members.find(m => m.isSelf);
  return {
    inCall: true,
    channelName: String(vc.channel_name || ""),
    guildName: String(vc.guild_name || ""),
    privateCall: !vc.guild_name,
    selfMuted: !!state?.me?.is_muted,
    selfDeafened: !!state?.me?.is_deafened,
    serverMuted: !!self?.serverMuted,
    serverDeafened: !!self?.serverDeafened,
    members,
  };
}

// One status per row, most restrictive first: deafened implies muted.
export function memberStatus(m: VoiceMember): MemberStatus {
  if (m.serverDeafened) return "server_deafened";
  if (m.selfDeafened) return "deafened";
  if (m.serverMuted) return "server_muted";
  if (m.selfMuted) return "muted";
  return m.speaking ? "speaking" : "idle";
}

// Recent channels the user can join now, newest first, without the current one.
export function joinTargets(recents: unknown, currentChannelId: string | null | undefined, limit = 3): RecentVoiceChannel[] {
  const out: RecentVoiceChannel[] = [];
  const seen = new Set<string>();
  for (const row of Array.isArray(recents) ? recents : []) {
    const id = String((row as any)?.channel_id || "");
    if (!/^\d+$/.test(id) || id === currentChannelId || seen.has(id)) continue;
    seen.add(id);
    out.push({ channel_id: id, guild_id: String((row as any).guild_id || ""),
      channel_name: String((row as any).channel_name || ""), guild_name: String((row as any).guild_name || "") });
    if (out.length >= limit) break;
  }
  return out;
}

// Game ↔ Chat balance (Windows): slider 0..100, centre 50 = both at 100 %.
// Towards Chat (above 50) the game goes down, towards Game the chat goes down.
// Same curve as the backend (defaults/volume_balance.py `levels`).
export const BALANCE_CENTRE = 50;

export function clampBalance(mix: unknown): number {
  const n = Math.round(Number(mix));
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : BALANCE_CENTRE;
}

export function balanceLevels(mix: unknown): { game: number; chat: number } {
  const m = clampBalance(mix);
  return { game: Math.min(100, (100 - m) * 2), chat: Math.min(100, m * 2) };
}

// Reasons the backend gives when Windows audio sessions cannot be used; any
// other value shows the generic line.
const BALANCE_REASONS = ["com-unavailable", "no-output"];
export function balanceReasonKey(reason: unknown): string {
  return BALANCE_REASONS.includes(String(reason)) ? `voice_balance_unavailable_${String(reason).replace("-", "_")}`
    : "voice_balance_unavailable";
}
