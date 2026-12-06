import { FaDiscord } from "react-icons/fa";
// Shared controls for Discord in Core. Keyboard and gamepad focus use Core's one
// focus standard (see focusHalo), never a lift, a glow or an outline ring.
import { DialogButton } from "@decky/ui";
import { useCallback, useContext, useState, type ReactNode } from "react";
import { OnStarfield } from "./onStarfield";
import { useQamUi } from "../qamUi";
import { IcChevronDown } from "./Icons";
import { steamClassNames } from "../steamCompat";
import { CRIMSON, CRIMSON_TEXT, GUNMETAL, GUNMETAL_RAISED, HINT, RADIUS_FLOAT, STATUS_NEUTRAL, STATUS_OK, STATUS_WARN, STEEL, textOn } from "../palette";
import { focusCssText } from "../coreFocus";
import { focusHalo, selectedRowBackground, shortBackground, shortHalo, CONTROL_RADIUS, SHORT_CLASS, PRIMARY, PRIMARY_CLASS, PRIMARY_LINE_STYLE, primaryLook } from "../focusStyle";

const Btn = DialogButton as any;

// ── Modales « full-bleed » (grille multi-POV, plein écran vidéo) ─────────────
// ModalRoot contraint son contenu à ~573px de large (DialogContent_InnerWidth,
// mesuré au CDP sur écran 1500px : tuiles squelettiques). On déborde du cadre
// en largeur viewport, centré via la marge (les % de margin se réfèrent au
// parent). PAS de position:fixed : le dialog a un transform (animation) qui
// devient le containing block du fixed → contenu effondré (mesuré : 612×28).
export const FULL_BLEED = {
  width: "96vw", marginLeft: "calc((100% - 96vw) / 2)", boxSizing: "border-box" as const,
};

// La vidéo occupe le viewport entier ; le titre se superpose à l'image.
// Le ratio reste intact (bandes noires si la source n'a pas le ratio écran).
export const VIDEO_FULL_BLEED = {
  width: "100vw", height: "100vh", margin: 0, top: 0, left: 0,
  boxSizing: "border-box" as const, position: "fixed" as const, zIndex: 2147483647,
};

// Efface le chrome du dialog Steam autour d'un contenu full-bleed (panneau
// bleu/gris `DialogContent` rgb(14,20,27), ombre, bord — retour user : « c'est
// pas très beau le fond ») et remplace le voile plein écran (un DÉGRADÉ,
// background-image) par un fond sombre uni (l'UI Steam transparaissait trop).
// ⚠️ DEUX pièges de contexte, tous deux constatés en live au CDP :
//  • `document.getElementById` du contexte plugin NE VOIT PAS le document des
//    modales showModal (il vit dans la fenêtre Big Picture, pas dans celle du
//    SharedJSContext) → on part du NŒUD RÉEL fourni par le ref React du
//    marqueur, et tout passe par SON ownerDocument ;
//  • le `window` global du contexte plugin fait 1×1px (cf. useFillHeight) →
//    mesures via ownerDocument.defaultView uniquement.
// Styles inline !important : gagnent sur les classes minifiées de Steam sans
// dépendre de leurs noms, et Steam ne re-render pas ces nœuds pendant la vie
// de la modale (vérifié en patchant en live au CDP).
// Opacité du voile, réglable (#52 : « the "full" view … is too transparent for
// my liking »). 0.94 reste le défaut — les 6 % restants suffisent à laisser
// transparaître un jeu clair ou le magasin BPM, ce qui gêne à la lecture.
// Le curseur vit dans l'onglet Réglages, qui existe AUSSI dans la vue agrandie :
// on garde donc le nœud peint pour le repeindre pendant que l'utilisateur règle,
// sinon il faudrait fermer et rouvrir la vue pour voir ce qu'on change.
let veilAlpha = 0.94;

// ⚠️ #52 (retour du 23/09) : les nœuds qu'on repeint NE SONT PAS à nous. Le fond
// `.ModalOverlayBackground` et le premier ancêtre plein écran (le fond dégradé de
// tout Big Picture) survivent à la fermeture de la modale — Steam les réutilise.
// Mesuré au CDP : après Close(), le style en ligne restait, et en jeu le QAM ou une
// notification ressortait ce noir par-dessus la partie. On note donc chaque
// propriété touchée avec sa valeur d'origine, et on la rend dès que plus aucune de
// nos modales ouvertes ne se sert du nœud.
type Touched = { markers: Set<HTMLElement>; saved: Map<string, [string, string]>; veil: boolean };
const touched = new Map<HTMLElement, Touched>();

const setOwned = (el: HTMLElement, marker: HTMLElement, prop: string, value: string, veil = false) => {
  let t = touched.get(el);
  if (!t) { t = { markers: new Set(), saved: new Map(), veil: false }; touched.set(el, t); }
  t.markers.add(marker);
  if (veil) t.veil = true;
  if (!t.saved.has(prop)) t.saved.set(prop, [el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)]);
  el.style.setProperty(prop, value, "important");
};

