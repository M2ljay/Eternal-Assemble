"""Quick Access voice panel backend: recent channels and split mute flags.

Runs the real modules without Decky, Discord or account data.
"""
import ast
import asyncio
import json
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest.mock import AsyncMock, Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "defaults"))
# Decky's module is only stubbed while the handler imports; other suites install their own.
with patch.dict(sys.modules, {"decky": types.SimpleNamespace(emit=AsyncMock())}):
    from discord_client import event_handler as eh
    from discord_client.store_access import User
    from discord_client import voice_recents as recents


def channel(n, guild="70", name=None):
    return {"channel_id": str(n), "guild_id": guild, "channel_name": name or f"voice {n}", "guild_name": "Aincrad"}


class RecentsTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.home = patch.object(recents.Path, "home", return_value=Path(self.tmp.name))
        self.home.start()

    def tearDown(self):
        self.home.stop()
        self.tmp.cleanup()

    def test_newest_first_deduplicated_and_capped(self):
        for n in (1, 2, 3, 2, 4, 5, 6):
            self.assertTrue(recents.remember("123", channel(n)))
        self.assertEqual([r["channel_id"] for r in recents.load_recents("123")], ["6", "5", "4", "2", "3"])

    def test_rejoin_refreshes_names(self):
        recents.remember("123", channel(1, name="old"))
        recents.remember("123", channel(1, name="renamed"))
        self.assertEqual(recents.load_recents("123"), [channel(1, name="renamed")])

    def test_private_calls_and_bad_ids_are_not_stored(self):
        self.assertFalse(recents.remember("123", {"channel_id": "1", "guild_id": None}))
        self.assertFalse(recents.remember("123", {"channel_id": "../x", "guild_id": "70"}))
        self.assertFalse(recents.remember("123", "1"))
        self.assertEqual(recents.load_recents("123"), [])

    def test_accounts_are_separate_and_unready_account_refused(self):
        recents.remember("123", channel(1))
        self.assertEqual(recents.load_recents("456"), [])
        with self.assertRaises(ValueError):
            recents.remember("", channel(1))
        with self.assertRaises(ValueError):
            recents.recents_path("../../etc")

    def test_join_targets_leave_out_current_channel(self):
        for n in (1, 2, 3):
            recents.remember("123", channel(n))
        self.assertEqual([r["channel_id"] for r in recents.join_targets("123", "3")], ["2", "1"])
        self.assertEqual(recents.find("123", "2"), channel(2))
        self.assertIsNone(recents.find("123", "9"))
        self.assertIsNone(recents.find("123", None))

    def test_corrupt_or_foreign_file_is_ignored(self):
        path = recents.recents_path("123")
        path.parent.mkdir(parents=True)
        path.write_text("{not json", encoding="utf-8")
        self.assertEqual(recents.load_recents("123"), [])
        path.write_text(json.dumps([{"channel_id": "1", "guild_id": "2", "token": "x" * 10, "channel_name": "n" * 500},
                                    {"channel_id": "1", "guild_id": "2"}, 7]), encoding="utf-8")
        rows = recents.load_recents("123")
        self.assertEqual(len(rows), 1)
        self.assertNotIn("token", rows[0])
        self.assertEqual(len(rows[0]["channel_name"]), 100)


