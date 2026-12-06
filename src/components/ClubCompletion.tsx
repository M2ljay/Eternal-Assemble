// Play Retro Games Club: the page that `window.__eternalAssemble.openClubCompletion`
// opens in the expanded Discord view (docs/CLUB-COMPLETION.md). It shows the
// game's thread (or the event's channel to pick it from) with what to send.
// It never sends: `/completed` is a Discord slash command, and this view's
// composer can only post plain text. The QR code opens the same thread in the
// Discord phone app, where the user runs the command themselves.
import { call } from "@decky/api";
import { DialogButton, Focusable } from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { CLUB_EVENT_LABELS, ClubEvent, commandParts } from "../clubCompletion";
import { ChatView } from "./ChatFullscreen";
import { BtnComp, RowComp, ThreadBrowser } from "./ThreadBrowser";
import { GUNMETAL, GUNMETAL_RAISED, HINT, STEEL } from "../palette";

export type ClubTarget =
  | { type: "thread"; id: string; name: string }
  | { type: "channel"; id: string; name: string; forum: boolean; why: "thread_not_found" | "thread_ambiguous"; candidates: { id: string; name: string }[] };

// Plain data: it is part of the view's history (compared with JSON.stringify).
export type ClubPageData = {
  guildId: string;
  guildName: string;
  event: ClubEvent;
  title: string;
  raUsername?: string;
  target: ClubTarget;
};

const ONE_LINE = { overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" } as const;
const QR_OK = /^data:image\/(svg\+xml|png);base64,[A-Za-z0-9+/=]+$/;

const Row: RowComp = ({ onClick, active, children }) =>
  <DialogButton onClick={onClick} style={{ display: "flex", alignItems: "center", gap: 8, textAlign: "left", padding: "8px 12px", minWidth: 0, width: "100%", marginBottom: 4, background: active ? GUNMETAL_RAISED : undefined }}>{children}</DialogButton>;
const Btn: BtnComp = ({ onClick, disabled, children }) =>
  <DialogButton disabled={disabled} onClick={onClick} style={{ width: "auto", minWidth: 0, padding: "6px 12px", flexShrink: 0 }}>{children}</DialogButton>;

function useQr(guildId: string, channelId: string): string | null {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setQr(null);
    call<[string, string], string | null>("club_qr", guildId, channelId)
      .then((r) => { if (live && typeof r === "string" && r.length < 256 * 1024 && QR_OK.test(r)) setQr(r); })
      .catch(() => {});
    return () => { live = false; };
  }, [guildId, channelId]);
  return qr;
}

function Instructions({ data, inThread }: { data: ClubPageData; inThread: boolean }) {
  const qr = useQr(data.guildId, data.target.id);
  const parts = commandParts({ event: data.event, title: data.title, raUsername: data.raUsername });
  const chip = (name: string, value: string | null, fallback: string) =>
    <span key={name} style={{ display: "inline-block", margin: "0 6px 4px 0", padding: "2px 8px", borderRadius: 6, background: GUNMETAL_RAISED, fontSize: 12 }}>
      <span style={{ color: HINT }}>{name}:</span> {value ?? <i style={{ color: STEEL }}>{fallback}</i>}
    </span>;
  return <div style={{ flexShrink: 0, display: "flex", gap: 14, alignItems: "flex-start", padding: "10px 12px", marginBottom: 10, borderRadius: 10, background: GUNMETAL }}>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 12, color: HINT, marginBottom: 4 }}>{CLUB_EVENT_LABELS[data.event]} · {data.guildName}</div>
      <div style={{ fontSize: 13, marginBottom: 6 }}>{t(inThread ? "club_run" : "club_run_channel", { cmd: "/completed" })}</div>
      <div>
        {parts.map((p) => chip(p.name, p.value, t(p.name === "screenshot" ? "club_opt_screenshot" : "club_opt_ra_missing")))}
      </div>
      <div style={{ fontSize: 12, color: STEEL, lineHeight: 1.45, marginTop: 4 }}>{t(inThread ? "club_phone" : "club_phone_channel")}</div>
    </div>
    {qr && <img src={qr} alt={t("club_qr_alt")} style={{ width: 104, height: 104, flexShrink: 0, borderRadius: 6, background: "#fff", padding: 3 }} />}
  </div>;
}

// The event's channel: the closest threads first, then the channel's own list.
function ChannelPicker({ data, onPick }: { data: ClubPageData; onPick: (th: { id: string; name: string }) => void }) {
  const target = data.target as Extract<ClubTarget, { type: "channel" }>;
  const box = useRef<HTMLDivElement | null>(null);
  // Controller focus on the first choice, as if the user had moved there:
  // the same native focus the chat view uses for its composer.
  useEffect(() => {
    const id = setTimeout(() => {
      const el = box.current?.querySelector<HTMLElement>("button, [tabindex], input");
      el?.focus?.();
    }, 700);
    return () => clearTimeout(id);
  }, [target.id]);
  return <div ref={box} style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "2px 6px 2px 2px" }}>
    <div style={{ fontSize: 13, margin: "2px 0 8px", color: STEEL }}>
      {t(target.why === "thread_ambiguous" ? "club_pick_ambiguous" : "club_pick_missing", { title: data.title, channel: target.name })}
    </div>
    {target.candidates.length > 0 && <Focusable flow-children="column" style={{ marginBottom: 8 }}>
      {target.candidates.map((th) => <Row key={th.id} onClick={() => onPick(th)}><span style={{ flex: 1, minWidth: 0, ...ONE_LINE }}>{th.name}</span></Row>)}
    </Focusable>}
    <ThreadBrowser channelId={target.id} channelName={target.name} forum={target.forum} onOpen={(th) => onPick({ id: th.id, name: th.name })} Row={Row} Btn={Btn} size={14} />
  </div>;
}

export function ClubCompletionPage({ data, openThread }: { data: ClubPageData; openThread: (th: { id: string; name: string }) => void }) {
  const inThread = data.target.type === "thread";
  return <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
    <Instructions data={data} inThread={inThread} />
    {inThread
      ? <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
        <ChatView key={data.target.id} channelId={data.target.id} channelName={data.target.name} isDm={false} embedded initialFocus="composer" />
      </div>
      : <ChannelPicker data={data} onPick={openThread} />}
    <div style={{ flexShrink: 0, fontSize: 12, color: HINT, marginTop: 6 }}>{t("club_hints")}</div>
  </div>;
}