const releaseClosed = () => {
  touched.forEach((t, el) => {
    t.markers.forEach((m) => { if (!m.isConnected) t.markers.delete(m); });
    if (t.markers.size) return;
    t.saved.forEach(([v, prio], prop) => {
      if (v) el.style.setProperty(prop, v, prio); else el.style.removeProperty(prop);
    });
    touched.delete(el);
  });
};

const paintVeil = (el: HTMLElement | null | undefined, marker: HTMLElement) => {
  if (el) setOwned(el, marker, "background", `rgba(0, 0, 0, ${veilAlpha})`, true);
};

export const setVeilAlpha = (a: number) => {
  veilAlpha = Math.min(1, Math.max(0.6, a));
  releaseClosed();
  touched.forEach((t, el) => {
    if (t.veil) el.style.setProperty("background", `rgba(0, 0, 0, ${veilAlpha})`, "important");
  });
};

// ⚠️ Le calque qui assombrit VRAIMENT l'arrière-plan n'est pas dans notre chaîne
// d'ancêtres : c'est celui de Steam, `.ModalOverlayBackground`, FRÈRE de notre
// modale sous `FullModalOverlay`. Mesuré au CDP le 22/09 : on repeignait bien le
// premier ancêtre plein écran (son style en ligne était là, à noir opaque) — sauf
// que ce conteneur héberge AUSSI l'interface Steam, qui se dessine par-dessus son
// fond. Le réglage ne cachait donc rigoureusement rien, retour user à l'appui
// (« on voit encore tout derrière »). Les noms de classe de Steam sont minifiés,
// mais ces deux-là ne le sont pas.
const hasAnyClass = (el: Element, names: string[]) => names.some(name => el.classList.contains(name));
const backdropOf = (marker: HTMLElement): HTMLElement | null => {
  let p: HTMLElement | null = marker.parentElement;
  for (let i = 0; p && i < 14; i++, p = p.parentElement) {
    if (hasAnyClass(p, steamClassNames("ModalOverlayContent")) && p.classList.contains("active")) {
      const selector = steamClassNames("ModalOverlayBackground").map(name => "." + CSS.escape(name)).join(",");
      return p.parentElement?.querySelector<HTMLElement>(selector) || null;
    }
  }
  return null;
};

const hideDialogChromeFrom = (marker: HTMLElement) => {
  if (!marker.isConnected) return;
  // Le vrai fond d'abord : c'est lui qui décide de ce qu'on voit derrière.
  paintVeil(backdropOf(marker), marker);
  const win = marker.ownerDocument?.defaultView;
  if (!win) return;
  let p: HTMLElement | null = marker.parentElement;
  for (let i = 0; p && i < 12; i++, p = p.parentElement) {
    const cs = win.getComputedStyle(p);
    const painted = cs.backgroundColor !== "rgba(0, 0, 0, 0)" || cs.backgroundImage !== "none" || cs.boxShadow !== "none";
    if (!painted) continue;
    if (p.getBoundingClientRect().width >= win.innerWidth * 0.98) {
      // Premier ancêtre plein écran peint = le voile : fond sombre net, stop.
      // (0.94 par défaut : à 0.88 les visuels clairs du magasin BPM
      // transparaissaient encore — vu sur capture.)
      paintVeil(p, marker);
      break;
    }
    setOwned(p, marker, "background", "transparent");
    setOwned(p, marker, "box-shadow", "none");
    setOwned(p, marker, "border", "none");
  }
};

// Ref à poser sur un marqueur `<div ref={chromeHideMarkerRef} style={{display:
// "none"}} />` dans le contenu de la modale : plusieurs passes, l'animation
// d'ouverture bouge encore les mesures au montage (même motif que
// useFillHeight) ; les passes sur une modale déjà fermée se voient à
// isConnected et ne font rien. Au démontage (ref appelé avec null), le marqueur
// est encore dans le DOM et l'animation de fermeture peut le garder un instant →
// on rend les styles en plusieurs passes elles aussi.
export const chromeHideMarkerRef = (el: HTMLDivElement | null) => {
  if (!el) { [0, 400, 1200].forEach((ms) => setTimeout(releaseClosed, ms)); return; }
  [0, 300, 800].forEach((ms) => setTimeout(() => hideDialogChromeFrom(el), ms));
};

export const videoFullscreenMarkerRef = (el: HTMLDivElement | null) => {
  chromeHideMarkerRef(el);
  if (!el) return;
  [0, 300, 800].forEach(ms => setTimeout(() => {
    if (!el.isConnected) return;
    // Le cadre du dialog Steam ajoute marges et limite de hauteur. Les
    // styles empruntés sont rendus à la fermeture par releaseClosed().
    let p = el.parentElement?.parentElement;
    for (let i = 0; p && i < 12; i++, p = p.parentElement) {
      // A transformed dialog is a containing block even for position:fixed.
      // Remove those constraints up to Steam's modal boundary, restoring every
      // borrowed style on close. Do not reparent React/focus-navigation nodes.
      for (const [key, value] of [["max-width", "none"], ["max-height", "none"],
        ["padding", "0"], ["overflow", "visible"], ["transform", "none"],
        ["perspective", "none"], ["filter", "none"], ["contain", "none"]]) setOwned(p, el, key, value);
      if (p.classList.contains("ModalOverlayContent")) {
        setOwned(p, el, "z-index", "2147483647");
        const layer = p.parentElement;
        if (layer && layer !== el.ownerDocument.body && layer !== el.ownerDocument.documentElement)
          setOwned(layer, el, "z-index", "2147483647");
        break;
      }
    }
  }, ms));
};

