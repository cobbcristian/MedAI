from pathlib import Path

from sqlite_paths import resolve_auth_db_path, resolve_consumer_db_path, resolve_sqlite_path


def test_explicit_auth_db_path_wins(tmp_path, monkeypatch):
    target = tmp_path / "custom" / "auth.db"
    monkeypatch.setenv("AUTH_DB_PATH", str(target))
    monkeypatch.delenv("WEBSITE_SITE_NAME", raising=False)
    monkeypatch.delenv("WEBSITE_INSTANCE_ID", raising=False)
    assert resolve_auth_db_path() == str(target)
    assert target.parent.is_dir()


def test_local_default_stays_relative_auth_db(monkeypatch):
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.delenv("WEBSITE_SITE_NAME", raising=False)
    monkeypatch.delenv("WEBSITE_INSTANCE_ID", raising=False)
    assert resolve_auth_db_path() == "auth.db"


def test_azure_default_uses_persistent_home_dir(tmp_path, monkeypatch):
    persistent_dir = tmp_path / "home" / "site" / "medai_data"
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_SITE_NAME", "medai-fl-api")
    monkeypatch.setenv("HOME", "/home")
    monkeypatch.setenv("MEDAI_DATA_DIR", str(persistent_dir))
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)

    resolved = resolve_auth_db_path()
    assert resolved == str(persistent_dir / "auth.db")
    assert persistent_dir.is_dir()


def test_azure_copies_legacy_cwd_db_to_persistent_path(tmp_path, monkeypatch):
    legacy = tmp_path / "auth.db"
    legacy.write_bytes(b"legacy-sqlite")
    persistent_dir = tmp_path / "persist"
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_INSTANCE_ID", "instance-1")
    monkeypatch.setenv("MEDAI_DATA_DIR", str(persistent_dir))
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)

    resolved = resolve_sqlite_path("AUTH_DB_PATH", "auth.db")
    assert resolved == str(persistent_dir / "auth.db")
    assert Path(resolved).read_bytes() == b"legacy-sqlite"
    assert legacy.is_file()


def test_azure_falls_back_when_persistent_dir_is_not_writable(tmp_path, monkeypatch):
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_SITE_NAME", "medai-fl-api")
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)

    def boom(_path):
        raise OSError("read-only")

    monkeypatch.setattr("sqlite_paths._ensure_parent", boom)
    assert resolve_auth_db_path() == "auth.db"


def test_consumer_path_follows_auth_on_azure_when_unset(tmp_path, monkeypatch):
    persistent_dir = tmp_path / "persist"
    monkeypatch.delenv("CONSUMER_DB_PATH", raising=False)
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_SITE_NAME", "medai-fl-api")
    monkeypatch.setenv("MEDAI_DATA_DIR", str(persistent_dir))
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)
    assert resolve_consumer_db_path() == str(persistent_dir / "auth.db")
