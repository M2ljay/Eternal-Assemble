import { FaDiscord } from "react-icons/fa";
// Vue Discord étendue native Steam : aucune BrowserView CEF pré-Vesktop.
import { Focusable, ModalRoot, NavEntryPositionPreferences, showModal } from "@decky/ui";
import { call } from "@decky/api";
import { useEffect, useRef, useState } from "react";
import { ChatView } from "./ChatFullscreen";
import { CoreStars, coreStarfieldBehindOf } from "./CoreStars";
import { ExpandedNavContext } from "./ExpandedNav";
import { useSteamcordState } from "../hooks/useSteamcordState";
import { EVENT_ACTIVE, EventDetail, SCEvent, whenLabel } from "./EventsPanel";
import { CONTROL_RADIUS, CORE_CONTROLS_CLASS, CoreControlsStyle, FULL_BLEED, HAIRLINE_CLASS, LIVE, LivePill, ONLINE, OPTION_B, SHORT_CLASS, SectionCaps, chromeHideMarkerRef, hexA, rowLook, shortHalo, useCoreFieldLook, OnStarfield } from "./Styled";
import { IcBell, IcChat, IcGear, IcPanel, IcPhone, IcUser } from "./Icons";
import { t } from "../i18n";
import { FaUserFriends } from "react-icons/fa";
import { FriendsHub, activityLine } from "./FriendsHub";
import { GuildMembers } from "./GuildMembers";
import { openPersonMenu } from "./PersonMenu";
import { ExternalPage, setExternalNavigator, useOpenChat } from "./ExpandedNav";
import { ClubCompletionPage, ClubPageData } from "./ClubCompletion";
import { useDmChannels } from "../hooks/useDmChannels";
import { DmPinButton } from "./DmPinButton";
import { BLACK, CRIMSON, CRIMSON_TEXT, GUNMETAL_RAISED, HINT, RADIUS_FLOAT, STATUS_NEUTRAL, STATUS_WARN } from "../palette";
import { FaHeadphonesAlt, FaMicrophoneAlt, FaMicrophoneAltSlash, FaPhoneSlash } from "react-icons/fa";

const ModalRootAny = ModalRoot as any;
type Recipient = { id: string; avatar: string | null; status?: string; activity?: any; custom?: any };
type Dm = { id: string; name: string; icon: string | null; type: number; recipients: Recipient[]; active_call?: boolean; pinned?: boolean };
type Mode = "dms" | "friends" | "servers" | "events" | "call" | "settings";
// Une page du bloc de droite. Un chat retient la section d'où il a été ouvert,
// pour garder la barre latérale allumée dessus.
type PageKind = { kind: "section"; mode: Mode }
  | { kind: "chat"; mode: Mode; channelId: string; name: string; isDm: boolean }
  | { kind: "members"; mode: Mode; guildId: string; name: string }
  | { kind: "club"; mode: Mode; data: ClubPageData };
// `from` = la page D'OÙ celle-ci a été ouverte, ou null si c'est une page
// racine (une section choisie dans la barre latérale). C'est ce qui distingue
// « remonter d'un niveau » (B) de « revenir en arrière dans l'historique »
// (L1) — voir `up()`.
type Page = PageKind & { id: number; from: number | null };
const NAV_MAX = 30;
const samePage = (a: Page, b: PageKind) => {
  const { id, from, ...bare } = a;
  return JSON.stringify(bare) === JSON.stringify(b);
};

// La navigation manette appelle scrollIntoView sur l'élément focalisé, et le
// navigateur fait défiler TOUS les ancêtres, overflow:hidden compris : la carte
// entière montait et la barre latérale sortait de l'écran (retour user 15/09).
// Seule la colonne de droite a le droit de défiler (plus la barre latérale quand
// elle ne tient pas en hauteur, voir SIDEBAR_FIT) ; les autres sont ramenées.
const pinTop = (e: any) => { if (e.currentTarget.scrollTop) e.currentTarget.scrollTop = 0; };
// #52 (bastiHST90, 24/09) : sur un Steam Deck la fenêtre Big Picture ne fait
// que 853×533 px CSS, la vue (80vh) ~427 px, et les sept entrées de la barre
// latérale en demandaient ~460 — « Retour au panneau » sortait par le bas, coupé.
// Sous 640 px de haut on resserre ; et si ça ne suffit toujours pas, la barre
// défile (sans barre visible) au lieu de rogner.
const SIDEBAR_FIT = `.sc-xv-side::-webkit-scrollbar { display: none; }
@media (max-height: 640px) {
  .sc-xv-side { padding-top: 8px !important; padding-bottom: 8px !important; }
  .sc-xv-brand { padding: 2px 8px 8px !important; }
  .sc-xv-item { padding-top: 7px !important; padding-bottom: 7px !important; margin-bottom: 3px !important; }
  .sc-xv-foot { padding-top: 6px !important; }
}`;