// Cadre commun des fenêtres Steamcord ouvertes depuis les notifications.
// Le marqueur est un frère du panneau : l'effacement du chrome Steam ne
// traverse donc jamais notre propre fond sombre (même règle que la vue agrandie).
export function SteamcordModalFrame({ children, maxWidth = 720 }:
  { children: ReactNode; maxWidth?: number }) {
  return <>
    <div ref={chromeHideMarkerRef} style={{ display: "none" }} />
    <div style={{
      width: "100%", maxWidth, margin: "0 auto", boxSizing: "border-box",
      borderRadius: RADIUS_FLOAT, overflow: "hidden", color: "#D6DCE4",
      background: "#000000", border: "1px solid rgba(255,255,255,.10)",
      boxShadow: "0 22px 60px rgba(0,0,0,.55)",
    }}>
      <div style={{
        display: "flex", alignItems: "center", gap: 9, padding: "12px 16px",
        background: "#1A1D21", borderBottom: "2px solid #E0314A",
        fontSize: 16, fontWeight: 800,
      }}><FaDiscord size={27} /> Discord</div>
      {children}
    </div>
  </>;
}

// Hauteur d'une liste scrollable qui remplit le QAM JUSQU'EN BAS SANS déborder,
// quelle que soit la machine : mesurée depuis la position réelle du conteneur
// (getBoundingClientRect) — un maxHeight en dur (280px historique) laissait un
// grand vide sous les listes. ⚠️ PIÈGE MESURÉ AU CDP (19/07) : le code des
// plugins Decky tourne dans le SharedJSContext dont la fenêtre fait 1×1 px —
// le `window` global est INUTILISABLE pour mesurer le QAM. Le DOM du panneau,
// lui, vit dans la fenêtre QuickAccess (766 pt de haut sur cette machine,
// unités logiques dpr≈1.28 — indépendant de la résolution physique) → on
// mesure TOUT via la fenêtre du document de l'élément (ownerDocument.
// defaultView). `bottom` : la légende manette (A/B) est HORS de la fenêtre
// QuickAccess (vérifié : scrollHeight == innerHeight == 766) → une petite
// marge de respiration suffit.
export function useFillHeight(min = 180, bottom = 12) {
  const [height, setHeight] = useState<number>(min);
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const win = el.ownerDocument?.defaultView || window;
    let timer: any = null;
    const compute = () => {
      // Auto-nettoyage : les vues du QAM montent/démontent souvent, et un ref
      // callback ne repasse pas forcément par null — listener + interval se
      // retirent tout seuls dès que l'élément a quitté le DOM.
      if (!el.isConnected) {
        win.removeEventListener("resize", compute);
        if (timer) { clearInterval(timer); timer = null; }
        return;
      }
      const top = el.getBoundingClientRect().top;
      const avail = Math.floor(win.innerHeight - top - bottom);
      // Garde anti-débordement/anti-bogue : pendant une frame de layout ou
      // l'animation d'ouverture, top peut être 0/négatif (hauteur énorme) et
      // la fenêtre peut être minuscule (hauteur négative) → on n'écrit que des
      // mesures plausibles et on retentera au prochain tick.
      if (top <= 0 || avail <= 0) return;
      setHeight(avail > min ? avail : min);
    };
    // Au montage le QAM anime encore son ouverture → plusieurs passes, puis
    // re-mesure périodique : si le contenu AU-DESSUS de la liste change de
    // hauteur (bannière d'erreur, boutons contextuels), la liste se recale.
    setTimeout(compute, 0);
    setTimeout(compute, 300);
    timer = setInterval(compute, 1500);
    win.addEventListener("resize", compute);
  }, []);
  return { ref, height };
}

// Semantic colors reused across the panel (Core palette, see ../palette.ts).
export const ACCENT = CRIMSON;      // selected / focused / active
export const DANGER = CRIMSON;      // stop / disconnect / logout / errors
export const ONLINE = STATUS_OK;    // active / online / connected
export const WARN = STATUS_WARN;    // idle / pending / warnings
export const OFFLINE = STATUS_NEUTRAL;
export const SURFACE = GUNMETAL;
export const SURFACE_RAISED = GUNMETAL_RAISED;

// The Steam DialogButton's native focus paints a light background + dark text
// → our forced-white text becomes unreadable. Every control drives its own
// focus instead, in Core's one focus standard (../coreFocus.ts, a copy of
// Core's): `row` for list rows (the focus grey with the crimson bar inside the
// left edge), `under` for what cannot take a bar (tabs, buttons in a row, icon
// buttons, fields: the focus grey with a crimson line along the bottom), `tile`
// for art (the crimson ring following its corners). A control filled with a
// solid colour (`filled`: a live, muted or chosen state) keeps its fill and
// takes a white line. Nothing lifts, glows or brightens. `focusHalo` is the
// single source of truth for that look, spread into a control's style AFTER its
// own `background` (it replaces that one shorthand while focused).
export { focusBackground, focusHalo, shortHalo, shortBackground, selectedRowBackground, CONTROL_RADIUS, SHORT_CLASS, PRIMARY, PRIMARY_CLASS, PRIMARY_LINE_STYLE, primaryLook, type FocusKind } from "../focusStyle";

