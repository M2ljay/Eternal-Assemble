"""Play Retro Games Club: club_locate and club_qr pass only ids and short names."""
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import AsyncMock

from test_audio_overlay_regressions import methods

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'defaults'))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'py_modules'))


class ClubBackendTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.p = methods({'club_locate', 'club_qr'})
        self.api = types.SimpleNamespace(club_locate=AsyncMock(return_value={'guilds': []}))
        self.p.evt_handler = types.SimpleNamespace(api=self.api)

    async def test_locate_cleans_ids_and_names(self):
        await self.p.club_locate(['1237837907679772672', '../1', 5, 'x' * 30, '9' * 26],
                                 ['  Joeyverse ', 7, '', 'y' * 100] + ['n'] * 10)
        ids, names = self.api.club_locate.await_args.args
        self.assertEqual(ids, ['1237837907679772672', '5'])
        self.assertEqual(names[:2], ['joeyverse', 'y' * 64])
        self.assertEqual(len(names), 8)

    async def test_locate_without_query_asks_nothing(self):
        self.assertEqual(await self.p.club_locate(None, 'joey'), {'guilds': []})
        self.api.club_locate.assert_not_awaited()

    async def test_qr_only_for_discord_ids(self):
        self.assertIsNone(await self.p.club_qr('1', 'https://evil.example'))
        self.assertIsNone(await self.p.club_qr('', '2'))
        qr = await self.p.club_qr('1237837907679772672', '42')
        self.assertTrue(qr.startswith('data:image/svg+xml;base64,'))


if __name__ == '__main__':
    unittest.main()
