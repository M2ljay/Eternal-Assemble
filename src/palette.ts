// The Core palette (Core by Eternal), shared by every view of the plugin.
// Discord's own logo may keep its colours; Discord's brand colours are not
// used as interface accents.
export const BLACK = "#000000";
export const GUNMETAL = "#1A1D21";       // surfaces, rows, cards, unselected buttons
export const GUNMETAL_RAISED = "#2A2F36"; // nested surfaces, borders, focused surface
// Mark IV: platinum (#D6DCE4) replaced the old steel; Core crimson is #E0314A (was #D7263D).
export const STEEL = "#D6DCE4";          // secondary text, icons, outlines (platinum)
export const HINT = "#9AA4AE";           // muted hint text
export const WHITE = "#FFFFFF";
export const TEXT = "#E6EAEE";
export const CRIMSON = "#E0314A";        // the one accent: selected, focused, active, and problems
// Crimson words: #E0314A as text on black/gunmetal is under 4.5:1. Keep
// CRIMSON for fills, bars, dots and rings.
export const CRIMSON_TEXT = "#EA5A68";

// Corners: square for side panels, rows and every focus or selection highlight;
// RADIUS_FLOAT only for things that float (cards, toasts, popovers, the
// expanded view's window).
export const RADIUS_FLOAT = 10;
// A floating thing's shadow (popovers). Focus never lifts: see focusHalo (Core's one focus standard).
export const LIFT_SHADOW = "0 6px 14px rgba(0, 0, 0, 0.6)";

// Status colours: dots, bars and fills next to a text label.
export const STATUS_OK = "#6FA37F";      // online, connected, success
export const STATUS_WARN = "#C98B4A";    // idle, away, pending, warning
export const STATUS_ERROR = CRIMSON;     // do not disturb, error, muted
export const STATUS_NEUTRAL = STEEL;     // offline, invisible, unknown

// Readable text (black or white) on a solid status or accent fill.
export function textOn(hex: string): string {
  const h = (hex || "").replace("#", "");
  if (h.length !== 6) return WHITE;
  const n = parseInt(h, 16);
  const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const l = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? WHITE : BLACK;
}