// Core's look (Core by Eternal): black means starfield. The view's root carries
// CORE_PAGE_CLASS, which Core lists as a page host: with Core UI on, Core marks
// it data-core-ui-host="1" and draws its animated Starfield inside it. The root
// sits in an opaque black frame (CORE_FRAME_CLASS): Core clears a host it finds
// inside another host (data-core-ui-host="nested"), and the Steam page behind
// the modal then showed through the whole view. The frame keeps it opaque in
// every case.
// 1.1.4 (owner rule: every black background has Core's high-resolution starfield): when Core is not drawing its
// Starfield in the root, the frame draws Core's own generator (CoreStars: ../coreStarfield.ts, a verbatim copy of
// Core's) on a canvas at devicePixelRatio, drifting slowly, under the page. It replaces the still, tiled image of six
// radial-gradient dots. The canvas hides itself when Core's Starfield is behind the page (coreStarfieldBehind), so the
// two fields never stack.
// 1.1.8 (Core 3.4.25 AF6, tour 3.4.24 capture 73: "a black background with no stars at 50%,30%
// (div.assemble-core-frame)"): Core had marked the page data-core-ui-host="1", yet no Core canvas showed in it, and a
// stylesheet rule keyed on that mark alone hid this canvas with !important, so the frame was plain black. The mark is
// no longer enough: this canvas stands down only while Core's own canvas (canvas[data-core-ui-stars], the first child
// Core puts in the page) is actually drawn over the page: shown and with a size. The rule is gone with it (it was also
// a relational selector, which Core 3.4.25 keeps out of every injected stylesheet).
export const CORE_PAGE_CLASS = "assemble-core-page";
const CORE_FRAME_CLASS = "assemble-core-frame";
export const coreStarfieldBehind = coreStarfieldBehindOf(CORE_PAGE_CLASS);

// #98 (nawavon) : par-dessus les menus Steam, la fenêtre modale de Steam
// commence SOUS la barre du haut (mesuré BC-250 : position absolute, top 40 px)
// alors que la vue gardait 80vh : sur un Deck (533 px CSS), elle dépassait
// d'environ 30 px sur la barre du bas. On borne la hauteur à la place réelle
// entre le haut de la vue et le bas de la fenêtre modale.
function useFitHeight(marker: { current: HTMLDivElement | null }) {
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    // Plugin code runs in SharedJSContext but renders into the Big Picture
    // window: sizes must come from the window that shows the view.
    let view: Window | null = null;
    const fit = () => {
      const m = marker.current;
      const win = m?.ownerDocument?.defaultView;
      if (!m || !win) return;
      if (view !== win) {
        view?.removeEventListener("resize", fit);
        view = win;
        win.addEventListener("resize", fit);
      }
      // Measure the modal box itself, not our own top: Steam centres a
      // shorter view vertically, so our top moves with the height we set.
      let box = m.parentElement, pad = 0;
      while (box) {
        const cs = win.getComputedStyle(box);
        // Only the space above us: the bottom padding is free to use (in
        // game the view always overlapped it), only the box's edge is not.
        pad += (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.borderTopWidth) || 0);
        if (cs.position === "absolute" || cs.position === "fixed") break;
        box = box.parentElement;
      }
      if (!box) return;
      // clientHeight ignores the opening animation's transform.
      const free = box.clientHeight - pad - 8;
      const next = Math.round(Math.max(240, Math.min(win.innerHeight * 0.8, free)));
      setHeight((h) => (h === next ? h : next));
    };
    fit();
    // The modal slides in: measure again once it has settled.
    const timers = [100, 350, 800, 1500].map((ms) => setTimeout(fit, ms));
    return () => { timers.forEach(clearTimeout); view?.removeEventListener("resize", fit); };
  }, []);
  return height;
}

// Discord's presence colours for the dot on an avatar (green only for online, Discord's own meaning).
export const PRESENCE_DOT: Record<string, string> = { online: LIVE.color, idle: STATUS_WARN, dnd: CRIMSON, invisible: STATUS_NEUTRAL };

function Avatar({ dm }: { dm: Dm }) {
  const name = dm.name || "?";
  const url = dm.type === 3 && dm.icon ? `https://cdn.discordapp.com/channel-icons/${dm.id}/${dm.icon}.webp?size=64`
    : dm.recipients?.[0]?.avatar ? `https://cdn.discordapp.com/avatars/${dm.recipients[0].id}/${dm.recipients[0].avatar}.webp?size=64` : null;
  const base = { width: 38, height: 38, borderRadius: "50%", objectFit: "cover" as const, flexShrink: 0 };
  // 1.1.5 (Option B rows): a one-to-one conversation shows the person's status as a dot on the avatar.
  const dot = dm.type !== 3 ? PRESENCE_DOT[dm.recipients?.[0]?.status || ""] : undefined;
  return <span style={{ position: "relative", width: 38, height: 38, flexShrink: 0, display: "inline-flex" }}>
    {url ? <img src={url} width={38} height={38} style={base} /> : <div style={{ ...base, background: "#2A2F36", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700 }}>{name[0]?.toUpperCase()}</div>}
    {dot && <span aria-hidden="true" style={{ position: "absolute", right: -1, bottom: -1, width: 12, height: 12, borderRadius: "50%", background: dot, border: "2px solid #000000", boxSizing: "border-box" }} />}
  </span>;
}

