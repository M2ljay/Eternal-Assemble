import { DialogButton } from "@decky/ui";
import { useState } from "react";
import { useSteamcordState } from "../../hooks/useSteamcordState";
import { FaMicrophoneAlt, FaMicrophoneAltSlash } from "react-icons/fa";
import { call } from "@decky/api";
import { shortHalo, CONTROL_RADIUS, DANGER, SURFACE, toolbarBtnStyle } from "../Styled";
import { useQamUi } from "../../qamUi";

export function MuteButton() {
  const state = useSteamcordState();
  const { px } = useQamUi();
  const [focused, setFocused] = useState(false);
  const muted = !!state?.me?.is_muted;
  const icon = muted ? <FaMicrophoneAltSlash size={px(20)} /> : <FaMicrophoneAlt size={px(20)} />;
  // Shared voice-toolbar look: white icon, solid crimson when active (muted),
  // Core's lift on gamepad focus.
  const style = {
    ...toolbarBtnStyle(px),
    display: "flex", alignItems: "center", justifyContent: "center",
    borderRadius: px(CONTROL_RADIUS), color: "#fff",
    // 1.1.5 (Option B): a compact button on translucent gunmetal, crimson while switched on; focus is the short line
    // underneath (white on crimson).
    ...shortHalo(focused, { filled: muted ? DANGER : undefined, rest: muted ? DANGER : SURFACE }),
  };
  const fh = { onFocus: () => setFocused(true), onBlur: () => setFocused(false),
               onGamepadFocus: () => setFocused(true), onGamepadBlur: () => setFocused(false) };

  if (!DialogButton) {
    return (
      <button onClick={() => call("toggle_mute")} {...fh}
        style={{ ...style, border: "none", cursor: "pointer" }}>
        {icon}
      </button>
    );
  }
  return (
    <DialogButton noFocusRing onClick={() => call("toggle_mute")} style={style} {...fh}>
      {icon}
    </DialogButton>
  );
}
