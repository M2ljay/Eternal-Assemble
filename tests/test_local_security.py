"""#114: local services stay on localhost and only answer the injected client,
the Vesktop debugging port refuses web origins, the ScreenCast portal only
serves our Vesktop, and the plugin never installs updates itself."""
import os
import re
import sys
import types
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
DEFAULTS = ROOT / "defaults"


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


class LocalBindingTests(unittest.TestCase):
    def test_servers_listen_on_localhost_only(self):
        # Assemble: the private bridge (defaults/local_bridge.py) owns the
        # listener on both hosts: an OS-chosen port on Windows, 65123 on Linux.
        bridge = read("defaults/local_bridge.py")
        self.assertIn('address = "127.0.0.1"', bridge)
        self.assertIn("TCPSite(self.runner, address, 0 if windows else LEGACY_PORT)", bridge)
        self.assertIn('TCPSite(runner, "127.0.0.1", 65124)', read("defaults/gst_webrtc.py"))
        for rel in ("main.py", "defaults/local_bridge.py", "defaults/gst_webrtc.py"):
            self.assertNotIn("0.0.0.0", read(rel))

    def test_vesktop_debugging_is_bound_to_localhost(self):
        for rel in ("defaults/vesktop.py", "defaults/vesktop_win.py"):
            self.assertIn("--remote-debugging-address=127.0.0.1", read(rel))


class LocalKeyTests(unittest.TestCase):
    def test_backend_requires_the_session_key(self):
        main = read("main.py")
        bridge = read("defaults/local_bridge.py")
        # One per-start key, shared by the private bridge and upstream's routes.
        self.assertIn("TOKEN = secrets.token_urlsafe(", bridge)
        self.assertIn("secrets.compare_digest", bridge)
        self.assertIn("LOCAL_KEY = local_bridge.TOKEN", main)
        self.assertIn("return local_bridge.authorized_token(request)", main)
        handler = main[main.index("async def _websocket_handler"):]
        handler = handler[:handler.index("await cls.evt_handler.main(ws)")]
        self.assertIn("if not local_key_ok(request)", handler)
        self.assertIn("local_bridge.authorized(request)", handler)
        self.assertIn("status=403", handler)

    def test_relay_requires_the_session_key(self):
        relay = read("defaults/gst_webrtc.py")
        handler = relay[relay.index("async def websocket_handler"):]
        handler = handler[:handler.index("await ws.prepare(request)")]
        self.assertIn("hmac.compare_digest", handler)
        self.assertIn("status=403", handler)
        self.assertIn('"STEAMCORD_WS_KEY": LOCAL_KEY', read("main.py"))

    def test_injected_clients_send_the_key(self):
        self.assertIn("window.STEAMCORD_WS_KEY", read("defaults/local_bridge.py"))
        client = read("defaults/steamcord_client.js")
        self.assertIn('__sc_bridgeUrl("/socket?bridge=", true) + encodeURIComponent(window.STEAMCORD_BRIDGE_TOKEN', client)
        for route in ("openkb", "voice_render", "voice_hide"):
            self.assertIn(f'__sc_bridgeUrl("/{route}?bridge=") + encodeURIComponent(window.STEAMCORD_BRIDGE_TOKEN', client)
        relay = read("defaults/webrtc_client.js")
        self.assertIn("65124/webrtc?k=", relay)
        for text in (client, relay):
            self.assertNotRegex(text, r"new WebSocket\(['\"]ws://127\.0\.0\.1:6512[34]/[a-z]+['\"]\)")

    def test_websocket_messages_are_capped(self):
        self.assertNotIn("max_msg_size=0", read("main.py"))


class DevToolsOriginTests(unittest.TestCase):
    def test_no_wildcard_origin(self):
        for rel in ("defaults/vesktop.py", "defaults/vesktop_win.py"):
            self.assertNotIn('"--remote-allow-origins=*"', read(rel))


def load_portal_check():
    src = read("defaults/portal_shim.py")
    start = src.index("_VESKTOP_CGROUPS = ")
    end = src.index("def _shim_pid_path():")
    ns = {"os": os, "Path": Path}
    exec(src[start:end], ns)
    return ns


class PortalCallerTests(unittest.TestCase):
    def check(self, cgroup, exe, uid=None):
        ns = load_portal_check()
        stat = types.SimpleNamespace(st_uid=os.getuid() if uid is None else uid)
        with mock.patch.object(ns["os"], "stat", return_value=stat), \
             mock.patch.object(ns["os"], "readlink", return_value=exe), \
             mock.patch.object(Path, "read_text", return_value=cgroup):
            return ns["_is_our_vesktop"](1234)

    def test_flatpak_scope_is_accepted(self):
        self.assertTrue(self.check(
            "0::/user.slice/app.slice/app-flatpak-dev.vencord.Vesktop-3060524032.scope\n",
            "/usr/bin/xdg-dbus-proxy"))

    def test_plugin_unit_is_accepted(self):
        self.assertTrue(self.check(
            "0::/user.slice/app.slice/steamcord-vesktop.service\n", "/usr/bin/electron"))

    def test_native_vesktop_binary_is_accepted(self):
        self.assertTrue(self.check("0::/user.slice/app.slice/other.scope\n", "/opt/Vesktop/vesktop"))

    def test_other_electron_or_discord_named_process_is_refused(self):
        self.assertFalse(self.check("0::/user.slice/app.slice/app-code.scope\n", "/usr/lib/electron/electron"))
        self.assertFalse(self.check("0::/user.slice/app.slice/bot.scope\n", "/usr/bin/python3"))

    def test_other_user_is_refused(self):
        self.assertFalse(self.check(
            "0::/user.slice/app.slice/app-flatpak-dev.vencord.Vesktop-1.scope\n",
            "/app/bin/vesktop/vesktop.bin", uid=os.getuid() + 1))


def load_updater():
    sys.path.insert(0, str(DEFAULTS))
    sys.modules.setdefault("decky", types.SimpleNamespace(logger=None, DECKY_PLUGIN_DIR="/tmp"))
    import updater  # noqa: E402
    return updater


class UpdateArchiveTests(unittest.TestCase):
    """Assemble: the upstream self-updater (and its archive checks) is replaced
    by a stub. Core/Playhub installs updates; the plugin never downloads one."""

    def test_self_updater_never_downloads_or_applies(self):
        import asyncio
        updater = load_updater()
        src = read("defaults/updater.py")
        for forbidden in ("urllib", "zipfile", "urlopen", "extractall"):
            self.assertNotIn(forbidden, src)
        self.assertFalse(updater.is_autoupdate_enabled())
        self.assertEqual(asyncio.run(updater.apply("https://github.com/Necrosiak/Steamcord/releases/download/v9.9.9/Steamcord.zip")),
                         {"ok": False, "error": "managed_by_playhub"})
        self.assertFalse(asyncio.run(updater.check())["update_available"])


if __name__ == "__main__":
    unittest.main()
