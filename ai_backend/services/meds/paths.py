"""SQLite locations for the meds feature (follows the existing *_DB_PATH pattern)."""
from __future__ import annotations

import logging
import os

from sqlite_paths import migrate_legacy_cwd_sqlite, resolve_consumer_db_path

logger = logging.getLogger("medai")


def _data_dir() -> str:
    base = os.environ.get("CONSUMER_DB_PATH") or os.environ.get("AUTH_DB_PATH") or ""
    if not base:
        # Let fail-closed consumer migration errors propagate. Swallowing them
        # would send meds writes to the working-directory database.
        base = resolve_consumer_db_path()
    d = os.path.dirname(base) if base else ""
    return d or "."


def _resolved_meds_path(env_var: str, filename: str) -> str:
    configured = (os.environ.get(env_var) or "").strip()
    if configured:
        return configured
    dest = os.path.join(_data_dir(), filename)
    if os.path.isfile(dest):
        return dest
    try:
        migrate_legacy_cwd_sqlite(filename, dest)
    except OSError as exc:
        if os.path.isfile(dest):
            logger.warning("Meds database %s already exists; ignoring migration error (%s)", dest, exc)
            return dest
        dest_abs = os.path.abspath(dest)
        legacy_abs = os.path.abspath(filename)
        if dest_abs == legacy_abs:
            return filename
        logger.warning("Could not migrate %s to %s (%s); refusing cwd fallback", filename, dest, exc)
        raise
    return dest


def meds_db_path() -> str:
    """Per-user data (insurance cards, claims) + API response cache."""
    return _resolved_meds_path("MEDS_DB_PATH", "meds.db")


def meds_ref_db_path() -> str:
    """Read-only public reference data built by scripts/meds_etl.py (CMS Part D + ACA)."""
    return _resolved_meds_path("MEDS_REF_DB_PATH", "meds_ref.db")
