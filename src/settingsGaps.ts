// #43 (moi952): settings rows have no margin of their own, so two controls touched (dropdowns 1 px apart, toggles
// against the text field). Two interactive rows that follow each other are spaced 8 px; a note under its control
// stays attached; the same gap after a control's note (control, 11 px note, next control); a label set above its
// dropdown (12 px) does not move. Shown in Quick Access and in the expanded view's settings alike.
//
// 1.1.8 (Core 3.4.25 AF1: no relational selectors in an injected stylesheet; Core measured them costing Steam's
// Library long tasks): which direct child of `.sc-settings` is a control and which is a note is no longer found by the
// stylesheet. Assemble marks them itself (data-sc-ctl, data-sc-note): once before the first paint, then again only
// when the settings' children change (a MutationObserver on childList, so a value or style change costs nothing).
// The marking is a pass over the direct children (about twenty) with one querySelector each.

export const SETTINGS_CLASS = "sc-settings";
export const CTL_ATTR = "data-sc-ctl";
export const NOTE_ATTR = "data-sc-note";
const CONTROL = "button, input, .Focusable";
const NOTE_STYLE = /font-size:\s*11px/;

export const SETTINGS_GAPS = `.${SETTINGS_CLASS} > [${CTL_ATTR}] + [${CTL_ATTR}],
.${SETTINGS_CLASS} > [${CTL_ATTR}] + [${NOTE_ATTR}] + [${CTL_ATTR}] { margin-top: 8px; }`;

type El = {
  readonly children: ArrayLike<El>;
  readonly tagName: string;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  querySelector(selector: string): unknown;
};

function flag(el: El, name: string, on: boolean) {
  const has = el.getAttribute(name) !== null;
  if (on && !has) el.setAttribute(name, "1");
  else if (!on && has) el.removeAttribute(name);
}

/** Marks each direct child of the settings root as a control row, a note, or neither. */
export function markSettingsRows(root: El): void {
  const rows = root.children;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const ctl = !!row.querySelector(CONTROL);
    let note = false;
    if (!ctl) {
      const kids = row.children;
      for (let j = 0; j < kids.length && !note; j++) {
        note = String(kids[j].tagName).toUpperCase() === "DIV" && NOTE_STYLE.test(kids[j].getAttribute("style") ?? "");
      }
    }
    flag(row, CTL_ATTR, ctl);
    flag(row, NOTE_ATTR, note);
  }
}
