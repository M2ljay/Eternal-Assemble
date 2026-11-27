"""Retro games from The Collector (Eternal-Collector) as Discord Rich Presence.

The Collector launches RomM ROMs as Steam non-Steam shortcuts. Steam only
tells us the shortcut's name; The Collector knows the ROM, its console and its
artwork. It publishes a small "now playing" record, and this module validates
it. Nothing here imports The Collector: if it is missing, there is no record and
Rich Presence keeps the Steam name.

Two copies of the same record (docs/ROM-PRESENCE.md):

* ``window.__eternalNowPlaying`` in Steam's shared JavaScript context. The
  frontend passes the matching record to ``set_rpc``.
* ``<DECKY_HOME>/data/eternal-now-playing/now-playing.json``, written by The
  Collector's backend. Read here only when the frontend had no record.

A record is used only for the Steam app it names. Everything in it is checked
again here: it comes from another plugin's file. The cover is sent to Discord
only when it is an https URL on a public metadata CDN, so a RomM server address
or a URL carrying credentials (ScreenScraper puts them in the query) never
leaves the PC.
"""
import json
import os
import re
from urllib.parse import urlsplit

SCHEMA = 1
SHARED_DIR = "eternal-now-playing"
SHARED_FILE = "now-playing.json"
MAX_TEXT = 128
MAX_FILE_BYTES = 64 * 1024
# A clock a little ahead of ours is fine; a record from the future is not.
FUTURE_SLACK_MS = 60 * 1000

# Public image CDNs of the metadata providers RomM uses. RomM's own
# /assets paths are never public, so they are never listed here.
PUBLIC_COVER_HOSTS = frozenset({
    "images.igdb.com",
    "cdn2.steamgriddb.com",
    "cdn.steamgriddb.com",
    "cdn.mobygames.com",
    "images.launchbox-app.com",
    "media.retroachievements.org",
})

_CONTROL = re.compile(r"[\x00-\x1f\x7f]")


def clean_text(value):
    """A short display string, or None. Control characters are refused."""
    if not isinstance(value, str):
        return None
    value = value.strip()
    if not value or _CONTROL.search(value):
        return None
    return value[:MAX_TEXT]


def public_cover_url(url):
    """The URL when it is safe to hand to Discord, otherwise None.

    https only, a listed host, no user info, no port, no query and no fragment.
    """
    if not isinstance(url, str) or len(url) > 512 or _CONTROL.search(url):
        return None
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        return None
    if parts.scheme != "https" or port is not None or parts.username or parts.password:
        return None
    if (parts.hostname or "") not in PUBLIC_COVER_HOSTS or parts.query or parts.fragment:
        return None
    if not parts.path or parts.path == "/":
        return None
    return url


def _int(value):
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def clean_record(raw, app_id, now_ms):
    """Validate one record for Steam app ``app_id``.

    Returns ``{"name", "platform", "cover_url", "started_at"}`` or None.
    """
    app_id = _int(app_id)
    if not isinstance(raw, dict) or not app_id or _int(raw.get("app_id")) != app_id:
        return None
    name = clean_text(raw.get("name"))
    if not name:
        return None
    started = _int(raw.get("started_at"))
    if started is not None and (started <= 0 or started > now_ms + FUTURE_SLACK_MS):
        started = None
    return {
        "name": name,
        "platform": clean_text(raw.get("platform")) or "",
        "cover_url": public_cover_url(raw.get("cover_url")),
        "started_at": started,
    }


def shared_file_path(env=None):
    """``<DECKY_HOME>/data/eternal-now-playing/now-playing.json``, or None."""
    env = os.environ if env is None else env
    home = env.get("DECKY_HOME")
    if home:
        data = os.path.join(home, "data")
    else:
        runtime = env.get("DECKY_PLUGIN_RUNTIME_DIR")
        if not runtime:
            return None
        data = os.path.dirname(os.path.normpath(runtime))
    return os.path.join(data, SHARED_DIR, SHARED_FILE)


def read_shared_record(path, app_id, now_ms, not_before_ms=None):
    """The file's record for ``app_id``, cleaned, or None.

    ``not_before_ms`` refuses a record older than the current Steam session of
    that app: one left behind when Steam or the PC stopped mid-game.
    """
    if not path or not _int(app_id):
        return None
    try:
        if os.path.getsize(path) > MAX_FILE_BYTES:
            return None
        with open(path, encoding="utf-8") as f:
            doc = json.load(f)
    except (OSError, ValueError):
        return None
    if not isinstance(doc, dict) or doc.get("v") != SCHEMA or not isinstance(doc.get("records"), dict):
        return None
    record = clean_record(doc["records"].get(str(app_id)), app_id, now_ms)
    if record is None:
        return None
    if not_before_ms is not None and (record["started_at"] is None or record["started_at"] < not_before_ms):
        return None
    return record
