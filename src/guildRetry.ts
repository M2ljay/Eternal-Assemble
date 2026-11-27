// Automatic retries for the server lists while Discord starts or reconnects (#28).
//
// `stores_not_ready` lasts until Discord's server stores are found. The client
// turns it into `discord_internals_changed` (not retried) a minute after Discord
// loaded, so the retries must outlast that minute: 1 s, 2 s, ... then every 5 s,
// about 90 s in all. Once they stop, the text must not say "retrying" any more.

export const GUILD_RETRY_LIMIT = 20;

export function isTransientGuildError(code: string): boolean {
  return code.includes("stores_not_ready") || code.includes("discord_reconnecting");
}

/** Delay before retry number `attempt` (1-based), or null when retries are over. */
export function guildRetryDelay(attempt: number): number | null {
  if (!Number.isInteger(attempt) || attempt < 1 || attempt > GUILD_RETRY_LIMIT) return null;
  return Math.min(5000, 1000 * attempt);
}

/** i18n key once retries are over, or null to keep the error's own text. */
export function guildRetryStoppedKey(code: string): string | null {
  return code.includes("stores_not_ready") ? "discord_retry_stopped" : null;
}
