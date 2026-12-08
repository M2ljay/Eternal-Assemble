import { DialogButton } from "@decky/ui";
import { useState } from "react";
import { useSteamcordState } from "../../hooks/useSteamcordState";
import { FaHeadphonesAlt, FaSlash } from "react-icons/fa";
import { call } from "@decky/api";
import { shortHalo, CONTROL_RADIUS, DANGER, SURFACE, toolbarBtnStyle } from "../Styled";
import { useQamUi } from "../../qamUi";

export function DeafenButton() {
  const state = useSteamcordState();
  const { px } = useQamUi();
  const [focused, setFocused] = useState(false);
  const deafened = !!state?.me?.is_deafened;
  const icon = deafened
    ? <><FaHeadphonesAlt size={px(20)} /><FaSlash size={px(20)} style={{ position: "absolute", left: px(16) }} /></>
    : <FaHeadphonesAlt size={px(20)} />;
  const style = {
    ...toolbarBtnStyle(px),
    display: "flex", alignItems: "center", justifyContent: "center",
    borderRadius: px(CONTROL_RADIUS), color: "#fff",
    // 1.1.5 (Option B): a compact button on translucent gunmetal, crimson while switched on; focus is the short line
    // underneath (white on crimson).
    ...shortHalo(focused, { filled: deafened ? DANGER : undefined, rest: deafened ? DANGER : SURFACE }),
  };
  const fh = { onFocus: () => setFocused(true), onBlur: () => setFocused(false),
               onGamepadFocus: () => setFocused(true), onGamepadBlur: () => setFocused(false) };

  if (!DialogButton) {
    return (
      <button onClick={() => call("toggle_deafen")} {...fh}
        style={{ ...style, border: "none", cursor: "pointer" }}>
        {icon}
      </button>
    );
  }
  return (
    <DialogButton noFocusRing onClick={() => call("toggle_deafen")} style={style} {...fh}>
      {icon}
    </DialogButton>
  );
}