// 1.1.4: a primary button's white focus line (28 x 3 px, centred, 4 px up, inside the box), drawn only while focused.
export function PrimaryLine({ on }: { on: boolean }) {
  return on ? <span aria-hidden="true" data-assemble-primary-line="1" style={PRIMARY_LINE_STYLE} /> : null;
}

// Lists (the QAM's rows, the expanded view's tiles): Core's row form. The row does not move (the expanded view's
// lists scroll and clip whatever leaves them).
export function listHalo(focused: boolean) {
  return focusHalo(CRIMSON, focused, 1, false, "row");
}

// Clickable card: colored background when active, white halo + colored glow on
// gamepad focus. Mirrors SkullKey's CardBtn.
export function CardBtn({ active, focused, color, disabled, center, big, onClick, onFocus, onBlur, onGamepadFocus, onGamepadBlur, children }: any) {
  const { px } = useQamUi();
  const c = color || ACCENT;
  return (
    <Btn noFocusRing
      disabled={disabled}
      onClick={onClick}
      onFocus={onFocus}
      onBlur={onBlur}
      onGamepadFocus={onGamepadFocus}
      onGamepadBlur={onGamepadBlur}
      style={{
        display: "flex", alignItems: "center", justifyContent: center ? "center" : "flex-start",
        gap: px(8), width: "100%", minWidth: 0,
        padding: big ? `${px(12)}px ${px(14)}px` : `${px(8)}px ${px(10)}px`,
        margin: 0, minHeight: px(big ? 44 : 36), boxSizing: "border-box",
        overflow: "visible", lineHeight: 1.2,
        borderRadius: 0, color: active ? textOn(c) : "#fff", fontSize: px(big ? 14 : 13), fontWeight: active ? 700 : 400,
        background: active ? c : focused ? GUNMETAL_RAISED : GUNMETAL,
        border: active ? "1px solid " + c : "1px solid transparent",
        opacity: disabled ? 0.5 : 1,
        ...focusHalo(c, focused, 1, !!active),
      }}
    >
      {children}
    </Btn>
  );
}

// Self-focused CardBtn for isolated actions (owns its focus state).
export function ActionCard({ color, active, disabled, center, big, onClick, children }: any) {
  const [focused, setFocused] = useState(false);
  return (
    <CardBtn
      color={color}
      active={active}
      disabled={disabled}
      focused={focused}
      center={center !== false}
      big={big}
      onClick={onClick}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
    >
      {children}
    </CardBtn>
  );
}

// Square icon button (voice toolbar) with the same halo treatment. `active`
// paints the accent as a solid background (e.g. muted/live state).
export function toolbarBtnStyle(px: (n: number) => number) {
  return {
    height: px(48), width: px(52), minWidth: px(52), minHeight: px(48),
    padding: 0, marginRight: px(6), boxSizing: "border-box" as const,
    overflow: "visible" as const, lineHeight: 1, fontSize: px(20),
  };
}

export function IconBtn({ color, active, disabled, title, onClick, children }: any) {
  const [focused, setFocused] = useState(false);
  const { px } = useQamUi();
  const c = color || ACCENT;
  return (
    <Btn noFocusRing
      disabled={disabled}
      onClick={onClick}
      title={title}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        ...toolbarBtnStyle(px),
        marginRight: 0,
        display: "flex", alignItems: "center", justifyContent: "center",
        borderRadius: 0, color: active ? textOn(c) : "#fff",
        background: active ? c : focused ? GUNMETAL_RAISED : GUNMETAL,
        opacity: disabled ? 0.5 : 1,
        ...focusHalo(c, focused, 1.06, !!active),
      }}
    >
      {children}
    </Btn>
  );
}

// ── Vocabulaire commun des listes et des blocs ──────────────────────────────
// #45 (Havok027) : « applique l'interface vocale comme l'interface textuelle,
// à TOUS les menus ». La 1.31 avait redessiné la liste des serveurs du vocal
// (cartes arrondies + halo partagé + pastilles + rail d'accent) mais ce
// traitement vivait dans ChannelBrowser, en un seul exemplaire, et le reste du
// plugin (MP, liste de serveurs du textuel, participants, sélecteurs, modales)
// gardait le focus natif de Steam et des tailles en dur. On énonce donc le
// langage ICI, une fois, et chaque écran s'y branche — sinon la prochaine vue
// dépareillera exactement de la même façon.

