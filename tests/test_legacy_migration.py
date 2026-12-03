"""Copy of the old "Discord" folders into Assemble's folders (defaults/legacy_migration.py)."""
import ast
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "defaults"))

import legacy_migration as migration  # noqa: E402


class LegacyMigrationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.home = Path(self.temp.name) / "homebrew"
        self.new = {kind: self.home / kind / "eternal-assemble" for kind in migration.KINDS}
        self.logs = []

    def tearDown(self):
        self.temp.cleanup()

    def old(self, kind, folder="Discord"):
        return self.home / kind / folder

    def write(self, path, text):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return path

    def seed_old(self, folder="Discord"):
        settings = self.old("settings", folder)
        self.write(settings / "steamcord.json", '{"token": "secret"}')
        self.write(settings / "vesktop-profiles" / "current.json", '{"account": "1"}')
        profile = settings / "vesktop-profiles" / "1" / "vesktop"
        self.write(profile / "state.json", "{}")
        self.write(profile / "sessionData" / "Local Storage" / "leveldb" / "000003.log", "login")
        self.write(profile / "sessionData" / "Cache" / "Cache_Data" / "data_0", "cache")
        self.write(profile / "sessionData" / "GPUCache" / "index", "cache")
        self.write(self.old("data", folder) / "vesktop" / "1.6.8-x64" / "Vesktop.exe", "exe")
        self.write(self.old("data", folder) / "notes.json", "{}")
        self.write(self.old("logs", folder) / "2026-11-01.log", "old decky log")

    def run_migration(self, **kwargs):
        return migration.migrate_legacy_folders(
            str(self.new["settings"]), str(self.new["data"]), str(self.new["logs"]),
            log=self.logs.append, **kwargs)

    def marker(self):
        return json.loads((self.new["settings"] / migration.MARKER_NAME).read_text(encoding="utf-8"))

    def old_snapshot(self):
        result = {}
        for kind in migration.KINDS:
            for path in sorted(self.home.joinpath(kind).rglob("*")):
                if path.is_file() and "eternal-assemble" not in path.parts:
                    result[str(path)] = (path.read_bytes(), path.stat().st_mtime)
        return result

    def test_fresh_install_without_old_folders_writes_marker_and_copies_nothing(self):
        summary = self.run_migration()
        self.assertEqual(summary["status"], "none")
        self.assertEqual(self.marker()["status"], "none")
        self.assertEqual([p.name for p in self.new["settings"].iterdir()], [migration.MARKER_NAME])
        self.assertFalse(self.new["data"].exists())
        self.assertEqual(self.run_migration()["status"], "already")

    def test_old_folders_are_copied_once_and_left_untouched(self):
        self.seed_old()
        self.write(self.new["logs"] / "decky-current.log", "new decky log")
        before = self.old_snapshot()

        summary = self.run_migration()

        self.assertEqual(summary["status"], "done")
        self.assertEqual(summary["sources"], {"settings": "Discord", "data": "Discord", "logs": "Discord"})
        self.assertEqual((self.new["settings"] / "steamcord.json").read_text(encoding="utf-8"), '{"token": "secret"}')
        profile = self.new["settings"] / "vesktop-profiles" / "1" / "vesktop"
        self.assertTrue((profile / "sessionData" / "Local Storage" / "leveldb" / "000003.log").is_file())
        self.assertFalse((profile / "sessionData" / "Cache").exists(), "caches are rebuilt, not copied")
        self.assertFalse((profile / "sessionData" / "GPUCache").exists())
        self.assertFalse((self.new["data"] / "vesktop").exists(), "the private client is unpacked again")
        self.assertTrue((self.new["data"] / "notes.json").is_file())
        self.assertEqual((self.new["logs"] / "decky-current.log").read_text(encoding="utf-8"), "new decky log")
        self.assertTrue((self.new["logs"] / "2026-11-01.log").is_file())
        self.assertEqual(self.old_snapshot(), before, "the old folders must not change")
        self.assertEqual(self.marker()["status"], "done")
        self.assertEqual(summary["copied"], {"settings": 4, "data": 1, "logs": 1})
        self.assertFalse(any("secret" in line for line in self.logs), "file contents are never logged")
        self.assertEqual(list(self.new["settings"].rglob("*" + migration.TEMP_SUFFIX)), [])

        self.write(self.old("settings") / "late.json", "{}")
        self.assertEqual(self.run_migration()["status"], "already")
        self.assertFalse((self.new["settings"] / "late.json").exists())

    def test_package_name_folder_is_found(self):
        self.seed_old("playhub-discord")
        summary = self.run_migration()
        self.assertEqual(summary["status"], "done")
        self.assertEqual(summary["sources"]["settings"], "playhub-discord")

    def test_both_present_keeps_newer_data(self):
        self.seed_old()
        self.write(self.new["settings"] / "steamcord.json", '{"token": "new"}')
        self.write(self.new["data"] / "notes.json", "new")

        summary = self.run_migration()

        self.assertEqual(summary["status"], "done")
        self.assertEqual(summary["skipped"], {"settings": "new folder not empty", "data": "new folder not empty"})
        self.assertEqual((self.new["settings"] / "steamcord.json").read_text(encoding="utf-8"), '{"token": "new"}')
        self.assertFalse((self.new["settings"] / "vesktop-profiles").exists())
        self.assertEqual((self.new["data"] / "notes.json").read_text(encoding="utf-8"), "new")

    def test_partial_failure_is_retried_without_overwriting(self):
        self.seed_old()

        def failing_settings_copy(source, target, skipped, skipped_dirs):
            if Path(source).parent.name == "settings":
                self.write(Path(target) / "steamcord.json", '{"token": "secret"}')
                self.write(Path(target) / ("x.json" + migration.TEMP_SUFFIX), "trunc")
                raise PermissionError("file in use")
            return migration._copy_tree_missing(source, target, skipped, skipped_dirs)

        summary = self.run_migration(copy_tree=failing_settings_copy)
        self.assertEqual(summary["status"], "partial")
        self.assertEqual(summary["errors"], {"settings": "PermissionError"})
        self.assertEqual(self.marker()["status"], "partial")

        self.write(self.new["settings"] / "steamcord.json", '{"token": "changed"}')
        summary = self.run_migration()
        self.assertEqual(summary["status"], "done")
        self.assertEqual(summary["copied"], {"settings": 3})
        self.assertEqual((self.new["settings"] / "steamcord.json").read_text(encoding="utf-8"), '{"token": "changed"}')
        self.assertEqual(list(self.new["settings"].rglob("*" + migration.TEMP_SUFFIX)), [])

    def test_unexpected_error_never_raises(self):
        self.seed_old()
        self.write(self.new["settings"], "not a folder")
        self.assertIn(self.run_migration()["status"], ("error", "partial"))

    @unittest.skipIf(os.name == "nt", "symbolic links need privileges on Windows")
    def test_symbolic_links_are_not_followed(self):
        self.seed_old()
        outside = self.write(Path(self.temp.name) / "outside" / "private.txt", "private")
        os.symlink(outside.parent, self.old("data") / "linked")
        os.symlink(outside, self.old("data") / "linked.txt")
        self.assertEqual(self.run_migration()["status"], "done")
        self.assertFalse((self.new["data"] / "linked").exists())
        self.assertFalse((self.new["data"] / "linked.txt").exists())

    def test_module_imports_only_the_standard_library(self):
        tree = ast.parse((ROOT / "defaults" / "legacy_migration.py").read_text(encoding="utf-8"))
        modules = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                modules.update(alias.name.split(".")[0] for alias in node.names)
            elif isinstance(node, ast.ImportFrom) and node.module:
                modules.add(node.module.split(".")[0])
        self.assertLessEqual(modules, {"__future__", "json", "os", "shutil", "time", "typing"})

    def test_backend_runs_the_copy_before_starting(self):
        source = (ROOT / "main.py").read_text(encoding="utf-8")
        self.assertIn("async def _migration(cls)", source)
        main = source.index("async def _run_main(cls)")
        self.assertIn("_copy_legacy_folders", source[main:main + 400])


if __name__ == "__main__":
    unittest.main()
