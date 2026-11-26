"""Game <-> Chat balance on Windows: the decisions, without Windows.

The Quick Access voice panel has one slider, "Game <-> Chat", like the party
chat mix on a PlayStation. 50 (the centre) leaves both at 100 %. Towards Chat
(above 50) the game's audio sessions go down; towards Game (below 50) the
sessions of Assemble's private Discord client go down. Only Windows audio
*sessions* are changed (the per-application sliders of the Volume Mixer). The
system master volume and every other application are never touched.

Everything here is pure: the Core Audio calls live in win_audio.py, and the
Controller gets them as an injected `audio` object, so the tests run with a
fake on any host.

Which sessions are "the game" (see game_pids):

1. Only while Steam reports a running application (Router.MainRunningApp,
   which the frontend already sends for Rich Presence). No running app, no
   game, whatever is in the foreground.
2. The processes Steam started: every descendant of steam.exe, minus Steam's
   own helpers and their children (steamwebhelper, the overlay, Remote Play's
   streaming client...). Non-Steam shortcuts are started by Steam too, so
   emulators and launchers count.
3. If none of those plays audio (a launcher that hands the game to a detached
   process), the foreground window's process and its children, provided it is
   not Steam, Windows' shell or a Discord client. That choice is kept while the
   process lives, so opening the Quick Access Menu (which brings Steam to the
   front) does not lose the game.
4. Never: the system sounds session, Assemble's Discord client, any other
   Discord/Vesktop, and the Decky loader's process tree (Decky plugins and the
   helpers they start, such as a music plugin's player).

Restoring. Windows remembers an application's session volume across restarts,
so a lowered game would start lowered next time. Each change is written to a
state file *before* it is applied, keyed by the session identifier (stable per
application and output device). When the balance stops applying (call ended,
game gone, slider centred, plugin unloaded) every present session is put back
to its original volume. A session that is gone keeps its record and is put back
the next time it appears, including after Decky killed the backend without
running _unload (TerminateProcess on Windows). A session whose volume someone
else changed in the meantime keeps that new volume: it becomes the new original.
"""

import json
import os
import time

CENTRE = 50
# Volume levels are floats 0..1. Windows hands back what it was given, give or
# take float rounding; anything closer than this is "the volume we set".
TOLERANCE = 0.006
MAX_RECORDS = 64

STEAM_ROOTS = {"steam.exe"}
# Steam's own programs. Their children (CEF renderers, crash handlers) are
# Steam too, so these prune the subtree, not just the process.
STEAM_HELPERS = {
    "steam.exe", "steamwebhelper.exe", "steamservice.exe", "gameoverlayui.exe", "gameoverlayui64.exe",
    "steamerrorreporter.exe", "steamerrorreporter64.exe", "streaming_client.exe", "steamsysinfo.exe",
    "steamxboxutil.exe", "steamxboxutil64.exe", "gldriverquery.exe", "gldriverquery64.exe",
    "vulkandriverquery.exe", "vulkandriverquery64.exe", "x86launcher.exe", "x64launcher.exe",
}
# Never "the game", wherever they sit in the tree.
NEVER_GAME = STEAM_HELPERS | {
    "explorer.exe", "dwm.exe", "audiodg.exe", "svchost.exe", "applicationframehost.exe",
    "shellexperiencehost.exe", "startmenuexperiencehost.exe", "searchhost.exe", "textinputhost.exe",
    "discord.exe", "discordptb.exe", "discordcanary.exe", "vesktop.exe", "update.exe",
}


def clamp_mix(mix):
    try:
        value = int(round(float(mix)))
    except (TypeError, ValueError):
        return CENTRE
    return max(0, min(100, value))


def levels(mix):
    """Slider position -> (game %, chat %). 50 = both 100 %, 0 = chat silent,
    100 = game silent. The same curve as Steamcord's Linux Chat Mix."""
    m = clamp_mix(mix)
    return min(100, (100 - m) * 2), min(100, m * 2)


def factors(mix):
    game, chat = levels(mix)
    return game / 100.0, chat / 100.0


# ── processes ───────────────────────────────────────────────────────────────
# A process tree is {pid: (parent pid, executable name in lower case)}.

def children_map(tree):
    out = {}
    for pid, (parent, _exe) in tree.items():
        if parent != pid:
            out.setdefault(parent, []).append(pid)
    return out


def descendants(tree, roots, prune=None, kids=None):
    """`roots` and everything under them. A process whose executable is in
    `prune` is skipped together with its subtree (roots excepted)."""
    kids = children_map(tree) if kids is None else kids
    seen, stack = set(), [pid for pid in roots if pid in tree]
    while stack:
        pid = stack.pop()
        if pid in seen:
            continue
        seen.add(pid)
        for child in kids.get(pid, ()):
            if prune and tree.get(child, (0, ""))[1] in prune:
                continue
            stack.append(child)
    return seen


