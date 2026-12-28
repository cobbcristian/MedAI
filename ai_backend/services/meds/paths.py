"""SQLite locations for the meds feature (follows the existing *_DB_PATH pattern)."""
from __future__ import annotations

import os

from sqlite_paths import migrate_legacy_cwd_sqlite, resolve_consumer_db_path


def _data_dir() -> str:
    base = os.environ.get("CONSUMER_DB_PATH") or os.environ.get("AUTH_DB_PATH") or ""
    if not base:
        try:
            base = resolve_consumer_db_path()
        except Exception:
            base = ""
    d = os.path.dirname(base) if base else ""
    return d or "."


def _resolved_meds_path(env_var: str, filename: str) -> str:
    configured = (os.environ.get(env_var) or "").strip()
    if configured:
        return configured
    dest = os.path.join(_data_dir(), filename)
    migrate_legacy_cwd_sqlite(filename, dest)
    return dest


def meds_db_path() -> str:
    """Per-user data (insurance cards, claims) + API response cache."""
    return _resolved_meds_path("MEDS_DB_PATH", "meds.db")


def meds_ref_db_path() -> str:
    """Read-only public reference data built by scripts/meds_etl.py (CMS Part D + ACA)."""
    return _resolved_meds_path("MEDS_REF_DB_PATH", "meds_ref.db")
