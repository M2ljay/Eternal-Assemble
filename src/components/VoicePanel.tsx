import { DialogButton, Focusable, SliderField } from "@decky/ui";
import { call, addEventListener, removeEventListener } from "@decky/api";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { FaMicrophoneAlt, FaMicrophoneAltSlash, FaHeadphonesAlt, FaPhoneSlash, FaSignInAlt } from "react-icons/fa";
import { useSteamcordState } from "../hooks/useSteamcordState";
import { t } from "../i18n";
import { deriveVoicePanel, joinTargets, memberStatus, MemberStatus, RecentVoiceChannel } from "../voicePanelModel";
import { VoiceBalance } from "./VoiceBalance";
import { CONTROL_RADIUS, PRIMARY_CLASS, PRIMARY_LINE_STYLE, focusHalo, primaryLook, selectedRowBackground, shortHalo, type FocusKind } from "../focusStyle";

const Button = DialogButton as any;
const Slider = SliderField as any;

// Quick Access voice panel palette (Core). Solid fills, square controls, and
// Core's lift for focus (a slight raise over a shadow): no ring, no glow. The
// panel itself floats, so it takes Core's 10 px radius.
const CRIMSON = "#E0314A";
const CRIMSON_TEXT = "#EA5A68"; // crimson words: #E0314A text is under 4.5:1
const STEEL = "#D6DCE4";
const GUNMETAL = "#1A1D21";
const RAISED = "#2A2F36";
// Focus: Core's one standard (focusHalo). A crimson control keeps its crimson and takes a white line; a raised
// button takes the line form; a row (an older channel) the row form. Nothing lifts or brightens.
const lift = (focused: boolean, fill: string | null, kind: FocusKind = "under") =>
  focusHalo(fill ?? CRIMSON, focused, 1, fill !== null, kind);
const STROKE = "#3A3F46";
const WHITE = "#FFFFFF";

const STATUS_KEY: Record<MemberStatus, string> = {
  server_deafened: "voice_status_server_deafened", deafened: "voice_status_deafened",
  server_muted: "voice_status_server_muted", muted: "voice_status_muted",
  speaking: "voice_status_speaking", idle: "",
};

// Runs one backend command at a time. Discord's echo stays the authority: no
// optimistic mute/deafen/leave/join state, only "pending" and a failure line.
function useVoiceAction() {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const run = useCallback(async (method: string, failure: string, ...args: any[]) => {
    if (lock.current) return;
    lock.current = true; setPending(method); setError(null);
    try {
      const result = await call<any[], any>(method, ...args);
      if (result === false || result?.error || result?.ok === false) throw new Error("voice_action_failed");
    } catch { if (mounted.current) setError(failure); }
    finally { lock.current = false; if (mounted.current) setPending(null); }
  }, []);
  return { pending, error, run };
}

// `icon` is the component, not an element: a fresh element on every state
// event would defeat memo and re-register the button under the focus.
const ControlButton = memo(function ControlButton({ method, label, icon: Icon, active, danger, disabled, onAct }:
  { method: string; label: string; icon: any; active?: boolean; danger?: boolean; disabled: boolean;
    onAct: (method: string) => void }) {
  const [focused, setFocused] = useState(false);
  return <Button noFocusRing disabled={disabled} aria-label={label} title={label}
    aria-pressed={danger ? undefined : !!active} onClick={() => onAct(method)}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    onGamepadFocus={() => setFocused(true)} onGamepadBlur={() => setFocused(false)}
    style={{ flex: "1 1 0", minWidth: 0, minHeight: 64, margin: 0, padding: "10px 4px", borderRadius: CONTROL_RADIUS,
      boxSizing: "border-box", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      gap: 6, whiteSpace: "normal", overflowWrap: "anywhere", fontSize: 13, fontWeight: 650, lineHeight: 1.2,
      background: active ? CRIMSON : RAISED, color: danger && !active ? CRIMSON_TEXT : WHITE,
      // 1.1.3 (Core 3.4.15 queue, item 23): buttons in a row are compact: the short line underneath, inside the box.
      border: "none", ...shortHalo(focused, { filled: active ? CRIMSON : undefined, rest: active ? CRIMSON : RAISED }) }}>
    <span aria-hidden="true" style={{ fontSize: 22, lineHeight: 1 }}><Icon /></span>{label}
  </Button>;
});