def decky_tree(tree, own_pid):
    """The Decky loader's processes: every plugin backend and what it started.

    Decky runs each plugin backend as a child process of the same frozen
    executable, so the loader is the highest ancestor of this process that runs
    the same executable."""
    if own_pid not in tree:
        return {own_pid}
    exe = tree[own_pid][1]
    root, guard = own_pid, 0
    while guard < 64:
        parent = tree[root][0]
        if parent == root or parent not in tree or tree[parent][1] != exe:
            break
        root, guard = parent, guard + 1
    return descendants(tree, [root])


def game_pids(tree, steam_app_running, foreground_pid, excluded, audio_pids, sticky=None):
    """(pids of the game, rule used, sticky choice to keep).

    `excluded`: pids that are never the game (our Discord client, the Decky
    tree). `audio_pids`: pids that own an audio session now. `sticky`: the
    (pid, exe) chosen from the foreground last time, kept while it lives."""
    if not steam_app_running:
        return set(), "no-steam-app", None
    kids = children_map(tree)

    def allowed(pid):
        return pid in tree and pid not in excluded and tree[pid][1] not in NEVER_GAME

    roots = [pid for pid, (_parent, exe) in tree.items() if exe in STEAM_ROOTS]
    started = {pid for pid in descendants(tree, roots, prune=STEAM_HELPERS, kids=kids) if allowed(pid)}
    if started & audio_pids:
        return started, "steam-tree", None

    def from_root(pid):
        return {p for p in descendants(tree, [pid], kids=kids) if allowed(p)}

    if sticky and sticky[0] in tree and tree[sticky[0]][1] == sticky[1] and allowed(sticky[0]):
        pids = from_root(sticky[0])
        if pids & audio_pids:
            return pids, "foreground", sticky
    if foreground_pid and allowed(foreground_pid):
        pids = from_root(foreground_pid)
        if pids & audio_pids:
            return pids, "foreground", (foreground_pid, tree[foreground_pid][1])
    return set(), "no-game-audio", sticky if sticky and sticky[0] in tree else None


def session_roles(sessions, game, chat):
    """{session instance: "game" | "chat"} for the sessions the balance owns."""
    roles = {}
    for s in sessions:
        if s.get("system") or not s.get("pid"):
            continue
        if s["pid"] in chat:
            roles[s["instance"]] = "chat"
        elif s["pid"] in game:
            roles[s["instance"]] = "game"
    return roles


# ── restore state ───────────────────────────────────────────────────────────
def _close(a, b):
    return abs(float(a) - float(b)) < TOLERANCE


def _level(value):
    return max(0.0, min(1.0, float(value)))


class BalanceState:
    """What the balance changed, so that it can be put back.

    records: {session identifier: {"original", "applied", "role", "seen"}}."""

    def __init__(self, records=None):
        self.records = {}
        for key, rec in (records or {}).items():
            try:
                if isinstance(key, str) and key and isinstance(rec, dict):
                    self.records[key] = {"original": _level(rec["original"]), "applied": _level(rec["applied"]),
                                         "role": str(rec.get("role") or ""), "seen": int(rec.get("seen") or 0)}
            except (KeyError, TypeError, ValueError):
                continue

    def plan(self, sessions, roles, gains, now=0):
        """Volume writes [(instance, level)] and whether the records changed.

        `gains`: {"game": factor, "chat": factor} while the balance applies, or
        None to put everything back."""
        writes, changed = [], False
        # Several sessions can share one identifier (one application opening
        # its output twice). The level applied before this pass still counts
        # as ours for the ones after the first.
        before = {key: rec["applied"] for key, rec in self.records.items()}
        drop, keep = set(), set()
        for s in sessions:
            key, instance = s.get("key"), s.get("instance")
            if not key or not instance or s.get("system"):
                continue
            volume = _level(s["volume"])
            role = roles.get(instance)
            gain = gains.get(role) if gains and role else None
            rec = self.records.get(key)
            ours = rec is not None and (_close(volume, rec["applied"]) or _close(volume, before.get(key, -1)))
            if gain is None:
                # Put back, unless someone else moved it since (the Volume
                # Mixer, the game's own option): that is the user's volume now.
                if rec:
                    if ours and not _close(volume, rec["original"]):
                        writes.append((instance, rec["original"]))
                    drop.add(key)
                continue
            keep.add(key)
            if rec is None:
                rec = self.records[key] = {"original": volume, "applied": volume, "role": role, "seen": now}
                changed = True
            elif not ours:
                rec["original"] = volume
                changed = True
            target = _level(rec["original"] * gain)
            if not _close(volume, target):
                writes.append((instance, target))
            if not _close(rec["applied"], target) or rec["role"] != role:
                rec["applied"], rec["role"] = target, role
                changed = True
            if now - rec["seen"] > 3600:
                rec["seen"] = now
                changed = True
        for key in drop - keep:
            self.records.pop(key, None)
            changed = True
        if len(self.records) > MAX_RECORDS:
            for key in sorted(self.records, key=lambda k: self.records[k]["seen"])[:len(self.records) - MAX_RECORDS]:
                del self.records[key]
            changed = True
        return writes, changed

    def to_json(self):
        return {"version": 1, "records": self.records}


