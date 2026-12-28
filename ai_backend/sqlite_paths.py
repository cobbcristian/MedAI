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
from typing import Optional

logger = logging.getLogger("medai")

AZURE_DEFAULT_DATA_DIR = "/home/site/medai_data"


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


def _copy_if_needed(source: str, dest: str) -> None:
    if not source or not dest:
        return
    src = os.path.abspath(source)
    dst = os.path.abspath(dest)
    if src == dst or not os.path.isfile(src) or os.path.isfile(dst):
        return
    _ensure_parent(dst)
    shutil.copy2(src, dst)
    logger.info("Copied SQLite database from %s to persistent path %s", src, dst)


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
            _copy_if_needed(legacy_path, persistent)
            return persistent
        except OSError as exc:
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
    if is_azure_app_service() and _home_is_persistent_mount():
        return resolve_sqlite_path("CONSUMER_DB_PATH", "auth.db", legacy_cwd_name="auth.db")
    return "consumer.db"
