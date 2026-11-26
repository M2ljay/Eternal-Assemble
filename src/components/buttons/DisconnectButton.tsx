import { call } from "@decky/api";
import { DialogButton } from "@decky/ui";
import { useState } from "react";
import { FaPhoneSlash } from "react-icons/fa";
import { focusHalo, DANGER, SURFACE, toolbarBtnStyle } from "../Styled";
import { useQamUi } from "../../qamUi";

export function DisconnectButton() {
  const { px } = useQamUi();
  const [focused, setFocused] = useState(false);
  // Leave-call action: gunmetal background, crimson ring on focus (matches the other
  // voice-toolbar icon buttons).
  const style = {
    ...toolbarBtnStyle(px),
    display: "flex", alignItems: "center", justifyContent: "center",
    borderRadius: px(6), color: "#fff",
    background: SURFACE,
    ...focusHalo(DANGER, focused, 1.06),
  };
  const fh = { onFocus: () => setFocused(true), onBlur: () => setFocused(false),
               onGamepadFocus: () => setFocused(true), onGamepadBlur: () => setFocused(false) };

  if (!DialogButton) {
    return (
      <button onClick={() => call("disconnect_vc")} {...fh}
        style={{ ...style, border: "none", cursor: "pointer" }}>
        <FaPhoneSlash size={px(20)} />
      </button>
    );
  }
  return (
    <DialogButton noFocusRing onClick={() => call("disconnect_vc")} style={style} {...fh}>
      <FaPhoneSlash size={px(20)} />
    </DialogButton>
  );
}