def load_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def save_json(path, data):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f)
    os.replace(tmp, path)


# ── controller ──────────────────────────────────────────────────────────────
class Controller:
    """Runs the balance against an `audio` backend (win_audio, or a fake).

    Every method that touches `audio` must run on the audio backend's own
    thread (win_audio.executor()): COM objects belong to the thread that made
    them. The backend needs: probe() -> (ok, reason), sessions() -> [session
    dicts: key, instance, pid, volume, system], set_levels([(instance, level)])
    -> number written, processes() -> process tree, foreground_pid()."""

    ACTIVE_INTERVAL = 1.0     # a new game stream plays at full volume until the next pass
    SEARCH_INTERVAL = 2.0     # in a call with the slider moved, waiting for a game to play audio
    PENDING_INTERVAL = 10.0   # records of closed applications wait for them to come back
    IDLE_INTERVAL = 3.0       # no audio calls at all

    def __init__(self, audio, settings_path, state_path, chat_pids=lambda: (), own_pid=None, clock=time.time,
                 logger=None):
        self.audio = audio
        self.settings_path = settings_path
        self.state_path = state_path
        self.chat_pids = chat_pids
        self.own_pid = os.getpid() if own_pid is None else own_pid
        self.clock = clock
        self.logger = logger
        self.mix = clamp_mix(load_json(settings_path).get("mix", CENTRE))
        self.state = BalanceState(load_json(state_path).get("records"))
        self.sticky = None
        self.available, self.reason = None, ""
        self.last = {"active": False, "game_found": False, "rule": "", "game_sessions": 0, "chat_sessions": 0}

    def _log(self, message):
        if self.logger:
            self.logger.warning(f"[balance] {message}")

    def probe(self):
        if not self.available:
            try:
                self.available, self.reason = self.audio.probe()
            except Exception as e:  # a broken COM layer must not break the panel
                self.available, self.reason = False, "com-unavailable"
                self._log(f"probe: {e!r}")
        return self.available

    def status(self):
        self.probe()
        game, chat = levels(self.mix)
        return {"available": bool(self.available), "reason": "" if self.available else self.reason,
                "mix": self.mix, "game": game, "chat": chat, **self.last}

    def set_mix(self, mix):
        self.mix = clamp_mix(mix)
        try:
            save_json(self.settings_path, {"mix": self.mix})
        except OSError as e:
            self._log(f"save balance: {e!r}")
        return self.mix

    def _persist(self):
        try:
            save_json(self.state_path, self.state.to_json())
            return True
        except OSError as e:
            self._log(f"save state: {e!r}")
            return False

    def _apply(self, sessions, roles, gains):
        writes, changed = self.state.plan(sessions, roles, gains, int(self.clock()))
        # The record goes to disk before the volume changes: a backend killed
        # between the two still knows the original.
        if changed and not self._persist() and gains is not None:
            return 0
        return self.audio.set_levels(writes) if writes else 0

    def tick(self, in_call, steam_app_running):
        """One pass. Returns the seconds to wait before the next one."""
        wants = in_call and self.mix != CENTRE
        if not wants and not self.state.records:
            self.last = {"active": False, "game_found": False, "rule": "", "game_sessions": 0, "chat_sessions": 0}
            self.sticky = None if not steam_app_running else self.sticky
            return self.IDLE_INTERVAL
        if not self.probe():
            return self.PENDING_INTERVAL
        sessions = self.audio.sessions()
        if not wants:
            self._apply(sessions, {}, None)
            self.last = {"active": False, "game_found": False, "rule": "", "game_sessions": 0, "chat_sessions": 0}
            return self.PENDING_INTERVAL if self.state.records else self.IDLE_INTERVAL
        tree = self.audio.processes()
        ours = set(self.chat_pids() or ())
        chat = descendants(tree, ours) | ours
        excluded = chat | decky_tree(tree, self.own_pid)
        audio_pids = {s["pid"] for s in sessions if s.get("pid") and not s.get("system")}
        game, rule, self.sticky = game_pids(tree, steam_app_running, self.audio.foreground_pid(), excluded,
                                            audio_pids, self.sticky)
        roles = session_roles(sessions, game, chat)
        # The balance is a party-chat mix: it needs a game. Without one, the
        # chat side is put back too.
        active = bool(game & audio_pids)
        game_f, chat_f = factors(self.mix)
        self._apply(sessions, roles, {"game": game_f, "chat": chat_f} if active else None)
        values = list(roles.values())
        self.last = {"active": active, "game_found": active, "rule": rule,
                     "game_sessions": values.count("game"), "chat_sessions": values.count("chat")}
        return self.ACTIVE_INTERVAL if active else self.SEARCH_INTERVAL

    def restore_all(self):
        """Put every present session back (plugin unload)."""
        if not self.state.records or not self.probe():
            return 0
        return self._apply(self.audio.sessions(), {}, None)
