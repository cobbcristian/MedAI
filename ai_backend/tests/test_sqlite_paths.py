from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from services.meds.paths import meds_db_path, meds_ref_db_path
import sqlite_paths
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
    (tmp_path / "auth.db-wal").write_bytes(b"legacy-wal")
    persistent_dir = tmp_path / "persist"
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_INSTANCE_ID", "instance-1")
    monkeypatch.setenv("MEDAI_DATA_DIR", str(persistent_dir))
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)

    resolved = resolve_sqlite_path("AUTH_DB_PATH", "auth.db")
    assert resolved == str(persistent_dir / "auth.db")
    assert Path(resolved).read_bytes() == b"legacy-sqlite"
    assert (persistent_dir / "auth.db-wal").read_bytes() == b"legacy-wal"
    assert legacy.is_file()


def test_azure_falls_back_when_persistent_dir_is_not_writable(tmp_path, monkeypatch):
    persistent_dir = tmp_path / "readonly"
    persistent_dir.mkdir()
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_SITE_NAME", "medai-fl-api")
    monkeypatch.setenv("MEDAI_DATA_DIR", str(persistent_dir))
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)
    monkeypatch.setattr("sqlite_paths.os.access", lambda path, mode: False)

    def boom(_path):
        raise OSError("read-only")

    monkeypatch.setattr("sqlite_paths._ensure_parent", boom)
    assert resolve_auth_db_path() == "auth.db"


def test_consumer_path_uses_persistent_consumer_db_on_azure_when_unset(tmp_path, monkeypatch):
    persistent_dir = tmp_path / "persist"
    monkeypatch.delenv("CONSUMER_DB_PATH", raising=False)
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_SITE_NAME", "medai-fl-api")
    monkeypatch.setenv("MEDAI_DATA_DIR", str(persistent_dir))
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)
    assert resolve_consumer_db_path() == str(persistent_dir / "consumer.db")


def test_consumer_path_follows_auth_db_path_when_set(tmp_path, monkeypatch):
    auth_db = tmp_path / "shared" / "auth.db"
    monkeypatch.delenv("CONSUMER_DB_PATH", raising=False)
    monkeypatch.setenv("AUTH_DB_PATH", str(auth_db))
    monkeypatch.setenv("WEBSITE_SITE_NAME", "medai-fl-api")
    assert resolve_consumer_db_path() == str(auth_db)


def test_azure_copies_legacy_consumer_db(tmp_path, monkeypatch):
    legacy = tmp_path / "consumer.db"
    legacy.write_bytes(b"legacy-consumer")
    persistent_dir = tmp_path / "persist"
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("CONSUMER_DB_PATH", raising=False)
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_SITE_NAME", "medai-fl-api")
    monkeypatch.setenv("MEDAI_DATA_DIR", str(persistent_dir))
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)

    resolved = resolve_consumer_db_path()
    assert resolved == str(persistent_dir / "consumer.db")
    assert Path(resolved).read_bytes() == b"legacy-consumer"
    assert legacy.is_file()


def test_azure_copies_legacy_meds_databases(tmp_path, monkeypatch):
    (tmp_path / "meds.db").write_bytes(b"legacy-meds")
    (tmp_path / "meds_ref.db").write_bytes(b"legacy-ref")
    persistent_dir = tmp_path / "persist"
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("MEDS_DB_PATH", raising=False)
    monkeypatch.delenv("MEDS_REF_DB_PATH", raising=False)
    monkeypatch.delenv("CONSUMER_DB_PATH", raising=False)
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_SITE_NAME", "medai-fl-api")
    monkeypatch.setenv("MEDAI_DATA_DIR", str(persistent_dir))
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)

    assert meds_db_path() == str(persistent_dir / "meds.db")
    assert meds_ref_db_path() == str(persistent_dir / "meds_ref.db")
    assert (persistent_dir / "meds.db").read_bytes() == b"legacy-meds"
    assert (persistent_dir / "meds_ref.db").read_bytes() == b"legacy-ref"


def test_concurrent_legacy_copy_publishes_one_complete_file(tmp_path, monkeypatch):
    legacy = tmp_path / "auth.db"
    payload = b"complete-legacy-sqlite-bytes"
    legacy.write_bytes(payload)
    persistent_dir = tmp_path / "persist"
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_INSTANCE_ID", "instance-1")
    monkeypatch.setenv("MEDAI_DATA_DIR", str(persistent_dir))
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: resolve_sqlite_path("AUTH_DB_PATH", "auth.db"), range(16)))

    dest = persistent_dir / "auth.db"
    assert set(results) == {str(dest)}
    assert dest.read_bytes() == payload
    leftovers = [path.name for path in persistent_dir.iterdir() if path.name.endswith(".tmp")]
    assert leftovers == []


def test_existing_persistent_db_is_used_even_if_migration_lock_fails(tmp_path, monkeypatch):
    legacy = tmp_path / "auth.db"
    legacy.write_bytes(b"stale-cwd")
    persistent_dir = tmp_path / "persist"
    persistent_dir.mkdir()
    dest = persistent_dir / "auth.db"
    dest.write_bytes(b"already-migrated")
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_SITE_NAME", "medai-fl-api")
    monkeypatch.setenv("MEDAI_DATA_DIR", str(persistent_dir))
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)

    def boom(_dest):
        raise OSError("lock failed")

    monkeypatch.setattr("sqlite_paths._destination_lock", boom)
    assert resolve_auth_db_path() == str(dest)
    assert dest.read_bytes() == b"already-migrated"