// Pastille teintée : un compte, un état (« LIVE », « en appel », 3 actifs).
// Fond = la couleur à 16 %, texte = la couleur pleine. Se lit d'un coup d'œil
// sans entrer en concurrence avec le libellé voisin, qui est en blanc.
export function Pill({ color, children, title }: any) {
  const { px } = useQamUi();
  const c = color || ONLINE;
  return (
    <span
      title={title}
      style={{
        display: "inline-flex", alignItems: "center", gap: px(3), flexShrink: 0,
        fontSize: px(12), fontWeight: 700, lineHeight: 1.4, color: c === CRIMSON ? CRIMSON_TEXT : c,
        background: hexA(c, 0.16), borderRadius: px(8),
        padding: `${px(1)}px ${px(6)}px`,
      }}
    >
      {children}
    </span>
  );
}

// `#rrggbb` + alpha → `rgba(...)`. Les couleurs sémantiques sont des hex
// (ACCENT/DANGER/ONLINE) et les fonds teintés en ont besoin en rgba.
export function hexA(hex: string, a: number): string {
  const h = (hex || "").replace("#", "");
  if (h.length !== 6) return hex;
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

// Surface d'un bloc (une personne dans le vocal, une conversation, un
// événement). Même arrondi et même fond que les rangées de serveur, plus un
// liseré : sans lui, deux blocs collés se lisent comme un seul pavé gris.
// Curseurs : deux mesures, prises au CDP le 13/09 dans le document du QAM.
//
//   .steamcord-slider          258 px → 234 px utiles
//     div anonyme              234 px  ✓
//       div anonyme            234 px  ✓
//         div anonyme, flex    270 px   min-width: 270px   ← LE coupable
//           …SliderControl…    270 px
//             .SliderTrack     270 px, overflow: hidden, pastille en pseudo-élément
//
// Ce n'est ni une largeur du contrôle ni une marge : un div ANONYME du composant
// Steam impose un plancher de 270 px à tout le sous-arbre. Il déborde donc de
// 36 px de la place qu'on lui donne, et son propre `overflow: hidden` coupe la
// pastille arrivée au bout. Trois tentatives ont échoué avant d'aller mesurer :
// marge 12 px, marge 20 px, `overflow: visible` sur la liste — toutes AU-DESSUS
// du problème, qui est entièrement sous notre conteneur.
//
// On relâche donc le plancher (`min-width: 0` suffit : les parents sont déjà en
// `flex: 1 1 auto`, ils se remettent à la bonne taille tout seuls) et on laisse
// la pastille dépasser son rail. Scopé à une classe à nous : les curseurs natifs
// de Steam partagent ce composant, on n'y touche pas.
//
// ⚠️ Le style va dans le document de l'ÉLÉMENT, pas dans `document`. Le plugin
// s'exécute dans SharedJSContext mais s'affiche dans la fenêtre du QAM : une
// première version injectait dans le mauvais document — la classe était bien
// posée, la règle n'existait nulle part, et rien ne changeait.
const SLIDER_FIX_CSS =
  ".steamcord-slider *{min-width:0!important}" +
  ".steamcord-slider .SliderTrack{overflow:visible!important}" +
  // Game / Discord sound slider: the left (filled, drawn by ::before with
  // --left-track-color) is the game in crimson; the rest of the track is
  // Discord in steel. Brand colours stay on the two logos only.
  ".steamcord-mix .SliderTrack{background:#D6DCE4!important;--left-track-color:#E0314A!important}" +
  // Graduations : la piste est rentrée de 10 px dans le champ, pas leur rangée
  // (mesuré au CDP le 30/09 : crans à x=80/312 pour un champ 82→314) → elles
  // débordaient du halo et ne tombaient plus aux bouts de la piste.
  ".steamcord-mix .SliderControl+div{padding:0 10px!important;box-sizing:border-box!important}";

export function useSliderClipFix() {
  return useCallback((el: HTMLElement | null) => {
    const doc = el && el.ownerDocument;
    if (!doc || doc.getElementById("steamcord-slider-fix")) return;
    try {
      const style = doc.createElement("style");
      style.id = "steamcord-slider-fix";
      style.textContent = SLIDER_FIX_CSS;
      doc.head.appendChild(style);
    } catch (_) { /* purement cosmétique : on laisse Steam rogner */ }
  }, []);
}

// Native Decky fields inside Assemble's QAM (the Browse dropdown, the forum
// search) drawn in Core's look: gunmetal with the 9 px control corners, platinum
// text, and Core's line form when focused (the focus grey, the crimson line
// underneath), never Steam's grey box or ring. Scoped to our own
// classes so Steam's and other plugins' fields are untouched; injected into the
// element's own document, like the slider fix above. Core may repaint native
// Decky controls itself; these rules use the same colours.
const SHORT_SELECTOR = ("." + SHORT_CLASS).repeat(5);
const PRIMARY_SELECTOR = ("." + PRIMARY_CLASS).repeat(5);
const coreFieldCss = () => {
  const cls = (name: string) => ":is(" + steamClassNames(name).map((n) => "." + CSS.escape(n)).join(",") + ")";
  const focus = ":is(.gpfocus,.gpfocuswithin,:focus,:focus-visible,:focus-within)";
  return [
    `.assemble-dropdown :is(button,.DialogButton,${cls("DropDownControlButton")}){background:${GUNMETAL}!important;color:${STEEL}!important;border:none!important;border-radius:9px!important;box-shadow:none!important;outline:none!important}`,
    `.assemble-dropdown :is(button,.DialogButton,${cls("DropDownControlButton")})${focus}{${focusCssText("under", { important: true })}}`,
    `.assemble-search,.assemble-search *{min-width:0!important}`,
    `.assemble-search ${cls("Field")}{padding:0!important;margin:0!important;background:transparent!important;border:none!important}`,
    `.assemble-search ${cls("Field")}::before,.assemble-search ${cls("Field")}::after{display:none!important}`,
    `.assemble-search ${cls("FieldLabelRow")}{display:block!important;padding:0!important}`,
    `.assemble-search ${cls("FieldChildren")}{display:block!important;width:100%!important;max-width:100%!important;margin:0!important}`,
    `.assemble-search input{display:block!important;width:100%!important;box-sizing:border-box!important;background:${GUNMETAL}!important;color:${STEEL}!important;border:none!important;border-radius:0!important;outline:none!important;box-shadow:none!important;padding:8px 10px!important}`,
    `.assemble-search input::placeholder{color:${HINT}!important;opacity:1!important}`,
    `.assemble-search ${focus} input,.assemble-search input${focus}{${focusCssText("under", { important: true })}}`,
    // 1.1.3 (Core 3.4.15 queue, item 23: the expanded-view button showed a left bar on the TV): compact controls carry
    // SHORT_CLASS, and their focus is the short line underneath whatever another stylesheet (Core's Quick Access rows
    // paint a focused DialogButton as a row) says. The class is repeated to outrank those selectors.
    `html ${SHORT_SELECTOR}:is(.gpfocus,:focus-visible){background:${shortBackground()}!important;color:#FFFFFF!important;box-shadow:none!important;outline:none!important;filter:none!important;transform:none!important;border-radius:${CONTROL_RADIUS}px!important}`,
    // 1.1.4: a focused primary button is flat crimson whatever another stylesheet paints on a focused DialogButton (no
    // gradient, no ring); its white line is the PrimaryLine element inside it.
    `html ${PRIMARY_SELECTOR}:is(.gpfocus,:focus-visible){background:${PRIMARY.fill}!important;color:${PRIMARY.text}!important;box-shadow:none!important;outline:none!important;filter:none!important;transform:none!important}`,
  ].join("");
};

export function useCoreFieldLook() {
  return useCallback((el: HTMLElement | null) => {
    const doc = el && el.ownerDocument;
    if (!doc || doc.getElementById("assemble-core-fields")) return;
    try {
      const style = doc.createElement("style");
      style.id = "assemble-core-fields";
      style.textContent = coreFieldCss();
      doc.head.appendChild(style);
    } catch (_) { /* cosmetic only: Steam's own field look stays */ }
  }, []);
}

export function Card({ tint, active, children, style }: any) {
  const { px } = useQamUi();
  const starfield = useContext(OnStarfield);
  const c = tint || ACCENT;
  return (
    <div
      style={{
        // A card floats over the page: Core's one radius for floating things.
        borderRadius: px(RADIUS_FLOAT), boxSizing: "border-box", width: "100%", maxWidth: "100%",
        overflow: "visible",
        // On the starfield (expanded view) a card is no box: its content sits on the stars.
        background: active ? hexA(c, 0.14) : starfield ? "transparent" : GUNMETAL,
        border: `1px solid ${active ? hexA(c, 0.4) : starfield ? "transparent" : GUNMETAL_RAISED}`,
        transition: "background .12s ease, border-color .12s ease",
        ...(style || {}),
      }}
    >
      {children}
    </div>
  );
}

// Retrait d'une liste imbriquée (salons d'un serveur déplié, aperçu sous un
// pseudo). Core: crimson marks selection and focus only, so the nesting is an
// indent with no line of its own (a crimson rule here read as a stray bar
// once the parent row had scrolled away). `color` is accepted and unused.
export function Rail({ children }: any) {
  const { px } = useQamUi();
  return (
    <div style={{
      marginLeft: px(12), marginTop: px(3),
    }}>
      {children}
    </div>
  );
}

// Rangée cliquable pleine largeur : LE motif de toutes les listes du plugin
// (serveur, salon, conversation, événement, capture, clip). `active` peint
// l'accent en fond, le focus manette reprend le halo commun. C'est la
// généralisation de GuildRowBtn, qui était le seul à l'avoir.
export function RowBtn({
  active, color, disabled, sub, flex, gap, minHeight, radius, embedded, onClick, title, children,
}: any) {
  const [focused, setFocused] = useState(false);
  const { px } = useQamUi();
  const starfield = useContext(OnStarfield);
  const c = color || ACCENT;
  const rest = starfield || embedded ? "transparent" : GUNMETAL;
  const picked = starfield ? "transparent" : GUNMETAL_RAISED;
  return (
    <Btn noFocusRing
      disabled={disabled}
      onClick={onClick}
      title={title}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        display: "flex", alignItems: "center", gap: px(gap ?? (sub ? 7 : 9)),
        // `flex` : la rangée partage sa ligne avec des puces (mode réorganisation).
        width: flex ? 0 : "100%", flex: flex ? "1 1 0%" : undefined,
        minWidth: 0, margin: 0, boxSizing: "border-box",
        // The left side leaves room for Core's focus bar (6 px in, 3 px wide).
        padding: sub ? `${px(5)}px ${px(9)}px ${px(5)}px ${px(15)}px` : `${px(6)}px ${px(9)}px ${px(6)}px ${px(16)}px`,
        minHeight: px(minHeight ?? (sub ? 32 : 42)),
        // 1.1.3 (Core 3.4.15 queue, item 13): rows take the control corners, like the user row since 1.1.2.
        borderRadius: px(radius ?? CONTROL_RADIUS),
        overflow: "visible", lineHeight: 1.2, color: "#fff",
        fontSize: px(sub ? 12 : 13),
        opacity: disabled ? 0.5 : 1,
        // Core selection: raised gunmetal plus the square bar in the row's colour.
        background: active || focused ? picked : rest,
        // Core focus for rows: the focus grey, the crimson bar on the left, no movement —
        // ces rangées vivent dans des listes qui défilent, où tout ce qui dépasse
        // est coupé net (#43, moi952).
        ...listHalo(focused),
        // Selected: the bar in the row's left gutter, drawn like the focus bar (follows the corner).
        ...(active && !focused ? { background: selectedRowBackground(picked, c) } : {}),
      }}
    >
      {children}
    </Btn>
  );
}