class VoiceFlagTests(unittest.TestCase):
    def test_injected_snapshot_uses_explicit_server_flags(self):
        flags = eh.voice_flags({"mute": True, "selfMute": True, "serverMute": False,
                                "deaf": True, "selfDeaf": False, "serverDeaf": True})
        self.assertEqual(flags, {"self_muted": True, "server_muted": False, "self_deafened": False, "server_deafened": True})

    def test_discord_voice_state_mute_is_the_server_flag(self):
        flags = eh.voice_flags({"mute": True, "selfMute": False, "deaf": False, "selfDeaf": True})
        self.assertEqual(flags, {"self_muted": False, "server_muted": True, "self_deafened": True, "server_deafened": False})

    def test_older_injected_client_never_turns_a_self_mute_into_a_server_mute(self):
        # Reconciliation snapshot of a client injected before the split: combined `mute`.
        self.assertFalse(eh.voice_flags({"mute": True, "selfMute": True})["server_muted"])
        # Old $get_voice_states answer: combined flags only.
        flags = eh.voice_flags({"mute": True, "deaf": True})
        self.assertEqual(flags, {"self_muted": True, "server_muted": False, "self_deafened": True, "server_deafened": False})

    def test_suppressed_counts_as_server_mute(self):
        self.assertTrue(eh.voice_flags({"selfMute": False, "serverMute": False, "suppress": True})["server_muted"])

    def test_user_keeps_combined_flags_for_older_views(self):
        user = User({"id": "2", "username": "a", "discriminator": None, "avatar": ""})
        user.apply_voice_flags({"self_muted": False, "server_muted": True, "self_deafened": False, "server_deafened": False})
        data = user.to_dict()
        self.assertTrue(data["is_muted"] and data["server_muted"])
        self.assertFalse(data["self_muted"] or data["is_deafened"])


class HandlerTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.h = eh.EventHandler()
        self.h.me = User({"id": "1", "username": "me", "discriminator": None, "avatar": ""})
        self.h._play_sound = AsyncMock()
        api = self.h.api
        api.get_user = AsyncMock(side_effect=lambda uid: {"username": f"u{uid}", "discriminator": "0", "avatar": ""})
        api.get_guild = AsyncMock(return_value={"name": "Aincrad"})
        api.get_voice_states = AsyncMock(return_value=[
            {"userId": "1", "mute": True, "selfMute": False, "serverMute": True, "deaf": False, "selfDeaf": False, "serverDeaf": False},
            {"userId": "2", "mute": True, "selfMute": True, "serverMute": False, "deaf": False, "selfDeaf": False, "serverDeaf": False}])

    async def join(self, guild="70"):
        self.h.api.get_channel = AsyncMock(return_value={"guild_id": guild, "name": "Lobby"} if guild
                                           else {"rawRecipients": [{"username": "friend"}]})
        await self.h._voice_channel_select({"channelId": "500"})

    async def test_join_loads_split_flags_and_own_server_mute(self):
        await self.join()
        users = {u["id"]: u for u in self.h.build_state_dict()["vc"]["users"]}
        self.assertTrue(users["1"]["server_muted"])
        self.assertFalse(users["1"]["self_muted"])
        self.assertTrue(users["2"]["self_muted"])
        self.assertFalse(users["2"]["server_muted"])

    async def test_server_channel_join_is_remembered_but_private_call_is_not(self):
        hook = AsyncMock()
        self.h.on_voice_joined = hook
        await self.join()
        hook.assert_awaited_once_with({"channel_id": "500", "guild_id": "70", "channel_name": "Lobby", "guild_name": "Aincrad"})
        hook.reset_mock()
        await self.h._voice_channel_select({"channelId": None})
        await self.join(guild=None)
        hook.assert_not_awaited()

    async def test_failing_hook_does_not_break_the_join(self):
        self.h.on_voice_joined = AsyncMock(side_effect=OSError("disk full"))
        await self.join()
        self.assertEqual(self.h.build_state_dict()["vc"]["channel_name"], "Lobby")

    async def test_updates_split_flags_and_own_server_state_only_for_this_channel(self):
        await self.join()
        await self.h._voice_state_updates({"voiceStates": [
            {"userId": "2", "channelId": "500", "mute": False, "selfMute": False, "serverMute": False,
             "deaf": True, "selfDeaf": False, "serverDeaf": True},
            {"userId": "1", "channelId": "999", "serverMute": False, "selfMute": False}]})
        users = {u["id"]: u for u in self.h.build_state_dict()["vc"]["users"]}
        self.assertTrue(users["2"]["server_deafened"] and users["2"]["is_deafened"])
        self.assertFalse(users["2"]["self_muted"] or users["2"]["is_muted"])
        self.assertTrue(users["1"]["server_muted"], "own state from another channel (other device) ignored")
        await self.h._voice_state_updates({"voiceStates": [{"userId": "1", "channelId": "500", "serverMute": False, "selfMute": False}]})
        self.assertFalse({u["id"]: u for u in self.h.build_state_dict()["vc"]["users"]}["1"]["server_muted"])

    async def test_own_row_self_flags_follow_the_media_engine(self):
        await self.join()
        self.h.me.is_muted = True
        me = next(u for u in self.h.build_state_dict()["vc"]["users"] if u["id"] == "1")
        self.assertTrue(me["self_muted"] and me["is_muted"] and me["server_muted"])

    async def test_leaving_clears_own_server_state(self):
        await self.join()
        await self.h._voice_channel_select({"channelId": None})
        self.assertFalse(self.h.me.server_muted)
        self.assertIsNone(self.h.build_state_dict()["vc"])


