"""Retro games from The Collector as Rich Presence (docs/ROM-PRESENCE.md)."""
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import AsyncMock, Mock

from test_audio_overlay_regressions import methods

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'defaults'))
from discord_client import rom_presence  # noqa: E402

APP = 3_000_000_123
NOW = 1_800_000_000_000


def record(**over):
    base = {'app_id': APP, 'rom_id': 7, 'name': 'The Legend of Zelda: Ocarina of Time',
            'platform': 'Nintendo 64', 'started_at': NOW - 5000,
            'cover_url': 'https://images.igdb.com/igdb/image/upload/t_cover_big/co3nnx.jpg'}
    base.update(over)
    return base


class CoverUrlTests(unittest.TestCase):
    def test_public_metadata_cdns_pass(self):
        for url in ('https://images.igdb.com/igdb/image/upload/t_cover_big/co3nnx.jpg',
                    'https://cdn2.steamgriddb.com/grid/abc.png',
                    'https://media.retroachievements.org/Images/012345.png'):
            self.assertEqual(rom_presence.public_cover_url(url), url)

    def test_private_or_credentialed_urls_never_pass(self):
        for url in ('http://images.igdb.com/igdb/image/upload/x.jpg',             # not https
                    'https://romm.example.lan/assets/romm/resources/roms/1/cover.png',
                    'https://192.168.1.20:8080/assets/romm/resources/x.png',
                    'https://user:pass@images.igdb.com/x.jpg',
                    'https://images.igdb.com:8443/x.jpg',
                    'https://images.igdb.com/x.jpg?token=abc',                    # query carries secrets
                    'https://neoclone.screenscraper.fr/api2/mediaJeu.php?devid=a&devpassword=b',
                    'https://images.igdb.com.evil.example/x.jpg',
                    'https://images.igdb.com/',
                    'https://images.igdb.com/x.jpg#frag',
                    'https://images.igdb.com/\nx.jpg',
                    None, 42, 'https://images.igdb.com/' + 'a' * 600):
            self.assertIsNone(rom_presence.public_cover_url(url), url)


class RecordTests(unittest.TestCase):
    def test_clean_record_keeps_display_fields_only(self):
        clean = rom_presence.clean_record(record(), APP, NOW)
        self.assertEqual(clean, {'name': 'The Legend of Zelda: Ocarina of Time', 'platform': 'Nintendo 64',
                                 'started_at': NOW - 5000,
                                 'cover_url': 'https://images.igdb.com/igdb/image/upload/t_cover_big/co3nnx.jpg'})

    def test_record_must_name_the_running_app(self):
        self.assertIsNone(rom_presence.clean_record(record(), APP + 1, NOW))
        self.assertIsNone(rom_presence.clean_record(record(app_id=str(APP)), APP, NOW))
        self.assertIsNone(rom_presence.clean_record(record(app_id=True), 1, NOW))

    def test_bad_fields_degrade_or_refuse(self):
        self.assertIsNone(rom_presence.clean_record(record(name=''), APP, NOW))
        self.assertIsNone(rom_presence.clean_record(record(name='bad\x07name'), APP, NOW))
        self.assertIsNone(rom_presence.clean_record('not a dict', APP, NOW))
        clean = rom_presence.clean_record(record(platform=None, started_at=NOW + 3_600_000,
                                                 cover_url='https://romm.lan/cover.png', name='x' * 300), APP, NOW)
        self.assertEqual((clean['platform'], clean['started_at'], clean['cover_url']), ('', None, None))
        self.assertEqual(len(clean['name']), rom_presence.MAX_TEXT)


class SharedFileTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = rom_presence.shared_file_path({'DECKY_HOME': self.tmp.name})

    def write(self, doc):
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        with open(self.path, 'w', encoding='utf-8') as f:
            f.write(doc if isinstance(doc, str) else json.dumps(doc))

    def test_location_is_under_decky_data(self):
        self.assertEqual(self.path, os.path.join(self.tmp.name, 'data', 'eternal-now-playing', 'now-playing.json'))
        runtime = os.path.join(self.tmp.name, 'data', 'Discord')
        self.assertEqual(rom_presence.shared_file_path({'DECKY_PLUGIN_RUNTIME_DIR': runtime}), self.path)
        self.assertIsNone(rom_presence.shared_file_path({}))

    def test_reads_the_matching_record(self):
        self.write({'v': 1, 'source': 'collector', 'records': {str(APP): record()}})
        self.assertEqual(rom_presence.read_shared_record(self.path, APP, NOW)['platform'], 'Nintendo 64')
        self.assertIsNone(rom_presence.read_shared_record(self.path, APP + 1, NOW))

    def test_missing_corrupt_foreign_or_stale_files_give_nothing(self):
        self.assertIsNone(rom_presence.read_shared_record(self.path, APP, NOW))
        for doc in ('{not json', {'v': 2, 'records': {str(APP): record()}}, {'v': 1, 'records': []}, []):
            self.write(doc)
            self.assertIsNone(rom_presence.read_shared_record(self.path, APP, NOW), doc)
        self.write({'v': 1, 'records': {str(APP): record()}})
        # Left behind by an earlier run of the same shortcut.
        self.assertIsNone(rom_presence.read_shared_record(self.path, APP, NOW, not_before_ms=NOW))
        self.write({'v': 1, 'records': {str(APP): record(started_at=None)}})
        self.assertIsNone(rom_presence.read_shared_record(self.path, APP, NOW, not_before_ms=NOW - 60_000))
        self.write('x' * (rom_presence.MAX_FILE_BYTES + 1))
        self.assertIsNone(rom_presence.read_shared_record(self.path, APP, NOW))


class BackendTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.p = methods({'set_rpc', '_rpc_rom_payload', '_rpc_clean_hint', '_rpc_payload', '_rpc_cfg',
                          '_rpc_cfg_save', '_rpc_pref', '_rpc_detect_pref', '_rpc_override_pref',
                          '_rpc_collector_pref', 'get_rpc_collector', 'set_rpc_collector'},
                         _desktop_session=lambda: False, _running_executables=lambda: ['retroarch.exe'])
        self.p._RPC_CFG = os.path.join(self.tmp.name, 'steamcord-rpc.json')
        self.p._rpc_enabled = self.p._rpc_detect = self.p._rpc_override = self.p._rpc_collector = None
        self.p._rpc_game = self.p._rpc_since = self.p._rpc_appid = self.p._rpc_rom_hint = None
        self.p._rpc_cloud_status = None
        self.p._voice_balance_kick = Mock()
        self.p._rpc_rescan_arm = Mock()
        self.sent = []
        self.p.evt_handler = Mock(send_client=AsyncMock(side_effect=self.sent.append))
        with open(self.p._RPC_CFG, 'w') as f:
            json.dump({'enabled': True}, f)
        self.old_env = os.environ.get('DECKY_HOME')
        os.environ['DECKY_HOME'] = self.tmp.name
        self.addCleanup(self.restore_env)

    def restore_env(self):
        if self.old_env is None:
            os.environ.pop('DECKY_HOME', None)
        else:
            os.environ['DECKY_HOME'] = self.old_env

    def shared(self, rec):
        path = rom_presence.shared_file_path()
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w', encoding='utf-8') as f:
            json.dump({'v': 1, 'records': {str(rec['app_id']): rec}}, f)

    async def test_frontend_record_replaces_the_shortcut_and_skips_process_detection(self):
        hint = record(started_at=1000)
        await self.p.set_rpc('Zelda OoT (N64)', APP, hint)
        payload = self.sent[-1]
        self.assertEqual(payload['game'], 'Zelda OoT (N64)')
        self.assertEqual(payload['rom']['name'], 'The Legend of Zelda: Ocarina of Time')
        self.assertEqual(payload['rom']['platform'], 'Nintendo 64')
        self.assertEqual(payload['started_at'], 1000)
        self.assertEqual(payload['procs'], [])

    async def test_record_for_another_app_or_an_old_frontend_is_ignored(self):
        await self.p.set_rpc('Some Steam Game', APP + 5, record())
        self.assertIsNone(self.sent[-1]['rom'])
        self.assertEqual(self.sent[-1]['procs'], ['retroarch.exe'])
        await self.p.set_rpc('Some Steam Game')          # name-only frontend
        self.assertIsNone(self.sent[-1]['rom'])

    async def test_shared_file_is_the_fallback_for_the_current_session_only(self):
        await self.p.set_rpc('Zelda OoT (N64)', APP, None)
        self.assertIsNone(self.sent[-1]['rom'])
        from time import time
        now = int(time() * 1000)
        self.shared(record(started_at=now - 20 * 60 * 1000))   # an earlier run of the shortcut
        await self.p.set_rpc('Zelda OoT (N64)', APP, None)
        self.assertIsNone(self.sent[-1]['rom'])
        self.shared(record(started_at=now))
        await self.p.set_rpc('Zelda OoT (N64)', APP, None)
        self.assertEqual(self.sent[-1]['rom']['platform'], 'Nintendo 64')

    async def test_setting_off_restores_the_steam_name_and_is_saved(self):
        self.assertTrue(await self.p.get_rpc_collector())
        await self.p.set_rpc('Zelda OoT (N64)', APP, record())
        self.assertIsNotNone(self.sent[-1]['rom'])
        await self.p.set_rpc_collector(False)
        self.assertIsNone(self.sent[-1]['rom'])
        self.assertEqual(self.sent[-1]['game'], 'Zelda OoT (N64)')
        with open(self.p._RPC_CFG) as f:
            saved = json.load(f)
        self.assertEqual((saved['collector_games'], saved['enabled']), (False, True))
        await self.p.set_rpc_collector(True)   # the remembered record comes back
        self.assertEqual(self.sent[-1]['rom']['platform'], 'Nintendo 64')

    async def test_game_end_clears_everything(self):
        await self.p.set_rpc('Zelda OoT (N64)', APP, record())
        await self.p.set_rpc(None, APP, record())
        self.assertIsNone(self.sent[-1]['game'])
        self.assertIsNone(self.sent[-1]['rom'])
        self.assertIsNone(self.p._rpc_appid)

    async def test_hostile_record_fields_never_reach_discord(self):
        await self.p.set_rpc('Zelda OoT (N64)', APP, record(cover_url='https://romm.home.lan/assets/cover.png',
                                                             rom_id='x', extra='secret'))
        rom = self.sent[-1]['rom']
        self.assertIsNone(rom['cover_url'])
        self.assertEqual(set(rom), {'name', 'platform', 'cover_url', 'started_at'})


if __name__ == '__main__':
    unittest.main()