// The look of a selectable row or tab outside RowBtn (expanded view, server
// hub): gunmetal at rest, raised gunmetal with Core's square crimson bar when
// selected, and the list lift when focused. No tinted fills, no rings.
// 1.1.3 (Core 3.4.15 queue, item 13): the expanded view's rows and side panel entries take the control corners
// (9 px) the Quick Access rows got in 1.1.2; a selected entry shows Core's bar in the row's left gutter (the same
// bar as focus, drawn as background layers so it follows the corner), never a square inset stripe.
// Core 3.4.15 (owner decision): no large gunmetal boxes. In the expanded view items sit straight on the starfield;
// only the focused item takes the grey plate (with its bar). A selected entry is its bar alone, in the gutter.
export function rowLook(active: boolean, focused: boolean, rest: string = "transparent") {
  return {
    borderRadius: CONTROL_RADIUS,
    background: rest,
    ...listHalo(focused),
    ...(active && !focused ? { background: selectedRowBackground(rest) } : {}),
  };
}

// A compact control in the expanded view (filters, tool buttons): on the starfield at rest, the short crimson line
// underneath when chosen, the grey plate with that same line when focused.
export function compactLook(on: boolean, focused: boolean) {
  return { borderRadius: CONTROL_RADIUS, ...shortHalo(focused, { marked: on, rest: "transparent", widthPx: 20 }) };
}

