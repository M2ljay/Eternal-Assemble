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


// Assemble 1.1.3 (Core 3.4.15 queue, items 13 and 23; Vonn: "We should always be choosing positions that look the
// best"): a left bar only for wide, text-led list rows; everything compact (icon buttons, tabs, small buttons, the
// expanded-view button) takes a SHORT crimson line underneath, inside its box, centred. Tabs: exactly one such line
// (the open tab's marker and the focus line are the same line, never two). The short line is Core's open-tab marker
// (28 px by 3 px, rounded ends), 4 px up from the bottom edge like the long line in coreFocus.ts.
export const SHORT_LINE = { widthPx: 28, heightPx: 3, bottomPx: 4 } as const;
// Corners of a control (rows, buttons, tabs, the DM rows of the expanded view): Core's control radius.
export const CONTROL_RADIUS = 9;

export function shortLineLayers(bar: string = CORE_FOCUS.bar, widthPx: number = SHORT_LINE.widthPx): string[] {
  const { heightPx, bottomPx } = SHORT_LINE;
  const r = heightPx / 2, half = widthPx / 2 - r, y = bottomPx + r;
  const cap = (dx: string) => `radial-gradient(circle at calc(50% ${dx}) calc(100% - ${y}px), ${bar} ${r}px, transparent ${r + 0.1}px) 0 0 / 100% 100% no-repeat`;
  return [cap(`- ${half}px`), cap(`+ ${half}px`), `linear-gradient(${bar}, ${bar}) 50% calc(100% - ${bottomPx}px) / ${widthPx - heightPx}px ${heightPx}px no-repeat`];
}

// The short line over a fill, as one `background` shorthand. `fill` "transparent" draws the line alone (an open tab
// that does not have the focus).
export function shortBackground(fill: string = CORE_FOCUS.fill, bar: string = CORE_FOCUS.bar, widthPx?: number): string {
  return [...shortLineLayers(bar, widthPx), fill].join(", ");
}

// A compact control's look: `focused` = the focus grey with the short crimson line; `marked` (an open tab, a chosen
// status) = the short crimson line alone on the control's own fill; `filled` = a coloured control keeps its colour
// and takes a white short line. One line at most, whatever the state.
export function shortHalo(focused: boolean, opts: { marked?: boolean; rest?: string; filled?: string; widthPx?: number } = {}) {
  const base = {
    transform: "none", filter: "none", outline: "none",
    transition: "background-color .08s ease, color .08s ease",
    position: "relative" as const, zIndex: focused ? 1 : 0, boxShadow: "none",
  };
  if (focused && opts.filled) return { ...base, background: shortBackground(opts.filled, CORE_FOCUS.text, opts.widthPx) };
  if (focused) return { ...base, background: shortBackground(CORE_FOCUS.fill, CORE_FOCUS.bar, opts.widthPx), color: CORE_FOCUS.text };
  if (opts.marked) return { ...base, background: shortBackground(opts.rest ?? "transparent", CORE_FOCUS.bar, opts.widthPx) };
  return { ...base, ...(opts.rest !== undefined ? { background: opts.rest } : {}) };
}

// A selected wide row (the expanded view's open section): its own fill with the crimson bar in the row's left gutter,
// drawn exactly like the focus bar (so the bar never sits over text and follows rounded corners).
export function selectedRowBackground(fill: string, bar: string = CORE_FOCUS.bar): string {
  return focusBackground("row", fill, bar);
}

// The class every compact control carries (Styled.tsx's field stylesheet keeps its focus the short line).
export const SHORT_CLASS = "assemble-short";

// Assemble 1.1.4 (owner rule for Core's plugins, as in Armory 1.3.6): a crimson primary button (Join the last voice
// channel, Watch, share buttons, Log out and its Yes, confirm Delete) rests like Assemble's other buttons, with no
// crimson fill. Focused, it turns flat crimson #E0314A with a solid white line underneath: 28 x 3 px, centred, 4 px
// up from the bottom, inside the box. The line is an element (PRIMARY_LINE_STYLE), not gradient layers, and nothing
// draws a ring or an outline. Primary buttons never carry SHORT_CLASS (its stylesheet would paint the grey plate).
// 1.1.5 (Option B): a primary button rests on Core's button gunmetal #23282E (PRIMARY.rest).
export const PRIMARY = { fill: "#E0314A", line: "#FFFFFF", text: "#FFFFFF", rest: "#23282E", short: { widthPx: 28, heightPx: 3, bottomPx: 4 } } as const;
export const PRIMARY_CLASS = "assemble-primary";