def test_sidecar_copy_failure_does_not_publish_main_db(tmp_path, monkeypatch):
    legacy = tmp_path / "auth.db"
    legacy.write_bytes(b"legacy-sqlite")
    (tmp_path / "auth.db-wal").write_bytes(b"legacy-wal")
    persistent_dir = tmp_path / "persist"
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_INSTANCE_ID", "instance-1")
    monkeypatch.setenv("MEDAI_DATA_DIR", str(persistent_dir))
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)

    real_copy = sqlite_paths._atomic_copy

    def fail_wal(source, dest):
        if str(source).endswith("-wal"):
            raise OSError("wal copy failed")
        return real_copy(source, dest)

    monkeypatch.setattr("sqlite_paths._atomic_copy", fail_wal)
    try:
        resolve_auth_db_path()
        raised = False
    except OSError:
        raised = True
    assert raised
    assert not (persistent_dir / "auth.db").exists()


def test_meds_path_returns_migrated_db_if_later_lock_fails(tmp_path, monkeypatch):
    (tmp_path / "meds.db").write_bytes(b"legacy-meds")
    persistent_dir = tmp_path / "persist"
    persistent_dir.mkdir()
    dest = persistent_dir / "meds.db"
    dest.write_bytes(b"migrated-meds")
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("MEDS_DB_PATH", raising=False)
    monkeypatch.delenv("CONSUMER_DB_PATH", raising=False)
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_SITE_NAME", "medai-fl-api")
    monkeypatch.setenv("MEDAI_DATA_DIR", str(persistent_dir))
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)

    def boom(_dest):
        raise OSError("lock failed")

    monkeypatch.setattr("sqlite_paths._destination_lock", boom)
    assert meds_db_path() == str(dest)
    assert dest.read_bytes() == b"migrated-meds"


def test_retry_clears_stale_destination_sidecars(tmp_path, monkeypatch):
    legacy = tmp_path / "auth.db"
    legacy.write_bytes(b"fresh-main")
    persistent_dir = tmp_path / "persist"
    persistent_dir.mkdir()
    stale_wal = persistent_dir / "auth.db-wal"
    stale_wal.write_bytes(b"stale-wal")
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_INSTANCE_ID", "instance-1")
    monkeypatch.setenv("MEDAI_DATA_DIR", str(persistent_dir))
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)

    resolved = resolve_auth_db_path()
    assert resolved == str(persistent_dir / "auth.db")
    assert Path(resolved).read_bytes() == b"fresh-main"
    assert not stale_wal.exists()


def test_meds_migration_error_does_not_fall_back_to_cwd(tmp_path, monkeypatch):
    (tmp_path / "meds.db").write_bytes(b"legacy-meds")
    persistent_dir = tmp_path / "persist"
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("MEDS_DB_PATH", raising=False)
    monkeypatch.delenv("CONSUMER_DB_PATH", raising=False)
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_SITE_NAME", "medai-fl-api")
    monkeypatch.setenv("MEDAI_DATA_DIR", str(persistent_dir))
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)

    def boom(_filename, _dest):
        raise OSError("copy failed")

    monkeypatch.setattr("services.meds.paths.migrate_legacy_cwd_sqlite", boom)
    try:
        meds_db_path()
        raised = False
    except OSError:
        raised = True
    assert raised
    assert not (persistent_dir / "meds.db").exists()


def test_meds_path_fails_closed_when_consumer_migration_fails(tmp_path, monkeypatch):
    (tmp_path / "consumer.db").write_bytes(b"legacy-consumer")
    (tmp_path / "meds.db").write_bytes(b"legacy-meds")
    persistent_dir = tmp_path / "persist"
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("MEDS_DB_PATH", raising=False)
    monkeypatch.delenv("CONSUMER_DB_PATH", raising=False)
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_SITE_NAME", "medai-fl-api")
    monkeypatch.setenv("MEDAI_DATA_DIR", str(persistent_dir))
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)

    def boom(_source, _dest):
        raise OSError("consumer copy failed")

    monkeypatch.setattr("sqlite_paths._copy_if_needed", boom)
    try:
        meds_db_path()
        raised = False
    except OSError:
        raised = True
    assert raised
    assert (tmp_path / "meds.db").read_bytes() == b"legacy-meds"
    assert not (persistent_dir / "meds.db").exists()


def test_existing_persistent_meds_db_survives_consumer_migration_failure(tmp_path, monkeypatch):
    persistent_dir = tmp_path / "persist"
    persistent_dir.mkdir()
    dest = persistent_dir / "meds.db"
    dest.write_bytes(b"migrated-meds")
    ref_dest = persistent_dir / "meds_ref.db"
    ref_dest.write_bytes(b"uploaded-ref")
    (tmp_path / "consumer.db").write_bytes(b"legacy-consumer")
    (tmp_path / "meds.db").write_bytes(b"legacy-meds")
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("MEDS_DB_PATH", raising=False)
    monkeypatch.delenv("MEDS_REF_DB_PATH", raising=False)
    monkeypatch.delenv("CONSUMER_DB_PATH", raising=False)
    monkeypatch.delenv("AUTH_DB_PATH", raising=False)
    monkeypatch.setenv("WEBSITE_SITE_NAME", "medai-fl-api")
    monkeypatch.setenv("MEDAI_DATA_DIR", str(persistent_dir))
    monkeypatch.setattr("sqlite_paths._home_is_persistent_mount", lambda: True)

    def boom():
        raise OSError("consumer copy failed")

    monkeypatch.setattr("services.meds.paths.resolve_consumer_db_path", boom)
    assert meds_db_path() == str(dest)
    assert dest.read_bytes() == b"migrated-meds"
    assert meds_ref_db_path() == str(ref_dest)
    assert ref_dest.read_bytes() == b"uploaded-ref"
