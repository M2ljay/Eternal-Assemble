// Play Retro Games Club: the page that `window.__eternalAssemble.openClubCompletion`
// opens in the expanded Discord view (docs/CLUB-COMPLETION.md). It shows the
// game's thread (or the event's channel to pick it from) with what to send.
// It never sends: `/completed` is a Discord slash command, and this view's
// composer can only post plain text. The QR code opens the same thread in the
// Discord phone app, where the user runs the command themselves.
import { call } from "@decky/api";
import { Focusable } from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { CLUB_EVENT_LABELS, ClubEvent, commandParts } from "../clubCompletion";
import { ChatView } from "./ChatFullscreen";
import { BtnComp, RowComp, ThreadBrowser } from "./ThreadBrowser";
import { HINT, STEEL } from "../palette";
import { MiniBtn, OPTION_B, RowBtn, SectionCaps, hairlineBackground } from "./Styled";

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

// 1.1.5 (Option B): thread choices are hairline rows on the starfield with Core's row focus; the list's own buttons
// are compact translucent buttons with the short line.
const Row: RowComp = ({ onClick, active, children }) =>
  <RowBtn active={active} onClick={onClick} minHeight={40}>{children}</RowBtn>;
const Btn: BtnComp = ({ onClick, disabled, children }) =>
  <MiniBtn disabled={disabled} onClick={onClick}>{children}</MiniBtn>;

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
  // 1.1.5 (Gemini's Z35 spec, Option B): the command's options as clean summary rows over hairlines (Event,
  // RetroAchievements username, Screenshot), the option's own name small at the right. Nothing here sends: the
  // command is run from the phone (see the QR code), so there is no Post button.
  const label: Record<string, string> = { event: t("club_row_event"), ra_username: t("club_row_ra"), screenshot: t("club_row_screenshot") };
  const row = (name: string, value: string | null, fallback: string) =>
    <div key={name} data-club-row={name} style={{ display: "flex", alignItems: "baseline", gap: 12, padding: "7px 10px 8px", background: hairlineBackground() }}>
      <span style={{ width: 190, flexShrink: 0, fontSize: 13, color: HINT }}>{label[name] ?? name}</span>
      <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: value ? 650 : 400, color: value ? "#fff" : STEEL, fontStyle: value ? "normal" : "italic",
        overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{value ?? fallback}</span>
      <span style={{ flexShrink: 0, fontSize: 12, color: OPTION_B.sectionGrey, fontFamily: "monospace" }}>{name}:</span>
    </div>;
  return <div style={{ flexShrink: 0, display: "flex", gap: 14, alignItems: "flex-start", padding: "4px 0 10px", marginBottom: 6, background: "transparent" }}>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 12, color: HINT, marginBottom: 4 }}>{CLUB_EVENT_LABELS[data.event]} · {data.guildName}</div>
      <div style={{ fontSize: 13, marginBottom: 2 }}>{t(inThread ? "club_run" : "club_run_channel", { cmd: "/completed" })}</div>
      <SectionCaps style={{ margin: "8px 0 2px" }}>{t("club_summary")}</SectionCaps>
      <div>
        {parts.map((p) => row(p.name, p.value, t(p.name === "screenshot" ? "club_opt_screenshot" : "club_opt_ra_missing")))}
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
