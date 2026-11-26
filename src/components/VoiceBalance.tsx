import { SliderField } from "@decky/ui";
import { call } from "@decky/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { useHost } from "../host";
import { t } from "../i18n";
import { balanceLevels, balanceReasonKey, clampBalance } from "../voicePanelModel";
import { CRIMSON, GUNMETAL, HINT, STEEL, STATUS_WARN } from "../palette";

const Slider = SliderField as any;

interface BalanceStatus {
  available: boolean;
  reason?: string;
  mix: number;
  active?: boolean;
  game_found?: boolean;
}

// Game ↔ Chat balance, the party-chat mix of a PlayStation, for Windows. The
// backend lowers the game's or the private Discord client's audio session
// (defaults/volume_balance.py); the system volume is never touched. Linux keeps
// Steamcord's own Chat Mix (PipeWire) in the Voice tab, so nothing shows there.
export function VoiceBalance() {
  const host = useHost();
  return host.onWindows ? <VoiceBalanceContent /> : null;
}

function VoiceBalanceContent() {
  // null until the saved position is read: a default 50 sent first would
  // overwrite the user's balance.
  const [status, setStatus] = useState<BalanceStatus | null>(null);
  const [mix, setMix] = useState<number | null>(null);
  const timer = useRef<any>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const load = (first: boolean) => call<[], BalanceStatus>("get_voice_balance").then(r => {
      if (!alive.current || !r) return;
      setStatus(r);
      if (first) setMix(clampBalance(r.mix));
    }).catch(() => { if (alive.current && first) setStatus({ available: false, mix: 50 }); });
    load(true);
    // "Waiting for game audio" follows the game starting or stopping.
    const poll = setInterval(() => load(false), 3000);
    return () => { alive.current = false; clearInterval(poll); clearTimeout(timer.current); };
  }, []);
  const change = useCallback((value: number) => {
    const next = clampBalance(value);
    setMix(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      call<[number], any>("set_voice_balance", next)
        .then(r => { if (alive.current && r?.ok) setStatus(r); }).catch(() => {});
    }, 150);
  }, []);
  if (!status) return null;
  if (!status.available) {
    return <div role="status" style={{ color: HINT, fontSize: 11, marginTop: 10 }}>{t(balanceReasonKey(status.reason))}</div>;
  }
  const value = mix ?? clampBalance(status.mix);
  const { game, chat } = balanceLevels(value);
  const waiting = value !== 50 && status.game_found === false;
  return <div className="steamcord-slider" style={{ marginTop: 10, padding: "2px 12px 4px", background: GUNMETAL,
    borderRadius: 8, borderLeft: `3px solid ${value === 50 ? "transparent" : CRIMSON}`, boxSizing: "border-box" }}>
    <Slider label={t("voice_balance_title")} value={value} min={0} max={100} step={5}
      notchCount={3} notchTicksVisible
      notchLabels={[{ notchIndex: 0, label: t("voice_balance_game") }, { notchIndex: 1, label: "" },
        { notchIndex: 2, label: t("voice_balance_chat") }]}
      description={<span style={{ color: STEEL }}>{t("voice_balance_levels", { game, chat })}</span>}
      onChange={change} bottomSeparator="none" />
    {waiting && <div role="status" style={{ color: STATUS_WARN, fontSize: 11, margin: "-2px 0 4px" }}>
      {t("voice_balance_no_game")}</div>}
  </div>;
}