// The status column and the speaking dot are always mounted: a row that adds
// or removes nodes while someone talks makes the Gamepad UI drop its focus.
const MemberRow = memo(function MemberRow({ id, name, isSelf, status, speaking, expanded, onToggle }:
  { id: string; name: string; isSelf: boolean; status: MemberStatus; speaking: boolean; expanded: boolean;
    onToggle: (id: string) => void }) {
  const [focused, setFocused] = useState(false);
  const label = STATUS_KEY[status] ? t(STATUS_KEY[status]) : "";
  const problem = status !== "speaking" && status !== "idle";
  const content = <>
    <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: "50%", flexShrink: 0, boxSizing: "border-box",
      background: speaking ? WHITE : "transparent", border: `2px solid ${speaking ? WHITE : STROKE}` }} />
    <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
      color: speaking ? WHITE : STEEL, fontWeight: speaking ? 650 : 500 }}>
      {name || "…"}{isSelf && <span style={{ color: STEEL, fontWeight: 500 }}> · {t("voice_you")}</span>}
    </span>
    <span style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 5, fontSize: 12,
      color: problem ? CRIMSON_TEXT : STEEL, minWidth: 18, justifyContent: "flex-end" }}>
      {status === "muted" || status === "server_muted" ? <FaMicrophoneAltSlash aria-hidden="true" />
        : status === "deafened" || status === "server_deafened" ? <FaHeadphonesAlt aria-hidden="true" /> : null}
      {problem && label}
    </span>
  </>;
  const style = { display: "flex", alignItems: "center", gap: 9, width: "100%", minHeight: 40, margin: 0,
    padding: "8px 10px 8px 16px", boxSizing: "border-box" as const, borderRadius: CONTROL_RADIUS, fontSize: 13, textAlign: "left" as const,
    // 1.1.3: rounded; the bar sits in the row's left gutter (focus grey when focused, raised when opened).
    background: focused ? selectedRowBackground("#4B545D") : expanded ? selectedRowBackground(RAISED) : "transparent",
    color: WHITE, border: "none" };
  const aria = [name, isSelf ? t("voice_you") : "", label].filter(Boolean).join(", ");
  // Discord applies no local volume to your own voice, so your row is not a control.
  if (isSelf) return <li style={{ listStyle: "none" }}><div aria-label={aria} style={style}>{content}</div></li>;
  return <li style={{ listStyle: "none" }}>
    <Button noFocusRing aria-label={aria} aria-expanded={expanded} onClick={() => onToggle(id)}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)} onGamepadBlur={() => setFocused(false)} style={style}>
      {content}
    </Button>
    {expanded && <MemberVolume id={id} />}
  </li>;
});

// Per-member voice volume, the same engine setting as the voice tab's slider.
function MemberVolume({ id }: { id: string }) {
  const [volume, setVolume] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    call<[string, string], number>("get_user_volume", id, "default")
      .then(v => { if (alive) setVolume(typeof v === "number" ? Math.round(v) : 100); })
      .catch(() => { if (alive) setVolume(100); });
    return () => { alive = false; };
  }, [id]);
  const change = useCallback((value: number) => {
    setVolume(value);
    call("set_user_volume", id, value, "default").catch(() => {});
  }, [id]);
  return <div className="steamcord-slider" style={{ padding: "2px 12px 4px", background: RAISED,
    borderRadius: CONTROL_RADIUS, boxSizing: "border-box", marginTop: 4 }}>
    <Slider label={t("voice_member_volume", { value: volume ?? 100 })} value={volume ?? 100}
      min={0} max={200} step={5} disabled={volume === null} onChange={change} bottomSeparator="none" />
  </div>;
}

function useRecentVoiceChannels() {
  const [recents, setRecents] = useState<RecentVoiceChannel[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => call<[], any>("get_recent_voice_channels")
      .then(r => { if (alive) setRecents(joinTargets(r?.channels, null)); })
      .catch(() => {});
    load();
    addEventListener("voice_recents_changed", load);
    return () => { alive = false; removeEventListener("voice_recents_changed", load); };
  }, []);
  return recents;
}

function IdleVoice() {
  const recents = useRecentVoiceChannels();
  const { pending, error, run } = useVoiceAction();
  const [focus, setFocus] = useState<string | null>(null);
  const [last, ...others] = recents;
  return <section aria-label={t("voice_not_in_channel")} style={panelStyle}>
    <div style={{ color: STEEL, fontSize: 13, fontWeight: 600 }}>{t("voice_not_in_channel")}</div>
    {!last && <div style={{ color: STEEL, fontSize: 12, marginTop: 4, opacity: .8 }}>{t("voice_pick_channel")}</div>}
    {last && <Focusable flow-children="column" style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
      {[last, ...others].map((channel, index) => {
        const key = channel.channel_id;
        const title = index === 0 ? t("voice_join_last") : channel.channel_name || "…";
        const sub = index === 0 ? [channel.channel_name, channel.guild_name].filter(Boolean).join(" · ") : channel.guild_name;
        const primary = index === 0, focused = focus === key;
        return <Button key={key} noFocusRing className={primary ? PRIMARY_CLASS : undefined} disabled={!!pending} aria-label={[title, sub].filter(Boolean).join(", ")}
          onClick={() => run("join_recent_voice_channel", "voice_join_failed", key)}
          onFocus={() => setFocus(key)} onBlur={() => setFocus(null)}
          onGamepadFocus={() => setFocus(key)} onGamepadBlur={() => setFocus(null)}
          style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", margin: 0, boxSizing: "border-box",
            minHeight: index === 0 ? 56 : 44, padding: "8px 12px 8px 16px", borderRadius: CONTROL_RADIUS, textAlign: "left", border: "none",
            // 1.1.4 (owner rule): the last channel is the primary Join button: raised like the older rows at rest,
            // crimson with the white line underneath only when focused. Older ones are raised rows.
            color: WHITE, ...(primary ? primaryLook(focused, RAISED) : { background: RAISED, ...lift(focused, null, "row") }) }}>
          <FaSignInAlt aria-hidden="true" style={{ flexShrink: 0, fontSize: index === 0 ? 18 : 14 }} />
          <span style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: index === 0 ? 14 : 13, fontWeight: 650, overflow: "hidden", textOverflow: "ellipsis",
              whiteSpace: "nowrap" }}>{title}</span>
            {sub && <span style={{ fontSize: 12, color: primary && focused ? WHITE : STEEL, overflow: "hidden", textOverflow: "ellipsis",
              whiteSpace: "nowrap" }}>{sub}</span>}
          </span>
          {primary && focused && <span aria-hidden="true" data-assemble-primary-line="1" style={PRIMARY_LINE_STYLE} />}
        </Button>;
      })}
    </Focusable>}
    {error && <div role="alert" style={{ color: CRIMSON_TEXT, fontSize: 12, marginTop: 9 }}>{t(error)}</div>}
  </section>;
}

