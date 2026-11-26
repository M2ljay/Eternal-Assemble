"""Core Audio through ctypes (defaults/win_audio.py).

On Windows (the CI windows-runtime job) this drives the real COM interfaces:
the device enumerator, every output's session list, the Toolhelp process
snapshot and the foreground window. A runner without an audio device answers
"no-output", which is a valid result. Elsewhere only the host-independent
parts run.
"""
import importlib.util
import os
from pathlib import Path
import unittest

DEFAULTS = Path(__file__).resolve().parents[1] / "defaults"
spec = importlib.util.spec_from_file_location("win_audio", DEFAULTS / "win_audio.py")
wa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(wa)


class PortableTest(unittest.TestCase):
    def test_guid_layout(self):
        g = wa.guid("{87CE5498-68D6-44E5-9215-6DA47EF883D8}")
        self.assertEqual((g.Data1, g.Data2, g.Data3), (0x87CE5498, 0x68D6, 0x44E5))
        self.assertEqual(bytes(g.Data4).hex(), "92156da47ef883d8")
        self.assertEqual(wa.ctypes.sizeof(g), 16)
        with self.assertRaises(ValueError):
            wa.guid("1234")

    @unittest.skipIf(os.name == "nt", "Windows has its own test")
    def test_other_hosts_report_nothing(self):
        run = lambda fn, *a: wa.executor().submit(fn, *a).result(timeout=10)
        self.assertEqual(run(wa.probe), (False, "unsupported-host"))
        self.assertEqual((run(wa.sessions), run(wa.processes), run(wa.foreground_pid)), ([], {}, None))
        self.assertEqual(run(wa.set_levels, [("x", 0.5)]), 0)


@unittest.skipUnless(os.name == "nt", "Core Audio needs Windows")
class WindowsComTest(unittest.TestCase):
    def run_audio(self, fn, *args):
        return wa.executor().submit(fn, *args).result(timeout=30)

    def test_probe_sessions_and_writes(self):
        ok, reason = self.run_audio(wa.probe)
        self.assertIn((ok, reason), {(True, ""), (False, "no-output")})
        sessions = self.run_audio(wa.sessions)
        self.assertIsInstance(sessions, list)
        for s in sessions:
            self.assertEqual(set(s), {"key", "instance", "pid", "system", "volume"})
            self.assertTrue(0.0 <= s["volume"] <= 1.0)
        # Writing each session's own level back exercises SetMasterVolume
        # without changing anything audible.
        writable = [(s["instance"], s["volume"]) for s in sessions if not s["system"]]
        self.assertLessEqual(self.run_audio(wa.set_levels, writable), len(writable))

    def test_process_snapshot_and_foreground(self):
        tree = self.run_audio(wa.processes)
        self.assertIn(os.getpid(), tree)
        self.assertEqual(tree[os.getpid()][0], os.getppid())
        self.assertTrue(tree[os.getpid()][1].endswith(".exe"))
        fg = self.run_audio(wa.foreground_pid)
        self.assertTrue(fg is None or isinstance(fg, int))


if __name__ == "__main__":
    unittest.main()
