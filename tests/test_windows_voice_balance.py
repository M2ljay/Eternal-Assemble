"""Game <-> Chat balance (Windows): the decisions, with a fake Core Audio layer.

The COM calls themselves (defaults/win_audio.py) need Windows; see
test_windows_audio_com.py. Everything here runs on any host.
"""
import ast
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
DEFAULTS = ROOT / "defaults"


def load(name):
    spec = importlib.util.spec_from_file_location(name, DEFAULTS / (name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


vb = load("volume_balance")

# A Big Picture PC: Steam with its helpers, a game it started (with a child
# that plays the sound), Decky with two plugin backends (ours started the
# private Vesktop, another one a music player), the user's own Discord.
TREE = {
    4: (0, "system"),
    100: (1, "explorer.exe"),
    200: (100, "steam.exe"),
    201: (200, "steamwebhelper.exe"),
    202: (201, "steamwebhelper.exe"),
    210: (200, "gameoverlayui64.exe"),
    300: (200, "eldenring.exe"),
    301: (300, "eac_audio.exe"),
    400: (100, "pluginloader.exe"),
    401: (400, "pluginloader.exe"),     # Assemble's backend
    402: (400, "pluginloader.exe"),     # another plugin
    410: (401, "vesktop.exe"),
    411: (410, "vesktop.exe"),          # Electron audio service
    420: (402, "mediabridge.exe"),
    500: (100, "discord.exe"),          # the user's own Discord
    600: (100, "chrome.exe"),
}


def session(instance, pid, volume=1.0, key=None, system=False):
    return {"key": key or f"key-{instance}", "instance": instance, "pid": pid, "volume": volume, "system": system}


class LevelsTest(unittest.TestCase):
    def test_centre_is_both_full_and_each_side_lowers_the_other(self):
        self.assertEqual(vb.levels(50), (100, 100))
        self.assertEqual(vb.levels(70), (60, 100))      # towards Chat: game down
        self.assertEqual(vb.levels(30), (100, 60))      # towards Game: chat down
        self.assertEqual(vb.levels(100), (0, 100))
        self.assertEqual(vb.levels(0), (100, 0))
        self.assertEqual(vb.factors(75), (0.5, 1.0))

    def test_bad_positions_are_clamped_or_centred(self):
        self.assertEqual(vb.clamp_mix(140), 100)
        self.assertEqual(vb.clamp_mix(-3), 0)
        self.assertEqual(vb.clamp_mix("x"), 50)
        self.assertEqual(vb.clamp_mix(None), 50)
        self.assertEqual(vb.clamp_mix(62.4), 62)


class GameSelectionTest(unittest.TestCase):
    excluded = {410, 411} | vb.decky_tree(TREE, 401)

    def test_decky_tree_covers_every_plugin_and_its_helpers(self):
        self.assertEqual(vb.decky_tree(TREE, 401), {400, 401, 402, 410, 411, 420})
        self.assertEqual(vb.decky_tree({}, 9), {9})

    def test_steam_started_processes_with_audio_are_the_game(self):
        pids, rule, sticky = vb.game_pids(TREE, True, 201, self.excluded, {301, 202, 411, 420})
        self.assertEqual(rule, "steam-tree")
        self.assertEqual(pids, {300, 301})
        self.assertIsNone(sticky)
        for never in (200, 201, 202, 210, 411, 420, 500, 600):
            self.assertNotIn(never, pids)

    def test_no_running_steam_app_means_no_game(self):
        self.assertEqual(vb.game_pids(TREE, False, 600, self.excluded, {301, 600})[:2], (set(), "no-steam-app"))

    def test_foreground_fallback_when_the_launcher_detached_the_game(self):
        tree = {**TREE, 300: (200, "launcher.exe"), 700: (100, "game.exe"), 701: (700, "game_audio.exe")}
        del tree[301]
        pids, rule, sticky = vb.game_pids(tree, True, 700, self.excluded, {701, 202})
        self.assertEqual((pids, rule, sticky), ({700, 701}, "foreground", (700, "game.exe")))
        # The Quick Access Menu brings Steam to the front: the choice is kept.
        again = vb.game_pids(tree, True, 202, self.excluded, {701}, sticky)
        self.assertEqual(again[:2], ({700, 701}, "foreground"))
        # Process gone (or its pid reused by another program): forgotten.
        reused = {**tree, 700: (100, "notepad.exe")}
        self.assertEqual(vb.game_pids(reused, True, 202, self.excluded, {701}, sticky)[:2], (set(), "no-game-audio"))

    def test_foreground_never_picks_steam_discord_shell_or_decky(self):
        for fg in (201, 500, 100, 420, 411):
            self.assertEqual(vb.game_pids(TREE, True, fg, self.excluded, {fg, 202, 500, 420, 411})[0], set(), fg)

    def test_roles_skip_system_sounds_and_shared_sessions(self):
        sessions = [session("g", 301), session("c", 411), session("sys", 0, system=True), session("shared", 0),
                    session("m", 420), session("own", 500)]
        roles = vb.session_roles(sessions, {300, 301}, {410, 411})
        self.assertEqual(roles, {"g": "game", "c": "chat"})


class BalanceStateTest(unittest.TestCase):
    gains = {"game": 0.6, "chat": 1.0}

    def test_lowers_only_the_game_and_remembers_the_original_first(self):
        state = vb.BalanceState()
        sessions = [session("g", 301, 0.8), session("c", 411, 1.0), session("m", 420, 0.5)]
        writes, changed = state.plan(sessions, {"g": "game", "c": "chat"}, self.gains)
        self.assertTrue(changed)
        self.assertEqual(len(writes), 1)
        self.assertEqual(writes[0][0], "g")
        self.assertAlmostEqual(writes[0][1], 0.48)
        self.assertAlmostEqual(state.records["key-g"]["original"], 0.8)
        self.assertNotIn("key-m", state.records)

    def test_moving_the_slider_scales_from_the_original_not_from_the_lowered_level(self):
        state = vb.BalanceState()
        state.plan([session("g", 301, 1.0)], {"g": "game"}, self.gains)
        writes, _ = state.plan([session("g", 301, 0.6)], {"g": "game"}, {"game": 0.2, "chat": 1.0})
        self.assertEqual(writes, [("g", 0.2)])
        writes, changed = state.plan([session("g", 301, 0.2)], {"g": "game"}, {"game": 0.2, "chat": 1.0})
        self.assertEqual((writes, changed), ([], False), "nothing to do when it is already there")

    def test_restore_puts_the_original_back_and_forgets(self):
        state = vb.BalanceState()
        state.plan([session("g", 301, 0.9)], {"g": "game"}, self.gains)
        writes, changed = state.plan([session("g", 301, 0.54)], {}, None)
        self.assertEqual(writes, [("g", 0.9)])
        self.assertTrue(changed)
        self.assertEqual(state.records, {})

    def test_a_volume_changed_by_someone_else_is_kept(self):
        state = vb.BalanceState()
        state.plan([session("g", 301, 1.0)], {"g": "game"}, self.gains)
        # The user moved the game in the Volume Mixer: that is the new original.
        writes, _ = state.plan([session("g", 301, 0.3)], {"g": "game"}, self.gains)
        self.assertAlmostEqual(writes[0][1], 0.18)
        self.assertAlmostEqual(state.records["key-g"]["original"], 0.3)
        # Moved again while restoring: left alone.
        writes, _ = state.plan([session("g", 301, 0.7)], {}, None)
        self.assertEqual(writes, [])
        self.assertEqual(state.records, {})

    def test_closed_application_keeps_its_record_until_it_comes_back(self):
        state = vb.BalanceState()
        state.plan([session("g", 301, 1.0)], {"g": "game"}, self.gains)
        writes, changed = state.plan([], {}, None)
        self.assertEqual((writes, changed), ([], False))
        self.assertIn("key-g", state.records)
        # Windows gave the relaunched game the volume we left (0.6): put it back.
        writes, _ = state.plan([session("g2", 999, 0.6, key="key-g")], {}, None)
        self.assertEqual(writes, [("g2", 1.0)])

    def test_relaunched_game_that_inherited_the_lowered_volume_is_not_lowered_twice(self):
        state = vb.BalanceState()
        state.plan([session("g", 301, 1.0)], {"g": "game"}, self.gains)
        writes, _ = state.plan([session("g2", 999, 0.6, key="key-g")], {"g2": "game"}, self.gains)
        self.assertEqual(writes, [])
        self.assertAlmostEqual(state.records["key-g"]["original"], 1.0)

    def test_two_sessions_of_one_application_both_follow(self):
        state = vb.BalanceState()
        both = lambda v: [session("a", 301, v, key="k"), session("b", 301, v, key="k")]
        writes, _ = state.plan(both(1.0), {"a": "game", "b": "game"}, self.gains)
        self.assertEqual([w[0] for w in writes], ["a", "b"])
        writes, _ = state.plan(both(0.6), {"a": "game", "b": "game"}, {"game": 0.2, "chat": 1.0})
        self.assertEqual(writes, [("a", 0.2), ("b", 0.2)])
        self.assertAlmostEqual(state.records["k"]["original"], 1.0)
        writes, _ = state.plan(both(0.2), {}, None)
        self.assertEqual(writes, [("a", 1.0), ("b", 1.0)])
        self.assertEqual(state.records, {})

    def test_system_sounds_are_never_written(self):
        state = vb.BalanceState()
        writes, _ = state.plan([session("sys", 0, system=True)], {"sys": "game"}, self.gains)
        self.assertEqual(writes, [])

    def test_bad_records_from_disk_are_dropped(self):
        state = vb.BalanceState({"ok": {"original": 2, "applied": 0.5}, "bad": {"original": "x"}, 3: {}, "": {}})
        self.assertEqual(list(state.records), ["ok"])
        self.assertEqual(state.records["ok"]["original"], 1.0)

    def test_record_count_is_bounded(self):
        state = vb.BalanceState({f"k{i}": {"original": 1, "applied": 0.5, "seen": i} for i in range(vb.MAX_RECORDS + 5)})
        state.plan([], {}, None)
        self.assertEqual(len(state.records), vb.MAX_RECORDS)
        self.assertNotIn("k0", state.records)


class FakeAudio:
    def __init__(self, sessions, tree=TREE, foreground=None):
        self.levels = {s["instance"]: s for s in sessions}
        self.tree, self.foreground = tree, foreground
        self.ok, self.reason, self.writes = True, "", []

    def probe(self):
        return self.ok, self.reason

    def sessions(self):
        return [dict(s) for s in self.levels.values()]

    def set_levels(self, writes):
        self.writes.extend(writes)
        for instance, level in writes:
            self.levels[instance]["volume"] = level
        return len(writes)

    def processes(self):
        return self.tree

    def foreground_pid(self):
        return self.foreground


class ControllerTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        self.audio = FakeAudio([session("g", 301, 0.8), session("c", 411, 1.0), session("m", 420, 0.5),
                                session("own", 500, 1.0), session("sys", 0, 1.0, system=True)])

    def controller(self, audio=None):
        return vb.Controller(audio or self.audio, str(self.dir / "balance.json"), str(self.dir / "state.json"),
                             chat_pids=lambda: [410, 411], own_pid=401, clock=lambda: 1000)

    def volumes(self):
        return {k: round(v["volume"], 3) for k, v in self.audio.levels.items()}

    def test_party_chat_mix_in_a_call_with_a_game(self):
        ctrl = self.controller()
        ctrl.set_mix(75)
        self.assertEqual(ctrl.tick(True, True), ctrl.ACTIVE_INTERVAL)
        self.assertEqual(self.volumes(), {"g": 0.4, "c": 1.0, "m": 0.5, "own": 1.0, "sys": 1.0})
        ctrl.set_mix(25)
        ctrl.tick(True, True)
        self.assertEqual(self.volumes(), {"g": 0.8, "c": 0.5, "m": 0.5, "own": 1.0, "sys": 1.0})
        status = ctrl.status()
        self.assertEqual((status["active"], status["rule"], status["game"], status["chat"]), (True, "steam-tree", 100, 50))

    def test_call_end_game_exit_and_centre_each_restore(self):
        for end in ((False, True), (True, False)):
            ctrl = self.controller()
            ctrl.set_mix(90)
            ctrl.tick(True, True)
            self.assertEqual(self.volumes()["g"], 0.16)
            ctrl.tick(*end)
            self.assertEqual(self.volumes()["g"], 0.8, end)
            self.assertEqual(ctrl.state.records, {})
        ctrl = self.controller()
        ctrl.set_mix(10)
        ctrl.tick(True, True)
        self.assertEqual(self.volumes()["c"], 0.2)
        ctrl.set_mix(50)
        ctrl.tick(True, True)
        self.assertEqual(self.volumes()["c"], 1.0)

    def test_without_game_audio_nothing_is_lowered(self):
        audio = FakeAudio([session("c", 411, 1.0)])
        ctrl = self.controller(audio)
        ctrl.set_mix(10)
        self.assertEqual(ctrl.tick(True, True), ctrl.SEARCH_INTERVAL)
        self.assertEqual(audio.writes, [])
        self.assertFalse(ctrl.status()["game_found"])

    def test_balance_is_remembered_between_calls_and_restarts(self):
        self.controller().set_mix(65)
        self.assertEqual(self.controller().mix, 65)
        self.assertEqual(json.loads((self.dir / "balance.json").read_text()), {"mix": 65})

    def test_killed_backend_restores_on_next_start(self):
        ctrl = self.controller()
        ctrl.set_mix(100)
        ctrl.tick(True, True)
        self.assertEqual(self.volumes()["g"], 0.0)
        saved = json.loads((self.dir / "state.json").read_text())
        self.assertAlmostEqual(saved["records"]["key-g"]["original"], 0.8)
        # TerminateProcess: no _unload. A new backend starts outside a call.
        fresh = self.controller()
        fresh.tick(False, True)
        self.assertEqual(self.volumes()["g"], 0.8)
        self.assertEqual(json.loads((self.dir / "state.json").read_text())["records"], {})

    def test_state_is_written_before_the_volume_changes(self):
        ctrl = self.controller()
        seen = []
        original = self.audio.set_levels
        self.audio.set_levels = lambda writes: (seen.append((self.dir / "state.json").exists()), original(writes))[1]
        ctrl.set_mix(80)
        ctrl.tick(True, True)
        self.assertEqual(seen, [True])

    def test_unload_restores_everything_present(self):
        ctrl = self.controller()
        ctrl.set_mix(20)
        ctrl.tick(True, True)
        self.assertEqual(ctrl.restore_all(), 1)
        self.assertEqual(self.volumes()["c"], 1.0)

    def test_idle_passes_make_no_audio_calls(self):
        class Strict(FakeAudio):
            def sessions(self):
                raise AssertionError("no Core Audio call while idle")
        ctrl = self.controller(Strict([]))
        self.assertEqual(ctrl.tick(False, False), ctrl.IDLE_INTERVAL)
        self.assertEqual(ctrl.tick(True, True), ctrl.IDLE_INTERVAL, "centred slider")

    def test_unavailable_audio_gives_a_reason_and_touches_nothing(self):
        audio = FakeAudio([session("g", 301, 0.8)])
        audio.ok, audio.reason = False, "no-output"
        ctrl = self.controller(audio)
        ctrl.set_mix(90)
        self.assertEqual(ctrl.tick(True, True), ctrl.PENDING_INTERVAL)
        self.assertEqual(audio.writes, [])
        self.assertEqual((ctrl.status()["available"], ctrl.status()["reason"]), (False, "no-output"))

        class Broken(FakeAudio):
            def probe(self):
                raise OSError("COM")
        self.assertEqual(self.controller(Broken([])).status()["reason"], "com-unavailable")


class WiringTest(unittest.TestCase):
    """main.py: the callables exist, a game change wakes the balance, unload
    restores without awaiting, and the system volume API is never used."""

    @classmethod
    def setUpClass(cls):
        tree = ast.parse((ROOT / "main.py").read_text(encoding="utf-8"))
        plugin = next(n for n in tree.body if isinstance(n, ast.ClassDef) and n.name == "Plugin")
        cls.methods = {n.name: n for n in plugin.body if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))}

    def source(self, name):
        return ast.unparse(self.methods[name])

    def test_callables_and_wiring(self):
        for name in ("get_voice_balance", "set_voice_balance"):
            self.assertIsInstance(self.methods[name], ast.AsyncFunctionDef)
        self.assertIn("_voice_balance_kick()", self.source("set_rpc"))
        unload = self.source("_unload")
        self.assertIn("restore_all", unload)
        self.assertIn(".result(timeout=", unload)
        self.assertIn("_voice_balance_watcher", self.source("_run_main"))

    def test_no_master_volume(self):
        text = (DEFAULTS / "win_audio.py").read_text(encoding="utf-8")
        self.assertNotIn("5CDF2C82", text.upper(), "IAudioEndpointVolume is the system volume")
        self.assertNotIn("SetMasterVolumeLevel", text)


if __name__ == "__main__":
    unittest.main()