// 1.1.3 (Core 3.4.15 queue, item 23: the status card was square on the TV): the card takes Core's card corners.
const panelStyle = { margin: "12px 0 16px", padding: 12, borderRadius: 10, background: GUNMETAL,
  border: "none", minWidth: 0 };

// "Who's in my voice channel and am I muted?" at a glance. `idle` shows the
// not-in-a-channel card with recent channels; elsewhere nothing is rendered.
export const VoicePanel = memo(function VoicePanel({ idle }: { idle?: boolean }) {
  const state = useSteamcordState();
  const model = deriveVoicePanel(state);
  const { pending, error, run } = useVoiceAction();
  const [expanded, setExpanded] = useState<string | null>(null);
  const onAct = useCallback((method: string) => { run(method, "voice_action_failed"); }, [run]);
  const onToggle = useCallback((id: string) => setExpanded(current => current === id ? null : id), []);
  const channelId = state?.vc?.channel_id;
  useEffect(() => { setExpanded(null); }, [channelId]);
  if (!model.inCall) return idle ? <IdleVoice /> : null;
  const visibleExpanded = model.members.some(m => m.id === expanded && !m.isSelf) ? expanded : null;
  const note = model.serverDeafened ? "voice_server_deafened_note" : model.serverMuted ? "voice_server_muted_note" : "";
  return <section aria-label={t("xv_call")} style={panelStyle}>
    <div style={{ display: "flex", gap: 7, alignItems: "center", color: STEEL, fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
      <span aria-hidden="true" style={{ width: 6, height: 6, background: STEEL, borderRadius: "50%" }} />
      {t("voice_connected")} · {t("voice_members_count", { count: model.members.length })}
    </div>
    <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.35, color: WHITE, overflowWrap: "anywhere" }}>
      {model.channelName || t("private_message")}
    </div>
    {model.guildName && <div style={{ color: STEEL, fontSize: 12, marginTop: 2, overflowWrap: "anywhere" }}>{model.guildName}</div>}
    <Focusable flow-children="row" style={{ display: "flex", gap: 6, marginTop: 12 }}>
      <ControlButton method="toggle_mute" disabled={!!pending} onAct={onAct} active={model.selfMuted}
        label={t(model.selfMuted ? "voice_unmute" : "voice_mute")}
        icon={model.selfMuted ? FaMicrophoneAltSlash : FaMicrophoneAlt} />
      <ControlButton method="toggle_deafen" disabled={!!pending} onAct={onAct} active={model.selfDeafened}
        label={t(model.selfDeafened ? "voice_listen" : "voice_deafen")} icon={FaHeadphonesAlt} />
      <ControlButton method="disconnect_vc" disabled={!!pending} onAct={onAct} danger
        label={t("voice_leave")} icon={FaPhoneSlash} />
    </Focusable>
    {note && <div role="status" style={{ color: CRIMSON_TEXT, fontSize: 12, marginTop: 9 }}>{t(note)}</div>}
    {error && <div role="alert" style={{ color: CRIMSON_TEXT, fontSize: 12, marginTop: 9 }}>{t(error)}</div>}
    <VoiceBalance />
    {model.members.length > 0 && <Focusable flow-children="column">
      <ul style={{ margin: "12px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 4 }}>
        {model.members.map(m => <MemberRow key={m.id} id={m.id} name={m.name} isSelf={m.isSelf}
          status={memberStatus(m)} speaking={m.speaking} expanded={visibleExpanded === m.id} onToggle={onToggle} />)}
      </ul>
    </Focusable>}
  </section>;
});
