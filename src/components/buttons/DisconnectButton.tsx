import { call } from "@decky/api";
import { DialogButton } from "@decky/ui";
import { useState } from "react";
import { FaPhoneSlash } from "react-icons/fa";
import { CONTROL_RADIUS, PRIMARY, PRIMARY_CLASS, PrimaryLine, primaryLook, toolbarBtnStyle } from "../Styled";
import { useQamUi } from "../../qamUi";

export function DisconnectButton() {
  const { px } = useQamUi();
  const [focused, setFocused] = useState(false);
  // 1.1.5 (Option B, Gemini's Z35 spec): Disconnect is a primary button: button gunmetal #23282E at rest, flat crimson
  // with a short white line underneath when focused. No ring, no gradient.
  const style = {
    ...toolbarBtnStyle(px),
    display: "flex", alignItems: "center", justifyContent: "center",
    borderRadius: px(CONTROL_RADIUS), color: "#fff", border: "none",
    ...primaryLook(focused, PRIMARY.rest),
  };
  const fh = { onFocus: () => setFocused(true), onBlur: () => setFocused(false),
               onGamepadFocus: () => setFocused(true), onGamepadBlur: () => setFocused(false) };

  if (!DialogButton) {
    return (
      <button className={PRIMARY_CLASS} onClick={() => call("disconnect_vc")} {...fh}
        style={{ ...style, border: "none", cursor: "pointer" }}>
        <FaPhoneSlash size={px(20)} />
        <PrimaryLine on={focused} />
      </button>
    );
  }
  return (
    <DialogButton noFocusRing className={PRIMARY_CLASS} onClick={() => call("disconnect_vc")} style={style} {...fh}>
      <FaPhoneSlash size={px(20)} />
      <PrimaryLine on={focused} />
    </DialogButton>
  );
}