// The button: `rest` (and `restText`) are its ordinary resting look; focused, flat crimson with white words.
export function primaryLook(focused: boolean, rest: string, restText?: string) {
  const base = {
    transform: "none", filter: "none", outline: "none", boxShadow: "none",
    transition: "background-color .08s ease, color .08s ease",
    position: "relative" as const, zIndex: focused ? 1 : 0,
  };
  if (focused) return { ...base, background: PRIMARY.fill, color: PRIMARY.text };
  return { ...base, background: rest, ...(restText !== undefined ? { color: restText } : {}) };
}

// The white line, as the style of an element inside the (positioned) button, rendered only while it is focused.
const { widthPx, heightPx, bottomPx } = PRIMARY.short;
export const PRIMARY_LINE_STYLE = {
  position: "absolute" as const, left: "50%", bottom: bottomPx, width: widthPx, height: heightPx, marginLeft: -widthPx / 2,
  borderRadius: heightPx, background: PRIMARY.line, pointerEvents: "none" as const, zIndex: 2,
} as const;

// Assemble 1.1.5 (Core 3.4.22, Option B, Gemini's Z35 spec): no opaque #1A1D21 / #2A2F36 slabs. Rows and sections sit
// straight on the starfield, divided by a 1 px hairline; translucent gunmetal is kept for compact buttons, call
// participant tiles and the voice strip only. The hairline is a background layer inset 10 px from each side (it never
// bends round a row's rounded corners) and is dropped while the row is focused (the grey plate takes its place).
export const OPTION_B = {
  hairline: "rgba(255, 255, 255, 0.06)",
  // The expanded view's side panel: a light black veil over the stars and a 1 px rule on its right edge.
  sidebar: "rgba(0, 0, 0, 0.42)",
  sidebarRule: "rgba(255, 255, 255, 0.07)",
  // Translucent gunmetal (35, 40, 46), 0.36 to 0.56: compact buttons, call tiles, the voice strip.
  button: "rgba(35, 40, 46, 0.44)",
  tile: "rgba(35, 40, 46, 0.36)",
  strip: "rgba(35, 40, 46, 0.44)",
  // Small grey caps over a list.
  sectionGrey: "#6E7782",
  hairlineInsetPx: 10,
} as const;

// Discord's own semantic green: live, speaking, online, in a call. Never an interface accent (crimson is).
export const LIVE = { color: "#3AD28A", fill: "rgba(58, 210, 138, 0.18)", edge: "rgba(58, 210, 138, 0.25)" } as const;

// The hairline as one background layer (put it before the fill).
export function hairlineLayer(color: string = OPTION_B.hairline): string {
  const inset = OPTION_B.hairlineInsetPx;
  return `linear-gradient(${color}, ${color}) 50% 100% / calc(100% - ${2 * inset}px) 1px no-repeat`;
}

// A wide row's resting background: its fill with the hairline under it.
export function hairlineBackground(fill: string = "transparent"): string {
  return `${hairlineLayer()}, ${fill}`;
}

// Core's toggle (Steam's own ToggleField, its shape and animation kept): crimson track and white knob when on, button
// gunmetal #23282E when off, a true pill radius. Colours and the radius only; Styled.tsx's controls stylesheet writes them.
export const CORE_TOGGLE = { onTrack: "#E0314A", onKnob: "#FFFFFF", offTrack: "#23282E", offKnob: "#D6DCE4", radius: "9999px" } as const;

// Core's slider: a 4 px track, flat crimson fill up to the value, a 15 px round white knob.
export const CORE_SLIDER = { trackPx: 4, fill: "#E0314A", rest: "rgba(255, 255, 255, 0.16)", knobPx: 15, knob: "#FFFFFF" } as const;

// The class that scopes the controls stylesheet (toggles, sliders, Steam's field separators, hairline rows): the Quick
// Access panel's root and the expanded view's page carry it. HAIRLINE_CLASS marks a row made of several controls
// (a conversation with its pin and Call buttons): its hairline is drawn by the stylesheet and hidden while anything
// in it has the focus.
export const CORE_CONTROLS_CLASS = "assemble-core-controls";
export const HAIRLINE_CLASS = "assemble-hairline";
