"""Resolve SQLite file locations with an Azure-persistent default.

Azure App Service persists `/home`. The process working directory is often
`/home/site/wwwroot` (code deploy) or `/app` (container), and relative files
such as `auth.db` can disappear on restart or redeploy.

AUTH_DB_PATH / CONSUMER_DB_PATH still win when set. This module never changes
production environment variables.
"""
from __future__ import annotations

import logging
import os
import shutil
import tempfile
from contextlib import contextmanager
from typing import Iterator, Optional

logger = logging.getLogger("medai")

AZURE_DEFAULT_DATA_DIR = "/home/site/medai_data"
SQLITE_SIDECARS = ("-wal", "-shm", "-journal")

try:
    import fcntl
except ImportError:  # pragma: no cover - Windows local fallback
    fcntl = None  # type: ignore[assignment]


def is_azure_app_service() -> bool:
    return bool(os.environ.get("WEBSITE_SITE_NAME") or os.environ.get("WEBSITE_INSTANCE_ID"))


def azure_data_dir() -> str:
    return (os.environ.get("MEDAI_DATA_DIR") or AZURE_DEFAULT_DATA_DIR).rstrip("/")


def _home_is_persistent_mount() -> bool:
    home = os.environ.get("HOME") or ""
    return os.path.isdir("/home") and os.access("/home", os.W_OK) and (
        home.startswith("/home") or is_azure_app_service()
    )


def _ensure_parent(path: str) -> None:
    parent = os.path.dirname(os.path.abspath(path))
    if parent:
        os.makedirs(parent, exist_ok=True)


@contextmanager
def _destination_lock(dest: str) -> Iterator[None]:
    """Serialize first-boot copies so workers cannot publish a partial database."""
    lock_path = f"{os.path.abspath(dest)}.migrate.lock"
    _ensure_parent(lock_path)
    lock_file = open(lock_path, "a+", encoding="utf-8")
    try:
        if fcntl is not None:
            fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX)
        yield
    finally:
        if fcntl is not None:
            fcntl.flock(lock_file.fileno(), fcntl.LOCK_UN)
        lock_file.close()


def _atomic_copy(source: str, dest: str) -> None:
    directory = os.path.dirname(os.path.abspath(dest)) or "."
    fd, tmp_path = tempfile.mkstemp(prefix=".migrate-", suffix=".tmp", dir=directory)
    os.close(fd)
    try:
        shutil.copy2(source, tmp_path)
        os.replace(tmp_path, dest)
    except Exception:
        try:
            os.remove(tmp_path)
        except OSError:
            pass
        raise


def _clear_sidecars(dest: str) -> None:
    for suffix in SQLITE_SIDECARS:
        sidecar = f"{dest}{suffix}"
        try:
            os.remove(sidecar)
        except FileNotFoundError:
            pass


def _copy_sidecars(source: str, dest: str) -> None:
    for suffix in SQLITE_SIDECARS:
        sidecar_src = f"{source}{suffix}"
        sidecar_dst = f"{dest}{suffix}"
        if os.path.isfile(sidecar_src):
            _atomic_copy(sidecar_src, sidecar_dst)


def _copy_if_needed(source: str, dest: str) -> None:
    if not source or not dest:
        return
    src = os.path.abspath(source)
    dst = os.path.abspath(dest)
    if src == dst or os.path.isfile(dst) or not os.path.isfile(src):
        return
    _ensure_parent(dst)
    with _destination_lock(dst):
        if os.path.isfile(dst) or not os.path.isfile(src):
            return
        # Destination is not live yet. Drop leftover sidecars from a crashed copy
        # so a retry cannot pair a new main file with a stale WAL or journal.
        _clear_sidecars(dst)
        _copy_sidecars(src, dst)
        _atomic_copy(src, dst)
        logger.info("Copied SQLite database from %s to persistent path %s", src, dst)


def migrate_legacy_cwd_sqlite(filename: str, dest: str) -> None:
    """Copy a cwd SQLite file onto dest when dest is missing."""
    _copy_if_needed(os.path.abspath(filename), dest)


def resolve_sqlite_path(env_var: str, default_filename: str, legacy_cwd_name: Optional[str] = None) -> str:
    """Return a SQLite path, preferring explicit env vars and Azure /home storage."""
    configured = (os.environ.get(env_var) or "").strip()
    if configured:
        _ensure_parent(configured)
        return configured

    legacy_name = legacy_cwd_name or default_filename
    legacy_path = os.path.abspath(legacy_name)

    if is_azure_app_service() and _home_is_persistent_mount():
        persistent = os.path.join(azure_data_dir(), default_filename)
        try:
            _ensure_parent(persistent)
            if not os.path.isfile(persistent):
                _copy_if_needed(legacy_path, persistent)
            return persistent
        except OSError as exc:
            if os.path.isfile(persistent):
                logger.warning(
                    "Persistent SQLite path %s already exists; ignoring migration error (%s)",
                    persistent,
                    exc,
                )
                return persistent
            try:
                _ensure_parent(persistent)
                if not os.path.isfile(persistent):
                    _copy_if_needed(legacy_path, persistent)
                return persistent
            except OSError:
                if os.path.isfile(persistent):
                    return persistent
            persistent_dir = os.path.dirname(persistent) or "."
            if os.path.isdir(persistent_dir) and os.access(persistent_dir, os.W_OK):
                logger.warning(
                    "Could not finish SQLite migration to %s (%s); refusing cwd fallback",
                    persistent,
                    exc,
                )
                raise
            logger.warning(
                "Could not use persistent SQLite path %s (%s); falling back to %s",
                persistent,
                exc,
                legacy_path,
            )
            return legacy_name

    return default_filename


def resolve_auth_db_path() -> str:
    return resolve_sqlite_path("AUTH_DB_PATH", "auth.db")


def resolve_consumer_db_path() -> str:
    configured = (os.environ.get("CONSUMER_DB_PATH") or "").strip()
    if configured:
        _ensure_parent(configured)
        return configured
    auth_configured = (os.environ.get("AUTH_DB_PATH") or "").strip()
    if auth_configured:
        return auth_configured
    return resolve_sqlite_path("CONSUMER_DB_PATH", "consumer.db")