function SidebarItem({ active, icon, label, badge, onPick }: { active: boolean; icon: any; label: string; badge?: any; onPick: () => void }) {
  const [focused, setFocused] = useState(false);
  // 1.1.3 (Core 3.4.15 queue, item 13): rounded entries inset from the panel's edges; black at rest; selected = raised
  // with the crimson bar in the left gutter (rowLook), focused = the focus grey with the same bar. The text starts
  // clear of the bar (18 px in; the bar is 6 to 9 px).
  return <Focusable noFocusRing onClick={onPick} onActivate={onPick} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onGamepadFocus={() => setFocused(true)} onGamepadBlur={() => setFocused(false)} className="sc-xv-item" style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 12px 11px 18px", margin: "0 10px 5px", color: active || focused ? "#fff" : "#D6DCE4", fontWeight: active ? 700 : 500, ...rowLook(active, focused, "transparent") }}>{icon}<span style={{ flex: 1 }}>{label}</span>{badge}</Focusable>;
}

function Tile({ children, onClick, flex, active, onSecondary }: { children: any; onClick: () => void; flex?: boolean; active?: boolean; embedded?: boolean; onSecondary?: () => void }) {
  const [focused, setFocused] = useState(false);
  return <Focusable noFocusRing onClick={onClick} onActivate={onClick} onSecondaryButton={onSecondary} onSecondaryActionDescription={onSecondary ? t("xv_more") : undefined} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onGamepadFocus={() => setFocused(true)} onGamepadBlur={() => setFocused(false)} style={{ ...(flex ? { flex: 1, minWidth: 0 } : { flexShrink: 0 }), display: "flex", alignItems: "center", gap: 11, padding: "10px 12px 10px 16px", ...rowLook(false, focused), ...(active && !focused ? { background: hexA(ONLINE, .28) } : {}) }}>{children}</Focusable>;
}

