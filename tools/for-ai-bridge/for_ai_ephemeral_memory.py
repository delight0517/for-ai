"""Bounded, local-only ephemeral context. Never deletes source notes."""
import hashlib
import json
import os
import re
import tempfile
import time
from pathlib import Path

MAX_TTL = 7 * 24 * 3600
DEFAULT_TTL = 24 * 3600


def _root():
    return Path(os.environ.get("FOR_AI_EPHEMERAL_CACHE_DIR") or
                Path.home() / ".for-ai" / "ephemeral-memory")


def _path(key):
    return _root() / (hashlib.sha256(key.encode("utf-8")).hexdigest() + ".json")


def _read(path, now):
    try:
        if path.is_symlink() or not re.fullmatch(r"[0-9a-f]{64}\.json", path.name):
            return None
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict) or data.get("format") != "for-ai-ephemeral-v1":
            return None
        if not isinstance(data.get("expires"), (float, int)):
            return None
        if data["expires"] <= now:
            path.unlink(missing_ok=True)
            return None
        return data
    except (OSError, ValueError, TypeError):
        return None


def purge_expired(now=None):
    now = time.time() if now is None else now
    root = _root()
    if not root.exists():
        return 0
    removed = 0
    for path in root.glob("*.json"):
        if path.is_symlink() or not re.fullmatch(r"[0-9a-f]{64}\.json", path.name):
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if (isinstance(data, dict) and data.get("format") == "for-ai-ephemeral-v1"
                    and isinstance(data.get("expires"), (float, int))
                    and data["expires"] <= now):
                path.unlink(missing_ok=True)
                removed += 1
        except (OSError, ValueError, TypeError):
            continue
    return removed


def put(key, summary, priority=0, ttl_seconds=DEFAULT_TTL, now=None):
    if not isinstance(key, str) or not key.strip() or len(key) > 200:
        raise ValueError("key must contain 1–200 characters")
    if not isinstance(summary, str) or not summary.strip() or len(summary) > 2000:
        raise ValueError("summary must contain 1–2000 characters")
    if type(priority) is not int or not 0 <= priority <= 5:
        raise ValueError("priority must be an integer from 0 to 5")
    if type(ttl_seconds) is not int or not 60 <= ttl_seconds <= MAX_TTL:
        raise ValueError("ttlSeconds must be between 60 and 604800")
    now = time.time() if now is None else now
    root = _root()
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    purge_expired(now)
    data = {"format": "for-ai-ephemeral-v1", "key": key, "summary": summary,
            "priority": priority, "created": now, "expires": now + ttl_seconds}
    fd, tmp = tempfile.mkstemp(dir=root, prefix=".pending-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as out:
            json.dump(data, out, ensure_ascii=False)
        os.replace(tmp, _path(key))
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)
    return {"key": key, "expires": data["expires"]}


def search(query="", limit=5, now=None):
    now = time.time() if now is None else now
    purge_expired(now)
    root = _root()
    if not root.exists():
        return []
    terms = set(re.findall(r"\w+", str(query).casefold()))
    results = []
    for path in root.glob("*.json"):
        data = _read(path, now)
        if not data:
            continue
        haystack = (str(data.get("key", "")) + " " + str(data.get("summary", ""))).casefold()
        match = sum(term in haystack for term in terms)
        if terms and not match:
            continue
        results.append((match, data))
    results.sort(key=lambda item: (item[1].get("priority", 0), item[0],
                                   item[1].get("created", 0)), reverse=True)
    return [{k: v for k, v in data.items() if k != "format"}
            for _, data in results[:max(1, min(int(limit), 10))]]
