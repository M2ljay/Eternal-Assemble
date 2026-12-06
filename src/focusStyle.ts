// Core's one focus standard as inline style objects (the controls drive their own focus state). Pure: imports
// only coreFocus.ts (a copy of Core's), so self-contained views (VoicePanel) and their tests can load it.
import { CORE_FOCUS, focusEdgeLayers, focusLineLayers, focusRingValue, type CoreFocusKind } from "./coreFocus";

export type FocusKind = CoreFocusKind;

// The standard's layers as one `background` shorthand (image position / size repeat, ..., colour), so a
// control's own `background` is replaced whole and React never mixes a shorthand with its longhands.
export function focusBackground(kind: "row" | "under", fill: string = CORE_FOCUS.fill, bar: string = CORE_FOCUS.bar): string {
  const d = kind === "row" ? focusEdgeLayers(bar) : focusLineLayers(bar);
  const images = d["background-image"].split(/,\s(?=(?:radial|linear)-gradient\()/);
  const sizes = d["background-size"].split(", ");
  const positions = d["background-position"].split(", ");
  return [...images.map((image, i) => `${image} ${positions[i]} / ${sizes[i]} no-repeat`), fill].join(", ");
}

export function focusHalo(color: string, focused: boolean, _scale = 1, filled = false, kind: FocusKind = "under") {
  const base = {
    transform: "none",
    filter: "none",
    transition: "background-color .08s ease, color .08s ease",
    // position:relative makes zIndex effective so a focused control (and a tile's ring) stays above tightly-packed
    // flex siblings instead of being overpainted.
    position: "relative" as const,
    zIndex: focused ? 1 : 0,
  };
  if (!focused) return { ...base, boxShadow: "none" };
  if (kind === "tile") return { ...base, boxShadow: focusRingValue() };
  if (filled) return { ...base, boxShadow: "none", background: focusBackground("under", color, CORE_FOCUS.text) };
  return { ...base, boxShadow: "none", background: focusBackground(kind), color: CORE_FOCUS.text };
}

