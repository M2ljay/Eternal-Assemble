"""Stale private Vesktop after a plugin update (Decky 3.3.1 on Windows uses
TerminateProcess, so _unload never stops it). Synthetic process tables only:
no process is started or stopped."""
import ast
import asyncio
import importlib.util
import json
import logging
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
DEFAULTS = ROOT / 'defaults'


def load(name):
    spec = importlib.util.spec_from_file_location(name, DEFAULTS / (name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class StaleVesktopTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.base = Path(temporary.name)
        self.host = load('host')
        with patch.dict(sys.modules, {
            'host': self.host, 'windows_identity': load('windows_identity'),
            'decky': types.SimpleNamespace(logger=logging.getLogger(__name__)),
        }):
            self.win = load('vesktop_win')
        self.plugin = self.base / 'plugins/Discord'
        (self.plugin / 'defaults').mkdir(parents=True)
        for name in self.win._BUILD_FILES:
            (self.plugin / name).parent.mkdir(parents=True, exist_ok=True)
            (self.plugin / name).write_text('build-1 ' + name)
        self.runtime = self.base / 'data/Discord/vesktop'
        (self.runtime / '1.6.8-playhub.1-x64').mkdir(parents=True)
        self.state = self.base / 'settings/vesktop-profiles/current.json'
        self.state.parent.mkdir(parents=True)
        self.processes = []
        self.killed = []
        for target, name, value in (
            (self.win, '__file__', str(self.plugin / 'defaults/vesktop_win.py')),
            (self.win, 'root', lambda: self.runtime),
            (self.win, '_state_file', lambda: self.state),
            (self.host, 'processes', lambda: list(self.processes)),
            (self.host, 'kill_tree', self._kill),
            (self.win, 'sleep', self._no_sleep),
        ):
            replacement = patch.object(target, name, value)
            replacement.start()
            self.addCleanup(replacement.stop)

    async def _no_sleep(self, _seconds):
        return None

    def _kill(self, pid):
        self.killed.append(pid)
        self.processes = [(p, path) for p, path in self.processes if p != pid]
        return True

    def _run_ours(self):
        exe = str(self.runtime / '1.6.8-playhub.1-x64/Vesktop.exe')
        self.processes = [(100, exe), (101, exe)]

    def _record(self, **fields):
        self.state.write_text(json.dumps({'account': '1', 'owner': None, **fields}))

    def test_build_changes_with_any_launch_or_client_file_but_not_otherwise(self):
        first = self.win.plugin_build()
        self.assertEqual(first, self.win.plugin_build())
        (self.plugin / 'defaults/steamcord_client.js').write_text('build-2')
        self.assertNotEqual(first, self.win.plugin_build())
        second = self.win.plugin_build()
        (self.plugin / 'README.md').write_text('docs only')
        self.assertEqual(second, self.win.plugin_build())

    def test_nothing_running_is_never_stale(self):
        self._record()
        self.assertEqual(self.win.stale_reason(), '')
        self.assertFalse(asyncio.run(self.win.stop_stale()))
        self.assertEqual(self.killed, [])

    def test_same_build_survives_a_backend_restart(self):
        self._run_ours()
        self._record(build=self.win.plugin_build())
        self.assertEqual(self.win.stale_reason(), '')
        self.assertFalse(asyncio.run(self.win.stop_stale()))
        self.assertEqual(self.killed, [])

    def test_previous_install_without_build_record_is_stopped(self):
        self._run_ours()
        self._record()  # what 1.0.3 before this change wrote
        self.assertIn('without a build record', self.win.stale_reason())
        self.assertTrue(asyncio.run(self.win.stop_stale()))
        self.assertEqual(sorted(self.killed), [100, 101])

    def test_other_build_or_unreadable_record_is_stopped(self):
        self._run_ours()
        self._record(build='0' * 20)
        self.assertEqual(self.win.stale_reason(), 'started by another build')
        self.state.write_text('{broken')
        self.assertEqual(self.win.stale_reason(), 'no launch record')
        self.assertTrue(asyncio.run(self.win.stop_stale()))

    def test_users_own_discord_and_vesktop_are_never_touched(self):
        users = [(200, r'C:\Users\u\AppData\Local\vesktop\Vesktop.exe'.replace('\\', '/')),
                 (201, str(self.base / 'Local/Discord/app-1.0/Discord.exe')),
                 (202, str(self.base / 'data/Discord/vesktop-other/Vesktop.exe'))]
        self._run_ours()
        self.processes += users
        self._record(build='old')
        self.assertTrue(asyncio.run(self.win.stop_stale()))
        self.assertEqual(sorted(self.killed), [100, 101])
        self.assertEqual([p for p, _ in self.processes], [200, 201, 202])

    def test_launch_record_carries_the_build(self):
        self.win._remember_account('1', {'pid': 5})
        record = json.loads(self.state.read_text())
        self.assertEqual(record['build'], self.win.plugin_build())
        self.assertEqual(record['owner'], {'pid': 5})


class BackendWiringTests(unittest.TestCase):
    """main.py cannot be imported outside Decky: check its source instead."""
    source = (ROOT / 'main.py').read_text(encoding='utf-8')
    tree = ast.parse(source)

    def method(self, name):
        for node in ast.walk(self.tree):
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == name:
                return ast.get_source_segment(self.source, node)
        self.fail(name + ' not found')

    def test_stale_vesktop_is_stopped_before_discord_starts(self):
        body = self.method('_run_main')
        self.assertLess(body.index('vesktop_win.stop_stale('), body.index('_initialize_until_up()'))
        self.assertIn('if host.WINDOWS:', body[:body.index('vesktop_win.stop_stale(')])

    def test_install_handoff_pauses_recovery_before_stopping(self):
        body = self.method('prepare_for_plugin_install')
        self.assertLess(body.index('discord_runtime.pause()'), body.index('vesktop_win.stop('))
        self.assertIn('transition_lock', body)
        self.assertIn('discord_off', body)  # never resumes over the user's Off

    def test_new_code_is_relayed_and_logged_once_per_change(self):
        self.assertIn('"discord_internals_changed"', self.method('get_guilds_vc') + self.source)
        namespace = {}
        lines = []
        exec('class P:\n    _store_state = ""\n' + '\n'.join('    ' + l for l in self.method('_note_store_state').splitlines())
             + '\n    _note_store_state = classmethod(_note_store_state)',
             {'logger': types.SimpleNamespace(info=lines.append, warning=lines.append)}, namespace)
        P = namespace['P']
        for msg in ('stores_not_ready', 'Exception: stores_not_ready', 'discord_internals_changed',
                    'discord_internals_changed', '', ''):
            P._note_store_state(msg)
        self.assertEqual(len(lines), 3)
        self.assertIn('not ready yet', lines[0])
        self.assertIn('update of this plugin is needed', lines[1])
        self.assertIn('are ready', lines[2])


if __name__ == '__main__':
    unittest.main()
