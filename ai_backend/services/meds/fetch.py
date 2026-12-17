"""Small async HTTP helper with a SQLite TTL cache for public drug-data APIs.

Tests set ``TRANSPORT`` to an ``httpx.MockTransport`` so no network is used.
"""
from __future__ import annotations

import hashlib
import json
import sqlite3
import time
from typing import Any, Dict, Optional

import httpx

from .paths import meds_db_path

TRANSPORT: Optional[httpx.AsyncBaseTransport] = None
TIMEOUT = httpx.Timeout(10.0, connect=5.0)
USER_AGENT = "MedAI/1.0 (medication cost & coverage lookup)"


class UpstreamError(Exception):
    pass


def _cache_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(meds_db_path(), timeout=10)
    conn.execute("CREATE TABLE IF NOT EXISTS api_cache (k TEXT PRIMARY KEY, v TEXT, exp REAL)")
    return conn


def _key(url: str, params: Optional[Dict[str, Any]]) -> str:
    raw = url + "?" + json.dumps(params or {}, sort_keys=True, default=str)
    return hashlib.sha256(raw.encode()).hexdigest()


def cache_get(k: str):
    try:
        conn = _cache_conn()
        try:
            row = conn.execute("SELECT v, exp FROM api_cache WHERE k=?", (k,)).fetchone()
        finally:
            conn.close()
        if row and row[1] > time.time():
            return json.loads(row[0])
    except Exception:
        pass
    return None


def cache_put(k: str, value: Any, ttl: int) -> None:
    try:
        conn = _cache_conn()
        try:
            now = time.time()
            conn.execute("DELETE FROM api_cache WHERE exp < ?", (now,))
            conn.execute("INSERT OR REPLACE INTO api_cache VALUES (?,?,?)", (k, json.dumps(value), now + ttl))
            count = conn.execute("SELECT COUNT(*) FROM api_cache").fetchone()[0]
            if count > 2000:
                conn.execute(
                    "DELETE FROM api_cache WHERE k IN (SELECT k FROM api_cache ORDER BY exp ASC LIMIT ?)",
                    (count - 1500,),
                )
            conn.commit()
        finally:
            conn.close()
    except Exception:
        pass


def client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=TIMEOUT, transport=TRANSPORT, headers={"User-Agent": USER_AGENT},
                             follow_redirects=True)


async def get_json(url: str, params: Optional[Dict[str, Any]] = None, ttl: int = 86400,
                   headers: Optional[Dict[str, str]] = None) -> Any:
    """GET JSON with caching. Raises UpstreamError on failure (callers degrade gracefully)."""
    k = _key(url, params)
    if ttl > 0:
        hit = cache_get(k)
        if hit is not None:
            return hit
    try:
        async with client() as c:
            r = await c.get(url, params=params, headers=headers)
        if r.status_code >= 400:
            raise UpstreamError(f"{url} -> HTTP {r.status_code}")
        data = r.json()
    except UpstreamError:
        raise
    except Exception as e:
        raise UpstreamError(f"{url} -> {type(e).__name__}") from e
    if ttl > 0:
        cache_put(k, data, ttl)
    return data


async def post_json(url: str, body: Any, params: Optional[Dict[str, Any]] = None, ttl: int = 0) -> Any:
    k = _key(url + "#POST" + json.dumps(body, sort_keys=True), params)
    if ttl > 0:
        hit = cache_get(k)
        if hit is not None:
            return hit
    try:
        async with client() as c:
            r = await c.post(url, params=params, json=body)
        if r.status_code >= 400:
            raise UpstreamError(f"{url} -> HTTP {r.status_code}")
        data = r.json()
    except UpstreamError:
        raise
    except Exception as e:
        raise UpstreamError(f"{url} -> {type(e).__name__}") from e
    if ttl > 0:
        cache_put(k, data, ttl)
    return data
