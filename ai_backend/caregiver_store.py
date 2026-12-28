"""Caregiver coordination storage.

Uses PostgreSQL when DATABASE_URL starts with postgresql, otherwise the same
SQLite file as auth so profile rows can join to users. Schema init is
idempotent: CREATE TABLE IF NOT EXISTS plus additive ALTERs.
"""
from __future__ import annotations

import os
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

from sqlite_paths import resolve_auth_db_path


def _use_pg() -> bool:
    return os.environ.get("DATABASE_URL", "").startswith("postgresql")


def _get_conn():
    if _use_pg():
        import psycopg2

        return psycopg2.connect(os.environ["DATABASE_URL"])
    import sqlite3

    db_path = resolve_auth_db_path()
    conn = sqlite3.connect(db_path, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def _now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _sql(sql: str) -> str:
    return sql.replace("?", "%s") if _use_pg() else sql


def _execute(conn, sql: str, params: Sequence[Any] = ()):
    cur = conn.cursor()
    cur.execute(_sql(sql), tuple(params))
    return cur


def _fetchone(conn, sql: str, params: Sequence[Any] = ()) -> Optional[Dict[str, Any]]:
    cur = _execute(conn, sql, params)
    row = cur.fetchone()
    return _row_to_dict(cur, row)


def _fetchall(conn, sql: str, params: Sequence[Any] = ()) -> List[Dict[str, Any]]:
    cur = _execute(conn, sql, params)
    return [_row_to_dict(cur, row) for row in cur.fetchall() if row is not None]


def _row_to_dict(cur, row) -> Optional[Dict[str, Any]]:
    if row is None:
        return None
    if isinstance(row, dict):
        return dict(row)
    if hasattr(row, "keys"):
        return {key: row[key] for key in row.keys()}
    columns = [desc[0] for desc in (cur.description or [])]
    return {columns[i]: row[i] for i in range(len(columns))}


def _new_id() -> str:
    return str(uuid.uuid4())


def init_caregiver_schema() -> None:
    """Create caregiver tables and indexes if they are missing. Safe to rerun."""
    conn = _get_conn()
    try:
        statements = [
            """
            CREATE TABLE IF NOT EXISTS care_profiles (
                id TEXT PRIMARY KEY,
                owner_user_id TEXT NOT NULL,
                self_owner_id TEXT,
                kind TEXT NOT NULL,
                display_name TEXT NOT NULL,
                relationship TEXT,
                date_of_birth TEXT,
                notes TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS profile_memberships (
                id TEXT PRIMARY KEY,
                profile_id TEXT NOT NULL,
                user_id TEXT,
                invite_email TEXT NOT NULL,
                role TEXT NOT NULL,
                status TEXT NOT NULL,
                invite_token TEXT UNIQUE,
                invited_by_user_id TEXT,
                created_at TEXT NOT NULL,
                accepted_at TEXT,
                revoked_at TEXT
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS medication_source_documents (
                id TEXT PRIMARY KEY,
                profile_id TEXT NOT NULL,
                uploaded_by_user_id TEXT NOT NULL,
                original_filename TEXT NOT NULL,
                content_type TEXT,
                storage_path TEXT NOT NULL,
                extracted_text TEXT,
                parse_note TEXT,
                created_at TEXT NOT NULL
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS profile_medications (
                id TEXT PRIMARY KEY,
                profile_id TEXT NOT NULL,
                name TEXT NOT NULL,
                normalized_name TEXT NOT NULL,
                dosage TEXT,
                timing TEXT,
                prescriber TEXT,
                source TEXT NOT NULL,
                source_document_id TEXT,
                status TEXT NOT NULL,
                review_status TEXT NOT NULL,
                replaced_by_id TEXT,
                notes TEXT,
                created_by_user_id TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS medication_review_flags (
                id TEXT PRIMARY KEY,
                profile_id TEXT NOT NULL,
                kind TEXT NOT NULL,
                left_medication_id TEXT NOT NULL,
                right_medication_id TEXT NOT NULL,
                summary TEXT NOT NULL,
                status TEXT NOT NULL,
                resolution_note TEXT,
                resolved_by_user_id TEXT,
                created_at TEXT NOT NULL,
                resolved_at TEXT
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS care_visits (
                id TEXT PRIMARY KEY,
                profile_id TEXT NOT NULL,
                title TEXT NOT NULL,
                provider_name TEXT,
                location TEXT,
                scheduled_at TEXT NOT NULL,
                duration_minutes INTEGER,
                reason TEXT,
                questions_to_ask TEXT,
                notes TEXT,
                status TEXT NOT NULL,
                created_by_user_id TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS family_updates (
                id TEXT PRIMARY KEY,
                profile_id TEXT NOT NULL,
                visit_id TEXT,
                title TEXT NOT NULL,
                body TEXT NOT NULL,
                created_by_user_id TEXT,
                created_at TEXT NOT NULL
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS family_update_share_links (
                id TEXT PRIMARY KEY,
                profile_id TEXT NOT NULL,
                update_id TEXT NOT NULL,
                token TEXT NOT NULL UNIQUE,
                created_by_user_id TEXT,
                expires_at TEXT,
                revoked_at TEXT,
                created_at TEXT NOT NULL
            )
            """,
        ]
        for statement in statements:
            _execute(conn, statement)
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_care_profiles_owner ON care_profiles (owner_user_id)")
        _execute(conn, "CREATE UNIQUE INDEX IF NOT EXISTS uk_care_profiles_self_owner ON care_profiles (self_owner_id)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_memberships_profile ON profile_memberships (profile_id)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_memberships_user ON profile_memberships (user_id)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_memberships_email ON profile_memberships (invite_email)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_med_docs_profile ON medication_source_documents (profile_id)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_profile_meds_profile ON profile_medications (profile_id)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_med_flags_profile ON medication_review_flags (profile_id, status)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_care_visits_profile ON care_visits (profile_id, scheduled_at)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_family_updates_profile ON family_updates (profile_id)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_share_links_token ON family_update_share_links (token)")
        conn.commit()
    finally:
        conn.close()


def with_connection(work):
    init_caregiver_schema()
    conn = _get_conn()
    try:
        result = work(conn)
        conn.commit()
        return result
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def lock_user(conn, user_id: str) -> None:
    if _use_pg():
        _execute(conn, "SELECT id FROM users WHERE id = ? FOR UPDATE", (user_id,))
        return
    # SQLite starts a deferred transaction on first write. Take a reserved lock
    # before reading so two first loads cannot both insert a self profile.
    try:
        conn.isolation_level = None
        conn.execute("BEGIN IMMEDIATE")
    except Exception:
        pass
    _execute(conn, "SELECT id FROM users WHERE id = ?", (user_id,))


def find_self_profile(conn, user_id: str) -> Optional[Dict[str, Any]]:
    row = _fetchone(
        conn,
        "SELECT * FROM care_profiles WHERE self_owner_id = ? OR (owner_user_id = ? AND kind = 'SELF') LIMIT 1",
        (user_id, user_id),
    )
    return row


def insert_profile(conn, payload: Dict[str, Any]) -> Dict[str, Any]:
    now = _now()
    profile_id = payload.get("id") or _new_id()
    _execute(
        conn,
        """
        INSERT INTO care_profiles (
            id, owner_user_id, self_owner_id, kind, display_name, relationship,
            date_of_birth, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            profile_id,
            payload["owner_user_id"],
            payload.get("self_owner_id"),
            payload["kind"],
            payload["display_name"],
            payload.get("relationship"),
            payload.get("date_of_birth"),
            payload.get("notes"),
            now,
            now,
        ),
    )
    return get_profile(conn, profile_id)


def get_profile(conn, profile_id: str) -> Optional[Dict[str, Any]]:
    return _fetchone(conn, "SELECT * FROM care_profiles WHERE id = ?", (profile_id,))


def list_owned_profiles(conn, user_id: str) -> List[Dict[str, Any]]:
    return _fetchall(conn, "SELECT * FROM care_profiles WHERE owner_user_id = ?", (user_id,))


def list_memberships_for_user(conn, user_id: str) -> List[Dict[str, Any]]:
    return _fetchall(conn, "SELECT * FROM profile_memberships WHERE user_id = ?", (user_id,))


def list_pending_invites_by_inviter(conn, profile_id: str, user_id: str) -> List[Dict[str, Any]]:
    return _fetchall(
        conn,
        """
        SELECT * FROM profile_memberships
        WHERE profile_id = ? AND invited_by_user_id = ? AND status = 'PENDING'
        """,
        (profile_id, user_id),
    )


def delete_profile_cascade(conn, profile_id: str) -> List[str]:
    documents = list_documents(conn, profile_id)
    paths = [row.get("storage_path") for row in documents if row.get("storage_path")]
    _execute(conn, "DELETE FROM family_update_share_links WHERE profile_id = ?", (profile_id,))
    _execute(conn, "DELETE FROM family_updates WHERE profile_id = ?", (profile_id,))
    _execute(conn, "DELETE FROM care_visits WHERE profile_id = ?", (profile_id,))
    _execute(conn, "DELETE FROM medication_review_flags WHERE profile_id = ?", (profile_id,))
    _execute(conn, "DELETE FROM profile_medications WHERE profile_id = ?", (profile_id,))
    _execute(conn, "DELETE FROM medication_source_documents WHERE profile_id = ?", (profile_id,))
    _execute(conn, "DELETE FROM profile_memberships WHERE profile_id = ?", (profile_id,))
    _execute(conn, "DELETE FROM care_profiles WHERE id = ?", (profile_id,))
    return paths


def insert_membership(conn, payload: Dict[str, Any]) -> Dict[str, Any]:
    membership_id = payload.get("id") or _new_id()
    _execute(
        conn,
        """
        INSERT INTO profile_memberships (
            id, profile_id, user_id, invite_email, role, status, invite_token,
            invited_by_user_id, created_at, accepted_at, revoked_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            membership_id,
            payload["profile_id"],
            payload.get("user_id"),
            payload["invite_email"],
            payload["role"],
            payload["status"],
            payload.get("invite_token"),
            payload.get("invited_by_user_id"),
            payload.get("created_at") or _now(),
            payload.get("accepted_at"),
            payload.get("revoked_at"),
        ),
    )
    return get_membership(conn, membership_id)


def get_membership(conn, membership_id: str) -> Optional[Dict[str, Any]]:
    return _fetchone(conn, "SELECT * FROM profile_memberships WHERE id = ?", (membership_id,))


def get_membership_by_token(conn, token: str) -> Optional[Dict[str, Any]]:
    return _fetchone(conn, "SELECT * FROM profile_memberships WHERE invite_token = ?", (token,))


def list_memberships_for_profile(conn, profile_id: str) -> List[Dict[str, Any]]:
    return _fetchall(
        conn,
        "SELECT * FROM profile_memberships WHERE profile_id = ? ORDER BY created_at ASC",
        (profile_id,),
    )


def list_active_memberships_for_user(conn, user_id: str) -> List[Dict[str, Any]]:
    return _fetchall(
        conn,
        "SELECT * FROM profile_memberships WHERE user_id = ? AND status = 'ACTIVE'",
        (user_id,),
    )


def list_active_memberships(conn, profile_id: str, user_id: str) -> List[Dict[str, Any]]:
    return _fetchall(
        conn,
        "SELECT * FROM profile_memberships WHERE profile_id = ? AND user_id = ? AND status = 'ACTIVE'",
        (profile_id, user_id),
    )


def list_pending_or_active_by_email(conn, profile_id: str, email: str) -> List[Dict[str, Any]]:
    return _fetchall(
        conn,
        """
        SELECT * FROM profile_memberships
        WHERE profile_id = ? AND lower(invite_email) = lower(?) AND status IN ('PENDING', 'ACTIVE')
        """,
        (profile_id, email),
    )


def list_pending_invites_for_email(conn, email: str) -> List[Dict[str, Any]]:
    return _fetchall(
        conn,
        "SELECT * FROM profile_memberships WHERE lower(invite_email) = lower(?) AND status = 'PENDING'",
        (email,),
    )


def update_membership(conn, membership_id: str, fields: Dict[str, Any]) -> Dict[str, Any]:
    assignments = ", ".join(f"{key} = ?" for key in fields)
    _execute(conn, f"UPDATE profile_memberships SET {assignments} WHERE id = ?", (*fields.values(), membership_id))
    return get_membership(conn, membership_id)


def insert_document(conn, payload: Dict[str, Any]) -> Dict[str, Any]:
    document_id = payload.get("id") or _new_id()
    _execute(
        conn,
        """
        INSERT INTO medication_source_documents (
            id, profile_id, uploaded_by_user_id, original_filename, content_type,
            storage_path, extracted_text, parse_note, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            document_id,
            payload["profile_id"],
            payload["uploaded_by_user_id"],
            payload["original_filename"],
            payload.get("content_type"),
            payload["storage_path"],
            payload.get("extracted_text"),
            payload.get("parse_note"),
            _now(),
        ),
    )
    return get_document(conn, document_id)


def get_document(conn, document_id: str) -> Optional[Dict[str, Any]]:
    return _fetchone(conn, "SELECT * FROM medication_source_documents WHERE id = ?", (document_id,))


def list_documents(conn, profile_id: str) -> List[Dict[str, Any]]:
    return _fetchall(
        conn,
        "SELECT * FROM medication_source_documents WHERE profile_id = ? ORDER BY created_at DESC",
        (profile_id,),
    )


def insert_medication(conn, payload: Dict[str, Any]) -> Dict[str, Any]:
    now = _now()
    medication_id = payload.get("id") or _new_id()
    _execute(
        conn,
        """
        INSERT INTO profile_medications (
            id, profile_id, name, normalized_name, dosage, timing, prescriber, source,
            source_document_id, status, review_status, replaced_by_id, notes,
            created_by_user_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            medication_id,
            payload["profile_id"],
            payload["name"],
            payload["normalized_name"],
            payload.get("dosage"),
            payload.get("timing"),
            payload.get("prescriber"),
            payload["source"],
            payload.get("source_document_id"),
            payload.get("status") or "ACTIVE",
            payload.get("review_status") or "CONFIRMED",
            payload.get("replaced_by_id"),
            payload.get("notes"),
            payload.get("created_by_user_id"),
            now,
            now,
        ),
    )
    return get_medication(conn, medication_id)


def get_medication(conn, medication_id: str) -> Optional[Dict[str, Any]]:
    return _fetchone(conn, "SELECT * FROM profile_medications WHERE id = ?", (medication_id,))


def list_medications(conn, profile_id: str) -> List[Dict[str, Any]]:
    return _fetchall(
        conn,
        "SELECT * FROM profile_medications WHERE profile_id = ? ORDER BY name ASC",
        (profile_id,),
    )


def list_active_medications(conn, profile_id: str) -> List[Dict[str, Any]]:
    return _fetchall(
        conn,
        "SELECT * FROM profile_medications WHERE profile_id = ? AND status = 'ACTIVE'",
        (profile_id,),
    )


def update_medication(conn, medication_id: str, fields: Dict[str, Any]) -> Dict[str, Any]:
    fields = dict(fields)
    fields["updated_at"] = _now()
    assignments = ", ".join(f"{key} = ?" for key in fields)
    _execute(conn, f"UPDATE profile_medications SET {assignments} WHERE id = ?", (*fields.values(), medication_id))
    return get_medication(conn, medication_id)


def insert_flag(conn, payload: Dict[str, Any]) -> Dict[str, Any]:
    flag_id = payload.get("id") or _new_id()
    _execute(
        conn,
        """
        INSERT INTO medication_review_flags (
            id, profile_id, kind, left_medication_id, right_medication_id, summary,
            status, resolution_note, resolved_by_user_id, created_at, resolved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            flag_id,
            payload["profile_id"],
            payload["kind"],
            payload["left_medication_id"],
            payload["right_medication_id"],
            payload["summary"],
            payload.get("status") or "OPEN",
            payload.get("resolution_note"),
            payload.get("resolved_by_user_id"),
            _now(),
            payload.get("resolved_at"),
        ),
    )
    return get_flag(conn, flag_id)


def get_flag(conn, flag_id: str) -> Optional[Dict[str, Any]]:
    return _fetchone(conn, "SELECT * FROM medication_review_flags WHERE id = ?", (flag_id,))


def list_flags(conn, profile_id: str, status: Optional[str] = None) -> List[Dict[str, Any]]:
    if status:
        return _fetchall(
            conn,
            "SELECT * FROM medication_review_flags WHERE profile_id = ? AND status = ? ORDER BY created_at DESC",
            (profile_id, status),
        )
    return _fetchall(
        conn,
        "SELECT * FROM medication_review_flags WHERE profile_id = ? ORDER BY created_at DESC",
        (profile_id,),
    )


def flag_exists(conn, profile_id: str, kind: str, left_id: str, right_id: str, statuses: Iterable[str]) -> bool:
    placeholders = ", ".join("?" for _ in statuses)
    row = _fetchone(
        conn,
        f"""
        SELECT id FROM medication_review_flags
        WHERE profile_id = ? AND kind = ? AND left_medication_id = ? AND right_medication_id = ?
          AND status IN ({placeholders})
        LIMIT 1
        """,
        (profile_id, kind, left_id, right_id, *tuple(statuses)),
    )
    return row is not None


def update_flag(conn, flag_id: str, fields: Dict[str, Any]) -> Dict[str, Any]:
    assignments = ", ".join(f"{key} = ?" for key in fields)
    _execute(conn, f"UPDATE medication_review_flags SET {assignments} WHERE id = ?", (*fields.values(), flag_id))
    return get_flag(conn, flag_id)


def insert_visit(conn, payload: Dict[str, Any]) -> Dict[str, Any]:
    now = _now()
    visit_id = payload.get("id") or _new_id()
    _execute(
        conn,
        """
        INSERT INTO care_visits (
            id, profile_id, title, provider_name, location, scheduled_at, duration_minutes,
            reason, questions_to_ask, notes, status, created_by_user_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            visit_id,
            payload["profile_id"],
            payload["title"],
            payload.get("provider_name"),
            payload.get("location"),
            payload["scheduled_at"],
            payload.get("duration_minutes"),
            payload.get("reason"),
            payload.get("questions_to_ask"),
            payload.get("notes"),
            payload.get("status") or "SCHEDULED",
            payload.get("created_by_user_id"),
            now,
            now,
        ),
    )
    return get_visit(conn, visit_id)


def get_visit(conn, visit_id: str) -> Optional[Dict[str, Any]]:
    return _fetchone(conn, "SELECT * FROM care_visits WHERE id = ?", (visit_id,))


def list_visits(conn, profile_id: str) -> List[Dict[str, Any]]:
    return _fetchall(
        conn,
        "SELECT * FROM care_visits WHERE profile_id = ? ORDER BY scheduled_at ASC",
        (profile_id,),
    )


def update_visit(conn, visit_id: str, fields: Dict[str, Any]) -> Dict[str, Any]:
    fields = dict(fields)
    fields["updated_at"] = _now()
    assignments = ", ".join(f"{key} = ?" for key in fields)
    _execute(conn, f"UPDATE care_visits SET {assignments} WHERE id = ?", (*fields.values(), visit_id))
    return get_visit(conn, visit_id)


def insert_update(conn, payload: Dict[str, Any]) -> Dict[str, Any]:
    update_id = payload.get("id") or _new_id()
    _execute(
        conn,
        """
        INSERT INTO family_updates (id, profile_id, visit_id, title, body, created_by_user_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            update_id,
            payload["profile_id"],
            payload.get("visit_id"),
            payload["title"],
            payload["body"],
            payload.get("created_by_user_id"),
            _now(),
        ),
    )
    return get_update(conn, update_id)


def get_update(conn, update_id: str) -> Optional[Dict[str, Any]]:
    return _fetchone(conn, "SELECT * FROM family_updates WHERE id = ?", (update_id,))


def list_updates(conn, profile_id: str) -> List[Dict[str, Any]]:
    return _fetchall(
        conn,
        "SELECT * FROM family_updates WHERE profile_id = ? ORDER BY created_at DESC",
        (profile_id,),
    )


def insert_share_link(conn, payload: Dict[str, Any]) -> Dict[str, Any]:
    link_id = payload.get("id") or _new_id()
    expires = payload.get("expires_at") or (datetime.now(timezone.utc) + timedelta(days=30)).replace(microsecond=0).isoformat()
    _execute(
        conn,
        """
        INSERT INTO family_update_share_links (
            id, profile_id, update_id, token, created_by_user_id, expires_at, revoked_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            link_id,
            payload["profile_id"],
            payload["update_id"],
            payload["token"],
            payload.get("created_by_user_id"),
            expires,
            payload.get("revoked_at"),
            _now(),
        ),
    )
    return get_share_link(conn, link_id)


def get_share_link(conn, link_id: str) -> Optional[Dict[str, Any]]:
    return _fetchone(conn, "SELECT * FROM family_update_share_links WHERE id = ?", (link_id,))


def get_share_link_by_token(conn, token: str) -> Optional[Dict[str, Any]]:
    return _fetchone(conn, "SELECT * FROM family_update_share_links WHERE token = ?", (token,))


def list_share_links_for_update(conn, update_id: str) -> List[Dict[str, Any]]:
    return _fetchall(
        conn,
        "SELECT * FROM family_update_share_links WHERE update_id = ? ORDER BY created_at DESC",
        (update_id,),
    )


def list_active_share_links_for_creator(conn, profile_id: str, user_id: str) -> List[Dict[str, Any]]:
    return _fetchall(
        conn,
        """
        SELECT * FROM family_update_share_links
        WHERE profile_id = ? AND created_by_user_id = ? AND revoked_at IS NULL
        """,
        (profile_id, user_id),
    )


def update_share_link(conn, link_id: str, fields: Dict[str, Any]) -> Dict[str, Any]:
    assignments = ", ".join(f"{key} = ?" for key in fields)
    _execute(conn, f"UPDATE family_update_share_links SET {assignments} WHERE id = ?", (*fields.values(), link_id))
    return get_share_link(conn, link_id)


def share_link_is_active(link: Optional[Dict[str, Any]], now: Optional[datetime] = None) -> bool:
    if not link or link.get("revoked_at"):
        return False
    expires = link.get("expires_at")
    if not expires:
        return True
    current = now or datetime.now(timezone.utc)
    try:
        expiry = datetime.fromisoformat(str(expires).replace("Z", "+00:00"))
        if expiry.tzinfo is None:
            expiry = expiry.replace(tzinfo=timezone.utc)
        return expiry > current
    except Exception:
        return False
