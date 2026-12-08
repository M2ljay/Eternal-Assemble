// Go Live helpers shared by the call view's Go Live button and the Quick Access voice strip's Live button.
import { ConfirmModal, showModal } from "@decky/ui";
import { call } from "@decky/api";
import { t } from "./i18n";

// Anti double-toggle cooldowns (issue #12), asymmetric: see GoLiveButton.tsx.
export const GO_LIVE_COOLDOWN_MS = { start: 2500, stop: 6000 } as const;

// Le partage du son du jeu est un bouton À PART (il sert aussi sans Go Live) :
// l'arrêt du stream ne le coupe pas d'office, il DEMANDE. B / Annuler = garder,
// le choix qui ne change rien ; OK = arrêter le partage du son.
export async function askKeepGameAudio() {
  try {
    const r = await call<[], { active: boolean }>("get_game_audio");
    if (!r?.active) return;
  } catch { return; }
  showModal(<ConfirmModal
    strTitle={t("golive_ga_title")}
    strDescription={t("golive_ga_text")}
    strOKButtonText={t("game_audio_stop")}
    strCancelButtonText={t("golive_ga_keep")}
    onOK={() => {
      call("stop_game_audio")
        .then(() => window.dispatchEvent(new Event("steamcord-game-audio-changed")))
        .catch(() => {});
    }}
  />);
}