def plugin_methods(names, **namespace):
    tree = ast.parse((ROOT / "main.py").read_text(encoding="utf-8"))
    cls = next(x for x in tree.body if isinstance(x, ast.ClassDef) and x.name == "Plugin")
    body = [x for x in cls.body if isinstance(x, (ast.FunctionDef, ast.AsyncFunctionDef)) and x.name in names]
    assert len(body) == len(names), names - {x.name for x in body}
    exec(compile(ast.fix_missing_locations(ast.Module(body=[ast.ClassDef(
        name="Plugin", bases=[], keywords=[], body=body, decorator_list=[])], type_ignores=[])), "<backend>", "exec"), namespace)
    return namespace["Plugin"]


class PluginCallableTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.home = patch("discord_client.voice_recents.Path.home", return_value=Path(self.tmp.name))
        self.home.start()
        self.emit = AsyncMock()
        self.p = plugin_methods({"_remember_voice_channel", "get_recent_voice_channels", "join_recent_voice_channel"},
                                emit=self.emit)
        self.p.evt_handler = types.SimpleNamespace(me=types.SimpleNamespace(id="123"), vc_channel_id=None,
                                                   api=types.SimpleNamespace(join_vc=AsyncMock(return_value=True)))

    def tearDown(self):
        self.home.stop()
        self.tmp.cleanup()

    async def test_join_hook_stores_and_announces(self):
        await self.p._remember_voice_channel(channel(1))
        self.emit.assert_awaited_once_with("voice_recents_changed", {})
        await self.p._remember_voice_channel({"channel_id": "2", "guild_id": None})
        self.assertEqual(self.emit.await_count, 1, "private call is not announced")

    async def test_recent_list_leaves_out_current_channel(self):
        for n in (1, 2):
            await self.p._remember_voice_channel(channel(n))
        self.p.evt_handler.vc_channel_id = "2"
        result = await self.p.get_recent_voice_channels()
        self.assertEqual([r["channel_id"] for r in result["channels"]], ["1"])

    async def test_unready_account_answers_cleanly(self):
        self.p.evt_handler.me.id = ""
        self.assertEqual((await self.p.get_recent_voice_channels())["ok"], False)
        self.assertEqual(await self.p.join_recent_voice_channel("1"), {"ok": False, "error": "voice_recent_unknown"})

    async def test_join_uses_saved_guild_and_refuses_unknown_channels(self):
        await self.p._remember_voice_channel(channel(1, guild="70"))
        self.assertEqual(await self.p.join_recent_voice_channel("1"), {"ok": True})
        self.p.evt_handler.api.join_vc.assert_awaited_once_with("1", "70")
        self.assertEqual(await self.p.join_recent_voice_channel("999"), {"ok": False, "error": "voice_recent_unknown"})
        self.assertEqual(self.p.evt_handler.api.join_vc.await_count, 1)


if __name__ == "__main__":
    unittest.main()
