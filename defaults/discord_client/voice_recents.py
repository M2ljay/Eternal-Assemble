"""Account-scoped recent server voice channels for the Quick Access voice panel.

Only channel and server IDs and their display names are stored, never account
data. Private calls are not remembered: joining one starts a call that rings
the other people, which is not a quick action.
"""
import json
import os
from pathlib import Path
import tempfile

LIMIT = 5


def _snowflake(value):
    value = str(value or "")
    return value if value.isdigit() else ""


def recents_path(user_id):
    user_id = _snowflake(user_id)
    if not user_id:
        raise ValueError("Discord account not ready")
    return Path.home() / ".config/steamcord-voice-recents" / f"{user_id}.json"


def _clean(entry):
    if not isinstance(entry, dict):
        return None
    channel_id = _snowflake(entry.get("channel_id"))
    guild_id = _snowflake(entry.get("guild_id"))
    if not channel_id or not guild_id:
        return None
    return {"channel_id": channel_id, "guild_id": guild_id,
            "channel_name": str(entry.get("channel_name") or "")[:100],
            "guild_name": str(entry.get("guild_name") or "")[:100]}


def load_recents(user_id):
    path = recents_path(user_id)  # an unready account is an error, not an empty list
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    rows, seen = [], set()
    for entry in data if isinstance(data, list) else []:
        row = _clean(entry)
        if row and row["channel_id"] not in seen:
            seen.add(row["channel_id"])
            rows.append(row)
    return rows[:LIMIT]


def remember(user_id, entry):
    """Put a server voice channel first. Returns False for private calls."""
    row = _clean(entry)
    if row is None:
        return False
    rows = [r for r in load_recents(user_id) if r["channel_id"] != row["channel_id"]]
    _save(recents_path(user_id), ([row] + rows)[:LIMIT])
    return True


def find(user_id, channel_id):
    channel_id = _snowflake(channel_id)
    return next((r for r in load_recents(user_id) if r["channel_id"] == channel_id), None) if channel_id else None


def join_targets(user_id, current_channel_id=None):
    """Recent channels the user can join now: the current one is left out."""
    current = str(current_channel_id or "")
    return [r for r in load_recents(user_id) if r["channel_id"] != current]


def _save(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False, encoding="utf-8") as handle:
            temporary = handle.name
            json.dump(rows, handle)
        os.replace(temporary, path)
    finally:
        if temporary and os.path.exists(temporary):
            os.unlink(temporary)