export { OnStarfield };

// Bouton d'action compact DANS un bloc (couper le son de quelqu'un, regarder
// son partage, plein écran d'une tuile). Plus discret qu'une ActionCard, même
// halo. `on` = état enclenché, peint en couleur pleine.
export function InlineBtn({ on, color, tone, big, disabled, onClick, title, children }: any) {
  const [focused, setFocused] = useState(false);
  const { px } = useQamUi();
  const c = color || ACCENT;
  // 1.1.4 (owner rule): tone "accent" is a primary button (Watch, share): it rests like the others (it no longer
  // sits in crimson at 45 %) and turns crimson with the white line only when focused. Switched on, it is a state,
  // shown in its colour as before.
  const primary = tone === "accent" && !on;
  const rest = GUNMETAL;
  return (
    <Btn noFocusRing
      className={primary ? PRIMARY_CLASS : undefined}
      disabled={disabled}
      onClick={onClick}
      title={title}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        width: "100%", margin: 0, padding: `${px(big ? 7 : 5)}px 0`, minHeight: px(big ? 34 : 28),
        boxSizing: "border-box", borderRadius: px(CONTROL_RADIUS),
        display: "flex", alignItems: "center", justifyContent: "center", gap: px(big ? 8 : 6),
        fontSize: px(big ? 12 : 11), fontWeight: 600, lineHeight: 1.2, color: on ? textOn(c) : "#fff",
        overflow: "visible", opacity: disabled ? 0.5 : 1,
        // 1.1.3 (Core 3.4.15 queue, item 23): a small button: the short line underneath, inside the box.
        ...(primary ? primaryLook(focused, rest) : shortHalo(focused, { filled: on ? c : undefined, rest: on ? c : rest })),
      }}
    >
      {children}
      {primary && <PrimaryLine on={focused} />}
    </Btn>
  );
}

