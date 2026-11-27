// `window.__eternalAssemble`: what other plugins (Core) may ask of Assemble.
// Version 1 has one request: open the place where a Play Retro Games Club
// completion is logged (docs/CLUB-COMPLETION.md). It only OPENS a view; the
// user reads, chooses and sends. Nothing here posts, types or runs a command.
import { CLUB_GUILD_IDS, CLUB_GUILD_NAMES, ClubPlan, ClubRequest, ClubSnapshot, cleanClubRequest, planClubOpen } from "./clubCompletion";

export const ASSEMBLE_GLOBAL = "__eternalAssemble";
export const ASSEMBLE_READY_EVENT = "eternal_assemble_ready";
export const ASSEMBLE_BRIDGE_VERSION = 1;

export type ClubOpenResult =
  | { success: true; opened: "thread" | "channel"; detail?: "thread_not_found" | "thread_ambiguous" }
  | { success: false; reason: string; message: string };

export type ClubBridgeDeps = {
  getState(): Promise<any>;
  locate(guildIds: string[], guildNames: string[]): Promise<ClubSnapshot>;
  // Shows the plan (thread or channel) in the Discord view. Throws on failure.
  show(plan: Extract<ClubPlan, { kind: "thread" | "channel" }>, req: ClubRequest): void;
  t(key: string, vars?: Record<string, string | number>): string;
  errCode(e: unknown): string;
};

const fail = (deps: ClubBridgeDeps, reason: string, vars?: Record<string, string | number>): ClubOpenResult =>
  ({ success: false, reason, message: deps.t("club_err_" + reason, vars) });

// Maps a refusal from the Discord page to a reason.
function locateFailure(deps: ClubBridgeDeps, e: unknown): ClubOpenResult {
  const code = deps.errCode(e);
  if (code.includes("stores_not_ready")) return fail(deps, "discord_starting");
  if (code.includes("discord_internals_changed")) return fail(deps, "discord_internals_changed");
  return fail(deps, "discord_not_running");
}

export async function openClubCompletion(raw: unknown, deps: ClubBridgeDeps): Promise<ClubOpenResult> {
  const clean = cleanClubRequest(raw);
  if (!clean.ok) return fail(deps, "bad_request");
  const req = clean.value;
  let state: any;
  try { state = await deps.getState(); } catch { return fail(deps, "discord_not_running"); }
  if (!state || state.discord_enabled === false || state.waiting_game_mode || !state.loaded) return fail(deps, "discord_not_running");
  if (!state.logged_in) return fail(deps, "not_signed_in");
  let snapshot: ClubSnapshot;
  try { snapshot = await deps.locate(CLUB_GUILD_IDS, CLUB_GUILD_NAMES); } catch (e) { return locateFailure(deps, e); }
  const plan = planClubOpen(snapshot, req);
  if (plan.kind === "none") return fail(deps, plan.why, { title: req.title });
  try { deps.show(plan, req); } catch { return fail(deps, "open_failed"); }
  return plan.kind === "thread" ? { success: true, opened: "thread" } : { success: true, opened: "channel", detail: plan.why };
}

// Installs the global and announces it. Calling again replaces it (a plugin
// reload); the returned function removes it only if it is still ours.
export function registerAssembleBridge(w: any, deps: ClubBridgeDeps): () => void {
  const bridge = Object.freeze({
    version: ASSEMBLE_BRIDGE_VERSION,
    openClubCompletion: (req: unknown) => openClubCompletion(req, deps).catch(() => fail(deps, "open_failed")),
  });
  try { w[ASSEMBLE_GLOBAL] = bridge; } catch {}
  try { const Ev = w.Event ?? (globalThis as any).Event; w.dispatchEvent?.(new Ev(ASSEMBLE_READY_EVENT)); } catch {}
  return () => { try { if (w[ASSEMBLE_GLOBAL] === bridge) delete w[ASSEMBLE_GLOBAL]; } catch {} };
}