// Une conversation privée = son chat ET son appel, sur la même ligne (comme
// Serveurs réunit salons texte et vocaux) : A ouvre le chat, droite puis A
// appelle ou rejoint l'appel en cours.
function DmRow({ dm, onOpen }: { dm: Dm; onOpen: () => void }) {
  const [busy, setBusy] = useState(false);
  const openChat = useOpenChat();
  // Y : menu de la personne pour un MP à deux (un groupe n'a pas de « personne »).
  const other = dm.type !== 3 ? dm.recipients?.[0] : undefined;
  const menu = other ? () => openPersonMenu({ id: other.id, name: dm.name || "MP", relationship: (other as any).relationship, dmChannelId: dm.id }, openChat) : undefined;
  const onCall = () => {
    if (busy) return;
    setBusy(true);
    call("dm_call", dm.id, !!dm.active_call).catch(() => {}).finally(() => setTimeout(() => setBusy(false), 2000));
  };
  // MP à deux : l'activité en cours de la personne passe avant « Message privé ».
  const sub = dm.active_call ? t("xv_call") : dm.type === 3 && dm.recipients?.length ? t("members", { count: dm.recipients.length + 1 }) : (activityLine(dm.recipients?.[0]) || t("private_message"));
  // One rounded row straight on the starfield (1.1.3, Core 3.4.15: no gunmetal
  // boxes; only the focused part takes the grey plate), everything centred on one line: the conversation (A opens the chat), pin, then Call as
  // a raised square icon button inside the row.
  const callLabel = dm.active_call ? t("join") : t("call");
  // 1.1.5 (Option B): the row stands over a hairline, hidden while the conversation or one of its buttons is focused.
  return <Focusable flow-children="row" className={HAIRLINE_CLASS} navEntryPreferPosition={NavEntryPositionPreferences.FIRST} {...({ resetNavOnEntry: true } as any)}
    style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2, paddingRight: 10, minHeight: 60, boxSizing: "border-box", borderRadius: CONTROL_RADIUS }}>
    <Tile flex embedded onClick={onOpen} onSecondary={menu}>
      <Avatar dm={dm} />
      <span style={{ minWidth: 0, flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", textAlign: "left" }}>
        <span style={{ display: "block", fontWeight: 650, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{dm.name || "MP"}</span>
        <span style={{ display: "block", marginTop: 2, fontSize: 12, opacity: dm.active_call ? .9 : .58, color: dm.active_call ? ONLINE : undefined, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{sub}</span>
      </span>
      <span style={{ display: "flex", flexShrink: 0 }}><IcChat /></span>
    </Tile>
    <span style={{ display: "flex", alignItems: "center", flexShrink: 0 }}><DmPinButton channel={dm} /></span>
    <CallSquare label={busy ? "…" : callLabel} live={!!dm.active_call} onClick={onCall} />
  </Focusable>;
}

// Call / Join for a DM: a raised square icon button (Core) with the control
// corners; on focus the short crimson line underneath, inside the box (1.1.3,
// Core 3.4.15 queue, item 23). A call already running keeps the online colour.
function CallSquare({ label, live, onClick }: { label: string; live: boolean; onClick: () => void }) {
  const [focused, setFocused] = useState(false);
  return <Focusable noFocusRing className={SHORT_CLASS} onClick={onClick} onActivate={onClick} aria-label={label} title={label}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onGamepadFocus={() => setFocused(true)} onGamepadBlur={() => setFocused(false)}
    style={{ width: 40, height: 40, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18,
      borderRadius: CONTROL_RADIUS,
      // 1.1.5 (Option B): a compact button on translucent gunmetal.
      ...shortHalo(focused, { rest: OPTION_B.button, widthPx: 20 }),
      color: live ? ONLINE : focused ? "#fff" : "#D6DCE4" }}>
    <IcPhone />
  </Focusable>;
}

// A compact text or icon button inside a row or a strip (Join Voice, Open, Mic, Deaf, Leave): translucent gunmetal at
// rest (crimson while switched on), the grey plate with the short crimson line when focused (white on crimson).
function CompactBtn({ label, onClick, on, danger, width, children }: { label: string; onClick: () => void; on?: boolean; danger?: boolean; width?: number; children: any }) {
  const [focused, setFocused] = useState(false);
  return <Focusable noFocusRing className={SHORT_CLASS} onClick={onClick} onActivate={onClick} aria-label={label} title={label}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onGamepadFocus={() => setFocused(true)} onGamepadBlur={() => setFocused(false)}
    style={{ height: 36, minWidth: width ?? 36, padding: width ? 0 : "0 12px", boxSizing: "border-box", flexShrink: 0, display: "flex", alignItems: "center",
      justifyContent: "center", gap: 6, fontSize: 13, fontWeight: 650, borderRadius: CONTROL_RADIUS,
      color: danger && !on && !focused ? CRIMSON_TEXT : "#fff",
      ...shortHalo(focused, { filled: on ? CRIMSON : undefined, rest: on ? CRIMSON : OPTION_B.button, widthPx: width ? 16 : 20 }) }}>
    {children}
  </Focusable>;
}

// 1.1.5 (Gemini's Z35 spec): while you are in a call, a compact Voice Connected strip at the bottom of the side panel
// (translucent gunmetal, a 1 px edge of Discord's live green): the channel, Open (the call page) and Mic, Deaf, Leave.
function SidebarVoiceStrip({ onOpen }: { onOpen: () => void }) {
  const state = useSteamcordState();
  const vc = state?.vc;
  if (!vc?.channel_id) return null;
  const muted = !!state?.me?.is_muted, deafened = !!state?.me?.is_deafened;
  return <div data-assemble-voice-strip="1" style={{ margin: "0 10px 8px", padding: "9px 10px 10px", borderRadius: 10, background: OPTION_B.strip, border: `1px solid ${LIVE.edge}` }}>
    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: LIVE.color }}>
      <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: "50%", background: LIVE.color, flexShrink: 0 }} />{t("voice_connected")}
    </div>
    <div style={{ marginTop: 2, fontSize: 13, fontWeight: 650, color: "#fff", overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
      {vc.channel_name || t("private_message")}{vc.guild_name ? <span style={{ color: HINT, fontWeight: 500 }}> · {vc.guild_name}</span> : null}
    </div>
    <Focusable flow-children="row" style={{ display: "flex", gap: 5, marginTop: 8 }}>
      <CompactBtn label={t("xv_open")} onClick={onOpen}>{t("xv_open")}</CompactBtn>
      <span style={{ flex: 1 }} />
      <CompactBtn label={t(muted ? "voice_unmute" : "voice_mute")} on={muted} width={36} onClick={() => { call("toggle_mute").catch(() => {}); }}>{muted ? <FaMicrophoneAltSlash /> : <FaMicrophoneAlt />}</CompactBtn>
      <CompactBtn label={t(deafened ? "voice_listen" : "voice_deafen")} on={deafened} width={36} onClick={() => { call("toggle_deafen").catch(() => {}); }}><FaHeadphonesAlt /></CompactBtn>
      <CompactBtn label={t("voice_leave")} danger width={36} onClick={() => { call("disconnect_vc").catch(() => {}); }}><FaPhoneSlash /></CompactBtn>
    </Focusable>
  </div>;
}

// Where the side panel reads your Discord status (index.tsx owns it: the Quick Access status picker).
export type StatusSource = { get: () => string; listeners: Set<(s: string) => void> };

// 1.1.5 (Gemini's Z35 spec): you, at the very bottom of the side panel: avatar, status dot, name. Information only
// (not a control: your status is changed from Quick Access), so it takes no focus.
function SidebarUser({ statusSource }: { statusSource?: StatusSource }) {
  const me = useSteamcordState()?.me;
  const [status, setStatus] = useState<string>(() => statusSource?.get() ?? "online");
  useEffect(() => {
    if (!statusSource) return;
    const fn = (s: string) => setStatus(s);
    statusSource.listeners.add(fn);
    setStatus(statusSource.get());
    return () => { statusSource.listeners.delete(fn); };
  }, [statusSource]);
  if (!me) return null;
  const url = me.id && me.avatar ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.webp?size=64` : "https://cdn.discordapp.com/embed/avatars/0.png";
  return <div data-assemble-user-strip="1" style={{ display: "flex", alignItems: "center", gap: 10, margin: "4px 10px 0", padding: "8px 8px 2px 8px" }}>
    <span style={{ position: "relative", width: 32, height: 32, flexShrink: 0 }}>
      <img src={url} width={32} height={32} style={{ width: 32, height: 32, borderRadius: "50%", objectFit: "cover", display: "block" }} />
      <span aria-hidden="true" style={{ position: "absolute", right: -1, bottom: -1, width: 11, height: 11, borderRadius: "50%", background: PRESENCE_DOT[status] || PRESENCE_DOT.online, border: "2px solid #000000", boxSizing: "border-box" }} />
    </span>
    <span style={{ minWidth: 0, flex: 1, fontSize: 13, fontWeight: 650, color: "#fff", overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{me.global_name || me.username}</span>
  </div>;
}

// Tous les événements de tous les serveurs, en un seul endroit : sous chaque
// serveur ils n'apparaissent qu'une fois ce serveur ouvert, donc introuvables
// quand on ne sait pas lequel en a (retour user 15/09).
function EventRow({ ev }: { ev: SCEvent }) {
  const [busy, setBusy] = useState(false);
  const live = ev.status === EVENT_ACTIVE;
  const meta = [ev.guild, live ? "" : whenLabel(ev.start), ev.location, ev.count ? `${ev.count} ${t("event_interested_count")}` : ""].filter(Boolean).join(" · ");
  const join = () => {
    if (busy || !ev.channel_id) return;
    setBusy(true);
    call("join_vc", ev.channel_id, ev.guild_id).catch(() => {}).finally(() => setTimeout(() => setBusy(false), 1500));
  };
  return <Focusable flow-children="row" className={HAIRLINE_CLASS} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2, paddingRight: 10, borderRadius: CONTROL_RADIUS }}>
    <Tile flex onClick={() => showModal(<EventDetail ev={ev} />)}>
      {ev.image ? <img src={`https://cdn.discordapp.com/guild-events/${ev.id}/${ev.image}.png?size=128`} style={{ width: 68, height: 38, objectFit: "cover", flexShrink: 0 }} /> : <span style={{ width: 38, height: 38, display: "flex", alignItems: "center", justifyContent: "center", background: GUNMETAL_RAISED, flexShrink: 0 }}><IcBell /></span>}
      <span style={{ minWidth: 0, flex: 1 }}>
        <span style={{ display: "block", fontWeight: 650, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
          {live && <><LivePill>{t("event_live")}</LivePill>{" "}</>}{ev.name}
        </span>
        {meta && <span style={{ display: "block", marginTop: 2, fontSize: 12, color: HINT, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{meta}</span>}
      </span>
    </Tile>
    {live && ev.channel_id && <CompactBtn label={t("event_join")} onClick={join}>{busy ? "…" : t("event_join")}</CompactBtn>}
  </Focusable>;
}

export function DiscordExpandedModal({ closeModal, serverContent, callContent, settingsContent, onClosed, initialPage, statusSource }: { closeModal?: () => void; serverContent?: any; callContent?: any; settingsContent?: any; onClosed?: () => void; initialPage?: ExternalPage; statusSource?: StatusSource }) {
  const fitMarker = useRef<HTMLDivElement | null>(null);
  const fitHeight = useFitHeight(fitMarker);
  const coreFieldLook = useCoreFieldLook();
  // Démontage = vue refermée, quel que soit le chemin (B, bouton, Steam).
  const closedRef = useRef(onClosed);
  closedRef.current = onClosed;
  useEffect(() => () => { closedRef.current?.(); }, []);
  // Historique (demande user 15/09) : sections et chats s'empilent dans le bloc
  // de droite ; L1 recule, R1 avance, B recule puis ferme. Changer de page ne
  // coupe rien — appel, Go Live, direct : c'est seulement l'affichage.
  // Opened for a club completion (window.__eternalAssemble): that page is the
  // root, so B closes the view and hands control back.
  const [nav, setNav] = useState<{ pages: Page[]; index: number }>(() => ({
    pages: [initialPage?.kind === "club" ? { kind: "club", mode: "servers", data: initialPage.data, id: 0, from: null } : { kind: "section", mode: "dms", id: 0, from: null }],
    index: 0,
  }));
  const navRef = useRef(nav);
  navRef.current = nav;
  const seq = useRef(0);
  const page = nav.pages[nav.index];
  const mode = page.mode;
  // `nested` : la nouvelle page est un CONTENU ouvert depuis la page courante
  // (un chat, les membres d'un serveur, l'appel qu'on vient de rejoindre). Une
  // section choisie dans la barre latérale, elle, est une racine : B la ferme.
  const navigate = (next: PageKind, nested = false) => setNav((cur) => {
    if (samePage(cur.pages[cur.index], next)) return cur;
    const page: Page = { ...next, id: ++seq.current, from: nested ? cur.pages[cur.index].id : null };
    const pages = [...cur.pages.slice(0, cur.index + 1), page].slice(-NAV_MAX);
    return { pages, index: pages.length - 1 };
  });
  const go = (m: Mode) => navigate({ kind: "section", mode: m });
  const openChat = (channelId: string, name: string, isDm: boolean) => navigate({ kind: "chat", mode, channelId, name, isDm }, true);
  const openMembers = (guildId: string, name: string) => navigate({ kind: "members", mode, guildId, name }, true);
  // A club request while the view is open: a new page in the history (B returns).
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  useEffect(() => {
    const fn = (p: ExternalPage) => { if (p?.kind === "club") navigateRef.current({ kind: "club", mode: "servers", data: p.data }, true); };
    setExternalNavigator(fn);
    return () => setExternalNavigator(null);
  }, []);
  // Picking the thread on a club channel page: the same page, on the thread.
  const openClubThread = (data: ClubPageData, th: { id: string; name: string }) =>
    navigate({ kind: "club", mode, data: { ...data, target: { type: "thread", id: th.id, name: th.name } } }, true);
  // B = REMONTER D'UN NIVEAU, pas reculer dans l'historique (retour user
  // 20/09) : en dépilant l'historique il fallait autant d'appuis qu'on avait
  // visité de pages pour rendre la main au QAM. Maintenant, depuis un contenu
  // (conversation, membres d'un serveur, appel rejoint) on revient à la page
  // d'où il a été ouvert ; depuis une section, la vue se ferme — un appui, le
  // QAM. L'historique complet reste sur L1 / R1.
  const up = () => {
    const cur = navRef.current;
    const here = cur.pages[cur.index];
    if (here.from === null) return false;      // page racine → fermer la vue
    let target = cur.pages.findIndex((p) => p.id === here.from);
    // Parent sorti de l'historique (NAV_MAX) : la racine la plus proche fait
    // l'affaire ; s'il n'y en a plus, fermer vaut mieux que sauter n'importe où.
    if (target < 0) for (let i = cur.index - 1; i >= 0; i--) if (cur.pages[i].from === null) { target = i; break; }
    if (target < 0) return false;
    setNav((c) => ({ ...c, index: Math.min(target, c.pages.length - 1) }));
    return true;
  };
  const back = () => {
    if (navRef.current.index === 0) return false;
    setNav((cur) => ({ ...cur, index: Math.max(0, cur.index - 1) }));
    return true;
  };
  const forward = () => setNav((cur) => ({ ...cur, index: Math.min(cur.pages.length - 1, cur.index + 1) }));
  // Rejoindre un appel (salon vocal, MP, événement) → la vue passe sur « Appel en
  // cours » (demande user 15/09). Seulement quand l'appel CHANGE : rester sur
  // une autre page pendant l'appel reste possible, et L1/B ramène d'où l'on vient.
  const vcId: string | null = useSteamcordState()?.vc?.channel_id ?? null;
  const lastVcId = useRef<string | null>(null);
  useEffect(() => {
    if (vcId && vcId !== lastVcId.current) navigate({ kind: "section", mode: "call" }, true);
    lastVcId.current = vcId;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vcId]);
  // Un même appui peut arriver par deux chemins (prop du Focusable ET écouteur
  // DOM ci-dessous) : on n'agit qu'une fois.
  const lastNavAt = useRef(0);
  const navOnce = (fn: () => boolean | void) => {
    const now = Date.now();
    if (now - lastNavAt.current < 120) return true;
    lastNavAt.current = now;
    return fn();
  };
  // B, L1, R1 écoutés sur un VRAI nœud DOM, en capture. Quand le focus est dans
  // le chat intégré, B ne passait pas par onCancel : il remontait jusqu'à la
  // fenêtre, qui se fermait et rendait la main au QAM (retour user 15/09). Même
  // parade que backNav.tsx : les props d'un Focusable ne sont pas toujours
  // câblées, l'événement vgp_* de Steam, lui, arrive toujours.
  const attachNav = (el: HTMLDivElement | null) => {
    if (!el || (el as any).__scExpandedNav) return;
    (el as any).__scExpandedNav = true;
    el.addEventListener("vgp_oncancel", (e: Event) => {
      // Page racine : rien à remonter, on laisse la vue se fermer (→ QAM).
      if (navRef.current.pages[navRef.current.index].from === null) return;
      e.preventDefault();
      e.stopPropagation();
      (e as any).stopImmediatePropagation?.();
      navOnce(up);
    }, true);
    el.addEventListener("vgp_onbuttondown", (e: any) => {
      const b = e?.detail?.button;
      if (b === 5) navOnce(back);
      else if (b === 6) navOnce(forward);
    }, true);
  };
  const { channels: dms, error: dmError } = useDmChannels<Dm>();
  const [events, setEvents] = useState<SCEvent[] | null>(null);
  useEffect(() => {
    let live = true;
    const loadEvents = () => call<[], SCEvent[]>("get_events").then((r) => { if (live) setEvents(Array.isArray(r) ? r : []); }).catch(() => { if (live) setEvents([]); });
    loadEvents();
    // Un appel qui démarre ou s'arrête pendant que la liste est ouverte doit
    // changer « Appeler » ↔ « Rejoindre » sans rouvrir la vue.
    const eventsTimer = setInterval(loadEvents, 60000);
    return () => { live = false; clearInterval(eventsTimer); };
  }, []);
  // La liste reste ouverte sous le chat : B ferme d'abord le chat puis rend la
  // même position de navigation, au lieu de renvoyer brutalement au QAM.
  const open = (id: string, name: string) => openChat(id, name, true);
  const liveEvents = (events || []).filter((ev) => ev.status === EVENT_ACTIVE).length;
  const titles: Record<Mode, [string, string]> = {
    dms: [t("xv_dms"), t("xv_dm_sub")],
    friends: [t("friends"), t("friends_sub")],
    servers: [t("tab_servers"), t("xv_servers_sub")],
    events: [t("events"), t("xv_events_sub")],
    call: [t("xv_call"), t("xv_call_sub")],
    settings: [t("xv_settings"), t("xv_settings_sub")],
  };
  // Marge de 4 px : une tuile focalisée grossit un peu et son halo était rogné à gauche.
  const scroller = { flex: 1, minHeight: 0, overflowY: "auto" as const, padding: "4px 8px 4px 4px" };
  // 1.1.5 (Gemini's Z35 spec): Discord's green Live pill on Events while one runs, and on Call while you are in one.
  const eventsBadge = events && events.length > 0
    ? (liveEvents ? <LivePill>{t("event_live")}</LivePill> : <span style={{ fontSize: 12, fontWeight: 700, opacity: .6 }}>{events.length}</span>)
    : undefined;
  const callBadge = vcId ? <LivePill>{t("event_live")}</LivePill> : undefined;
  const head: [string, string] = page.kind === "chat"
    ? [page.isDm ? page.name : `#${page.name}`, page.isDm ? t("private_message") : t("xv_text_channel")]
    : page.kind === "members" ? [page.name, t("xv_members")]
    : page.kind === "club" ? [t("club_head", { title: page.data.title }), page.data.target.type === "thread" ? page.data.target.name : `#${page.data.target.name}`]
    : titles[mode];
  const canBack = nav.index > 0, canForward = nav.index < nav.pages.length - 1;
  return <OnStarfield.Provider value={true}><ExpandedNavContext.Provider value={{ openChat, openMembers }}><ModalRootAny closeModal={closeModal} onCancel={() => { if (!navOnce(up)) closeModal?.(); }} bAllowFullSize>
    <div ref={attachNav} style={{ display: "contents" }}>
    {/* #43 : le marqueur HORS du panneau — dedans, l'effacement du cadre Steam
        remontait jusqu'à notre propre fond et rendait la vue transparente. */}
    <div ref={chromeHideMarkerRef} style={{ display: "none" }} />
    <div ref={(el) => { fitMarker.current = el; coreFieldLook(el); }} style={{ height: 0 }} />
    {/* Opaque frame: black, no outline (Core: the floating window keeps its 10 px radius). */}
    <div className={CORE_FRAME_CLASS} style={{ ...FULL_BLEED, height: fitHeight ?? "80vh", position: "relative", overflow: "hidden",
      borderRadius: RADIUS_FLOAT, backgroundColor: BLACK, boxShadow: "0 22px 60px rgba(0,0,0,.55)" }}>
    <CoreStars coreBehind={coreStarfieldBehind} />
    <Focusable flow-children="row" onScroll={pinTop}
      // L1 = 5, R1 = 6 (GamepadButton de @decky/ui) ; même mécanisme que B dans backNav.
      // 1.1.5: the page carries CORE_CONTROLS_CLASS (toggles, sliders, hairline rows; stylesheet first, first paint).
      onButtonDown={(e: any) => { const b = e?.detail?.button; if (b === 5) navOnce(back); else if (b === 6) navOnce(forward); }} className={`${CORE_PAGE_CLASS} ${CORE_CONTROLS_CLASS}`} style={{ width: "100%", height: "100%", boxSizing: "border-box", display: "flex", overflow: "hidden", position: "relative", zIndex: 1, borderRadius: "inherit", color: "#D6DCE4" }}>
      <CoreControlsStyle />
      {/* Side panel. 1.1.5 (Gemini's Z35 spec, Option B): 242 px, a light black veil over the stars (rgba(0, 0, 0, 0.42))
          and a 1 px rule on its right edge (rgba(255, 255, 255, 0.07)); the Assemble mark and name at the top; the
          voice strip and you at the bottom. */}
      <Focusable flow-children="column" className="sc-xv-side" style={{ width: "clamp(160px, 24vw, 242px)", flexShrink: 0, padding: "14px 0", overflowX: "hidden", overflowY: "auto", scrollbarWidth: "none", display: "flex", flexDirection: "column", background: OPTION_B.sidebar, borderRight: `1px solid ${OPTION_B.sidebarRule}`, boxSizing: "border-box" } as any}>
        <style>{SIDEBAR_FIT}</style>
        <div className="sc-xv-brand" style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 20px 17px", color: "#fff", flexShrink: 0 }}>
          <FaDiscord size={28} style={{ color: CRIMSON, flexShrink: 0 }} />
          <span style={{ display: "flex", flexDirection: "column", minWidth: 0, lineHeight: 1.15 }}>
            <span style={{ fontSize: 17, fontWeight: 800, letterSpacing: "0.12em" }}>{t("xv_brand").toUpperCase()}</span>
            <span style={{ fontSize: 12, fontWeight: 500, color: HINT }}>{t("xv_brand_by")}</span>
          </span>
        </div>
        <SectionCaps style={{ padding: "0 20px", margin: "0 0 7px" }}>{t("xv_navigation")}</SectionCaps>
        <SidebarItem active={mode === "dms"} icon={<IcUser />} label={t("xv_dms")} onPick={() => go("dms")} />
        <SidebarItem active={mode === "friends"} icon={<FaUserFriends />} label={t("friends")} onPick={() => go("friends")} />
        <SidebarItem active={mode === "servers"} icon={<IcChat />} label={t("tab_servers")} onPick={() => go("servers")} />
        <SidebarItem active={mode === "events"} icon={<IcBell />} label={t("events")} badge={eventsBadge} onPick={() => go("events")} />
        <SidebarItem active={mode === "call"} icon={<IcPhone />} label={t("xv_call")} badge={callBadge} onPick={() => go("call")} />
        <SidebarItem active={mode === "settings"} icon={<IcGear />} label={t("xv_settings")} onPick={() => go("settings")} />
        {/* Retour au panneau (retour user 20/09) : symétrique de l'icône qui
            ouvre cette vue depuis le QAM. Le pense-bête « B · Retour » ne
            suffisait pas — surtout quand la vue s'ouvre toute seule au
            démarrage, où rien ne dit comment revenir au panneau. */}
        <div className="sc-xv-foot" style={{ marginTop: "auto", paddingTop: 12 }}>
          <SidebarVoiceStrip onOpen={() => go("call")} />
          <SidebarItem active={false} icon={<IcPanel />} label={t("xv_to_panel")} badge={page.from === null ? <span style={{ fontSize: 12, opacity: .5 }}>B</span> : undefined} onPick={() => closeModal?.()} />
          <SidebarUser statusSource={statusSource} />
        </div>
      </Focusable>
      <Focusable flow-children="column" navEntryPreferPosition={NavEntryPositionPreferences.FIRST} onScroll={pinTop} style={{ flex: 1, minWidth: 0, minHeight: 0, overflow: "hidden", display: "flex", flexDirection: "column", padding: "clamp(12px, 2vw, 24px)" }}>
        {/* 1.1.3 (Core 3.4.15 queue, item 13): the page title follows the tab rule, one short crimson line (28 by
            3 px, rounded) inside the title's box at its start; no full-width underline, no rule under the row. */}
        <div style={{ flexShrink: 0, display: "flex", alignItems: "baseline", gap: 12, marginBottom: 14 }}><div className="assemble-xv-title" style={{ position: "relative", fontSize: 23, fontWeight: 700, color: "#fff", minWidth: 0, overflowWrap: "anywhere", paddingBottom: 12 }}>{head[0]}<span aria-hidden="true" style={{ position: "absolute", left: 0, bottom: 2, width: 28, height: 3, borderRadius: 2, background: CRIMSON }} /></div><div style={{ color: HINT, fontSize: 13, flexShrink: 0 }}>{head[1]}</div>{(canBack || canForward) && <div style={{ marginLeft: "auto", color: HINT, fontSize: 12, flexShrink: 0 }}>{canBack ? "L1 ◀" : ""}{canBack && canForward ? "  ·  " : ""}{canForward ? "▶ R1" : ""}</div>}</div>
        {page.kind === "chat" ? <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}><ChatView key={page.channelId} channelId={page.channelId} channelName={page.name} isDm={page.isDm} embedded /></div>
          : page.kind === "members" ? <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}><GuildMembers key={page.guildId} guildId={page.guildId} /></div>
          : page.kind === "club" ? <ClubCompletionPage key={page.id} data={page.data} openThread={(th) => openClubThread(page.data, th)} />
          : mode === "friends" ? <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}><FriendsHub /></div>
          : mode === "servers" ? <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>{serverContent || <div style={{ opacity: .6 }}>{t("loading_servers")}</div>}</div>
          : mode === "events" ? (events === null ? <div style={{ opacity: .65 }}>{t("loading")}</div>
            : events.length === 0 ? <div style={{ opacity: .62, lineHeight: 1.6 }}>{t("xv_no_events")}</div>
            : <Focusable flow-children="column" style={scroller}>
              {/* En direct d'abord, puis par date de début. 1.1.5: under small grey caps. */}
              {liveEvents > 0 && <SectionCaps style={{ marginTop: 2 }}>{t("xv_live_now")}</SectionCaps>}
              {events.filter((ev) => ev.status === EVENT_ACTIVE).map((ev) => <EventRow key={ev.id} ev={ev} />)}
              {events.length > liveEvents && <SectionCaps style={liveEvents ? undefined : { marginTop: 2 }}>{t("xv_upcoming")}</SectionCaps>}
              {events.filter((ev) => ev.status !== EVENT_ACTIVE).sort((a, b) => String(a.start || "").localeCompare(String(b.start || ""))).map((ev) => <EventRow key={ev.id} ev={ev} />)}
            </Focusable>)
          : mode === "call" ? <div style={scroller}>{callContent}</div>
          : mode === "settings" ? <div style={scroller}>{settingsContent || <div style={{ opacity: .6 }}>{t("xv_loading_settings")}</div>}</div>
          : dms === null ? <div style={{ opacity: .65 }}>{dmError || t("loading")}</div>
          : <Focusable data-sc-dm-list flow-children="column" style={scroller}>
            {dmError && <div role="alert">{dmError}</div>}
            {dms.length > 0 && <SectionCaps style={{ marginTop: 2 }}>{t("xv_conversations", { count: dms.length })}</SectionCaps>}
            {dms.map((dm) => <DmRow key={dm.id} dm={dm} onOpen={() => open(dm.id, dm.name || "MP")} />)}
            {dms.length === 0 && <div style={{ opacity: .6 }}>{t("no_dms")}</div>}
          </Focusable>}
      </Focusable>
    </Focusable>
    </div>
  </div></ModalRootAny></ExpandedNavContext.Provider></OnStarfield.Provider>;
}