// Puce d'action minuscule alignée à droite d'un titre (rafraîchir, replier).
// Reprend le halo au lieu du focus natif, qui posait un fond clair et du texte
// sombre sur ces boutons-là aussi.
export function MiniBtn({ onClick, disabled, title, compact, dmAction, onGamepadDirection, children }: any) {
  const [focused, setFocused] = useState(false);
  const { px } = useQamUi();
  return (
    <Btn noFocusRing
      disabled={disabled}
      onClick={onClick}
      title={title}
        aria-label={title}
      data-sc-dm-action={dmAction}
      onGamepadDirection={onGamepadDirection}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
          margin: 0, padding: compact ? px(4) : `${px(3)}px ${px(9)}px`, minHeight: px(compact ? 28 : 26), minWidth: compact ? px(28) : 0,
          width: compact ? px(28) : undefined, flex: compact ? `0 0 ${px(28)}px` : undefined,
        boxSizing: "border-box", borderRadius: px(compact ? 6 : CONTROL_RADIUS), fontSize: px(12), lineHeight: 1.2,
        color: "#fff", overflow: "visible", opacity: disabled ? 0.5 : 1,
          display: "flex", alignItems: "center", justifyContent: compact ? "center" : undefined, flexShrink: compact ? 0 : undefined, gap: px(5),
        // 1.1.3: tiny buttons take a short line too (14 px on a 28 px square, so it never runs edge to edge).
        ...shortHalo(focused, { rest: compact ? "transparent" : GUNMETAL, widthPx: compact ? 14 : undefined }),
      }}
    >
      {children}
    </Btn>
  );
}

// Titre de section : même graisse et même discrétion partout (aperçu local,
// « salons », « à venir »). Sans ça chaque écran inventait sa propre étiquette.
export function SectionLabel({ children, style }: any) {
  const { px } = useQamUi();
  return (
    <div style={{
      fontSize: px(12), fontWeight: 600, letterSpacing: "0.14em", textTransform: "uppercase",
      color: HINT, marginBottom: px(3), display: "flex", alignItems: "center", gap: px(5),
      ...(style || {}),
    }}>
      {children}
    </div>
  );
}

// Message d'état d'une liste (chargement, vide, erreur) — trois écrans les
// écrivaient avec trois tailles et trois opacités différentes.
export function Notice({ tone, children }: any) {
  const { px } = useQamUi();
  // Status colours as a bar beside readable text (crimson text alone is under 4.5:1).
  const bar = tone === "error" ? CRIMSON : tone === "warn" ? STATUS_WARN : null;
  return (
    <div style={{
      padding: `${px(8)}px ${px(6)}px`, fontSize: px(12), lineHeight: 1.35,
      color: "#fff", opacity: tone ? 0.95 : 0.6,
      ...(bar ? { borderLeft: `${px(3)}px solid ${bar}`, paddingLeft: px(8) } : {}),
    }}>
      {children}
    </div>
  );
}

// En-tête de section repliable (soundboard, overlays, événements). Trois
// écrans dessinaient le leur, avec trois tailles et trois chevrons différents
// (dont deux caractères « ▴/▾ ») — c'est exactement ce que #45 reproche.
export function CollapseHeader({ open, icon, right, onClick, children }: any) {
  const [focused, setFocused] = useState(false);
  const starfield = useContext(OnStarfield);
  const { px } = useQamUi();
  // Vue agrandie (ligne de ~1100 px) : le grossissement de 2 % y fait 11 px de
  // chaque côté et la lueur sort de la colonne, qui les rogne (30/09 : Soundboard,
  // Sons Jeu / Discord, Overlays en jeu). Au-delà de 600 px → anneau seul, comme
  // les listes de cette vue (listHalo). Le QAM (~270 px) garde le halo complet.
  const [wide, setWide] = useState(false);
  const measure = useCallback((el: HTMLElement | null) => {
    if (el) setWide(el.getBoundingClientRect().width > 600);
  }, []);
  return (
    <div ref={measure} style={{ width: "100%" }}>
    <Btn noFocusRing
      onClick={onClick}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        width: "100%", padding: `${px(6)}px ${px(9)}px`, fontSize: px(12),
        minHeight: px(34), margin: 0, boxSizing: "border-box", borderRadius: 0,
        display: "flex", gap: px(7), alignItems: "center", overflow: "visible",
        color: "#fff", fontWeight: open ? 700 : 500, lineHeight: 1.2,
        background: starfield ? "transparent" : open ? GUNMETAL_RAISED : GUNMETAL,
        border: "none", borderLeft: starfield ? "none" : `${px(3)}px solid ${open ? ACCENT : "transparent"}`,
        ...(wide ? listHalo(focused) : focusHalo(ACCENT, focused)),
      }}
    >
      {icon}
      <span style={{ flex: 1, textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {children}
      </span>
      {right}
      <span style={{
        display: "flex", flexShrink: 0, opacity: 0.6,
        transform: open ? "rotate(180deg)" : "none", transition: "transform .12s ease",
      }}>
        <IcChevronDown size={px(12)} />
      </span>
    </Btn>
    </div>
  );
}

// Corps d'une section dépliée : légèrement en retrait du fond, arrondi comme
// son en-tête, pour qu'on voie où la section commence et où elle finit.
export function CollapseBody({ children }: any) {
  const { px } = useQamUi();
  return (
    <div style={{
      marginTop: px(4), padding: `${px(6)}px ${px(6)}px ${px(2)}px`,
      borderRadius: 0, background: "#000000",
      display: "flex", flexDirection: "column", gap: px(6),
    }}>
      {children}
    </div>
  );
}
