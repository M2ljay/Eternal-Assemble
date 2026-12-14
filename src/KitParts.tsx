// Assemble's settings switches on Core's design brief: Core's crimson switch on a row straight on the starfield, the
// #4B545D plate with the crimson bar on focus, never Steam's blue. Drawn with Core's plugin kit (kitAccess.ts) when
// Core publishes it; otherwise Steam's ToggleField, which Assemble's own Core look (focusStyle.ts CORE_TOGGLE) paints
// in the same colours. The settings' row marking (settingsGaps.ts) sees either as a control: both are buttons.
import { ToggleField } from "@decky/ui";

import { eternalKit, kitCss, kitOffers } from "./kitAccess";

/** The kit's stylesheet, once per settings page; nothing without the kit. */
export function KitStyle() {
  const css = kitCss(eternalKit());
  return css ? <style data-sc-kit="">{css}</style> : null;
}

export function KitToggleRow(props: {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  bottomSeparator?: "standard" | "thick" | "none";
}) {
  const kit = eternalKit();
  if (kitOffers(kit, "toggle", "Toggle")) {
    const Toggle = kit!.components.Toggle;
    return <Toggle label={props.label} description={props.description} checked={props.checked} disabled={props.disabled} onChange={props.onChange} />;
  }
  return (
    <ToggleField
      label={props.label}
      description={props.description}
      checked={props.checked}
      disabled={props.disabled}
      onChange={props.onChange}
      bottomSeparator={props.bottomSeparator}
    />
  );
}
