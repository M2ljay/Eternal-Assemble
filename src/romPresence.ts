// Retro games from The Collector (Eternal-Collector) as Rich Presence.
// The Collector puts a "now playing" record per running ROM on the shared
// Steam window and fires an event when it changes (docs/ROM-PRESENCE.md).
// Nothing here imports The Collector: without it there is no record and
// Discord keeps the Steam name. The backend checks the record again.

export const NOW_PLAYING_GLOBAL = "__eternalNowPlaying";
export const NOW_PLAYING_EVENT = "eternal_now_playing";
const SCHEMA = 1;

export type RomPresence = {
  app_id: number;
  name: string;
  platform: string;
  started_at: number | null;
  cover_url: string | null;
};

// The record for Steam app `appid`, or null. Never throws.
export function readRomPresence(appid: number | null | undefined, w: any = globalThis): RomPresence | null {
  try {
    if (typeof appid !== "number" || !Number.isInteger(appid) || appid <= 0) return null;
    const doc = w?.[NOW_PLAYING_GLOBAL];
    if (!doc || doc.v !== SCHEMA || typeof doc.records !== "object" || !doc.records) return null;
    const rec = doc.records[String(appid)];
    if (!rec || rec.app_id !== appid || typeof rec.name !== "string" || !rec.name.trim()) return null;
    return {
      app_id: appid,
      name: rec.name,
      platform: typeof rec.platform === "string" ? rec.platform : "",
      started_at: typeof rec.started_at === "number" && Number.isFinite(rec.started_at) ? rec.started_at : null,
      cover_url: typeof rec.cover_url === "string" ? rec.cover_url : null,
    };
  } catch {
    return null;
  }
}

// Calls `fn` whenever The Collector publishes or clears a record.
export function onRomPresenceChange(fn: () => void, w: any = globalThis): () => void {
  const handler = () => { try { fn(); } catch {} };
  try { w?.addEventListener?.(NOW_PLAYING_EVENT, handler); } catch {}
  return () => { try { w?.removeEventListener?.(NOW_PLAYING_EVENT, handler); } catch {} };
}
