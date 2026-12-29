"""SQLite locations for the meds feature (follows the existing *_DB_PATH pattern)."""
from __future__ import annotations

import logging
import os

from sqlite_paths import (
    azure_data_dir,
    is_azure_app_service,
    migrate_legacy_cwd_sqlite,
    resolve_consumer_db_path,
)

logger = logging.getLogger("medai")


def _writable_persistent_dir() -> str:
    persistent_dir = azure_data_dir()
    if os.path.isdir(persistent_dir) and os.access(persistent_dir, os.W_OK):
        return persistent_dir
    return ""


def _data_dir() -> str:
    base = os.environ.get("CONSUMER_DB_PATH") or os.environ.get("AUTH_DB_PATH") or ""
    if not base:
        try:
            base = resolve_consumer_db_path()
        except OSError as exc:
            # Consumer migration can fail independently of meds files. Stay on
            # the persistent directory so an already migrated meds.db is used,
            # and never fall back to a second cwd database.
            persistent_dir = _writable_persistent_dir() if is_azure_app_service() else ""
            if persistent_dir:
                logger.warning(
                    "Consumer database path failed (%s); using persistent meds directory %s",
                    exc,
                    persistent_dir,
                )
                return persistent_dir
            raise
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
