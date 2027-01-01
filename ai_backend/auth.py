"""JWT auth with SQLite (local) or PostgreSQL (Railway/production)."""
import os
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any

import jwt

from sqlite_paths import resolve_auth_db_path

def _use_pg() -> bool:
    return os.environ.get("DATABASE_URL", "").startswith("postgresql")


def _get_conn():
    if _use_pg():
        import psycopg2
        conn = psycopg2.connect(os.environ["DATABASE_URL"])
        return conn
    import sqlite3
    db_path = resolve_auth_db_path()
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    return conn


def _init_db():
    conn = _get_conn()
    try:
        if _use_pg():
            conn.cursor().execute("""
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    email TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    name TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'patient',
                    created_at TEXT NOT NULL
                )
            """)
        else:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    email TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    name TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'patient',
                    created_at TEXT NOT NULL
                )
            """)
        _ensure_user_columns(conn)
        conn.commit()
    finally:
        conn.close()


def _column_names(conn) -> set:
    if _use_pg():
        cur = conn.cursor()
        cur.execute(
            "SELECT column_name FROM information_schema.columns WHERE table_name = %s",
            ("users",),
        )
        return {row[0] for row in cur.fetchall()}
    rows = conn.execute("PRAGMA table_info(users)").fetchall()
    return {row["name"] if hasattr(row, "keys") else row[1] for row in rows}


def _ensure_user_columns(conn) -> None:
    """Add email-verification columns without rewriting existing accounts.

    Existing rows start unverified for caregiver invites. Sign-in still works.
    New registrations set email_verified to 0 until the address is confirmed.
    Demo accounts are marked verified after seeding.
    """
    existing = _column_names(conn)
    statements = []
    if "email_verified" not in existing:
        statements.append("ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0")
    if "email_verification_token" not in existing:
        statements.append("ALTER TABLE users ADD COLUMN email_verification_token TEXT")
    if "email_verification_expiry" not in existing:
        statements.append("ALTER TABLE users ADD COLUMN email_verification_expiry TEXT")
    for statement in statements:
        if _use_pg():
            conn.cursor().execute(statement)
        else:
            conn.execute(statement)

def _hash_password(password: str) -> str:
    import bcrypt
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")

def _verify_password(plain: str, hashed: str) -> bool:
    import bcrypt
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False

_INSECURE_DEFAULTS = frozenset({"", "dev-secret-change-in-production", "changeme", "secret"})


def get_jwt_secret() -> str:
    """Return JWT signing secret. Fails closed in production if unset or default."""
    secret = (os.environ.get("JWT_SECRET") or "").strip()
    if secret.lower() in _INSECURE_DEFAULTS or len(secret) < 16:
        if is_dev_environment():
            return secret or "dev-only-insecure-secret-for-local-tests"
        raise RuntimeError(
            "JWT_SECRET must be set to a strong secret (>=16 chars) in production."
        )
    return secret


def validate_security_config() -> None:
    """Validate required security environment settings at startup."""
    get_jwt_secret()


def _create_tokens(user_id: str, email: str, role: str) -> Dict[str, str]:
    secret = get_jwt_secret()
    now = datetime.now(timezone.utc)
    access = jwt.encode(
        {"sub": user_id, "email": email, "role": role, "exp": now + timedelta(hours=1), "type": "access"},
        secret, algorithm="HS256"
    )
    refresh = jwt.encode(
        {"sub": user_id, "exp": now + timedelta(days=7), "type": "refresh"},
        secret, algorithm="HS256"
    )
    return {"accessToken": access, "refreshToken": refresh}

def _decode_token(token: str) -> Optional[Dict]:
    try:
        return jwt.decode(token, get_jwt_secret(), algorithms=["HS256"])
    except Exception:
        return None

def _verified_flag(row) -> bool:
    if row is None:
        return False
    if _use_pg():
        if len(row) > 5:
            return bool(row[5])
        return False
    if hasattr(row, "keys") and "email_verified" in row.keys():
        return bool(row["email_verified"])
    return False


def _row_to_user(row) -> Dict:
    if _use_pg():
        return {
            "id": str(row[0]),
            "email": row[1],
            "name": row[3],
            "role": row[4],
            "emailVerified": _verified_flag(row),
        }
    return {
        "id": row["id"],
        "email": row["email"],
        "name": row["name"],
        "role": row["role"],
        "emailVerified": _verified_flag(row),
    }

def _get_password_hash(row):
    return row[2] if _use_pg() else row["password_hash"]

def is_dev_environment() -> bool:
    """True only when MEDAI_ENV is explicitly dev/development/local/test.

    Defaults to production-safe behaviour: no demo accounts are seeded unless
    the operator opts in.
    """
    return os.environ.get("MEDAI_ENV", "production").strip().lower() in ("dev", "development", "local", "test")


def register_user(email: str, password: str, name: str, role: str = "patient") -> Optional[Dict[str, Any]]:
    """Public self-service registration. The role is ALWAYS forced to 'patient'.

    Privileged roles (doctor/admin) can only be created through
    ``_create_user`` by trusted server-side code (dev seeding, admin tooling).
    """
    return _create_user(email, password, name, "patient")


def _create_user(email: str, password: str, name: str, role: str = "patient") -> Optional[Dict[str, Any]]:
    _init_db()
    conn = _get_conn()
    try:
        uid = str(uuid.uuid4())
        pg = _use_pg()
        verified = 1 if role != "patient" else 0
        token = None if verified else str(uuid.uuid4())
        expiry = None if verified else (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
        created = datetime.now(timezone.utc).isoformat()
        if pg:
            cur = conn.cursor()
            cur.execute(
                """
                INSERT INTO users (
                    id, email, password_hash, name, role, created_at,
                    email_verified, email_verification_token, email_verification_expiry
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (uid, email.lower(), _hash_password(password), name, role, created, verified, token, expiry),
            )
            conn.commit()
            cur.execute(
                "SELECT id, email, password_hash, name, role, email_verified FROM users WHERE id = %s",
                (uid,),
            )
            row = cur.fetchone()
        else:
            conn.execute(
                """
                INSERT INTO users (
                    id, email, password_hash, name, role, created_at,
                    email_verified, email_verification_token, email_verification_expiry
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (uid, email.lower(), _hash_password(password), name, role, created, verified, token, expiry),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
        if not row:
            return None
        tokens = _create_tokens(uid, email, role)
        return {
            "user": _row_to_user(row),
            "accessToken": tokens["accessToken"],
            "refreshToken": tokens["refreshToken"]
        }
    except Exception as e:
        err = str(e).lower()
        if "unique" in err or "duplicate" in err or "integrity" in err:
            return None
        raise
    finally:
        conn.close()

def login_user(email: str, password: str) -> Optional[Dict[str, Any]]:
    _init_db()
    conn = _get_conn()
    try:
        pg = _use_pg()
        if pg:
            cur = conn.cursor()
            cur.execute(
                "SELECT id, email, password_hash, name, role, email_verified FROM users WHERE email = %s",
                (email.lower(),),
            )
            row = cur.fetchone()
        else:
            row = conn.execute("SELECT * FROM users WHERE email = ?", (email.lower(),)).fetchone()
        if not row or not _verify_password(password, _get_password_hash(row)):
            return None
        tokens = _create_tokens(row[0] if pg else row["id"], row[1] if pg else row["email"], row[4] if pg else row["role"])
        return {
            "user": _row_to_user(row),
            "accessToken": tokens["accessToken"],
            "refreshToken": tokens["refreshToken"]
        }
    finally:
        conn.close()

def get_user_by_token(access_token: str) -> Optional[Dict]:
    payload = _decode_token(access_token)
    if not payload or payload.get("type") != "access":
        return None
    _init_db()
    conn = _get_conn()
    try:
        if _use_pg():
            cur = conn.cursor()
            cur.execute(
                "SELECT id, email, password_hash, name, role, email_verified FROM users WHERE id = %s",
                (payload["sub"],),
            )
            row = cur.fetchone()
        else:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (payload["sub"],)).fetchone()
        if not row:
            return None
        return {"user": _row_to_user(row)}
    finally:
        conn.close()

def refresh_tokens(refresh_token: str) -> Optional[Dict[str, str]]:
    payload = _decode_token(refresh_token)
    if not payload or payload.get("type") != "refresh":
        return None
    _init_db()
    conn = _get_conn()
    try:
        pg = _use_pg()
        if pg:
            cur = conn.cursor()
            cur.execute("SELECT id, email, role FROM users WHERE id = %s", (payload["sub"],))
            row = cur.fetchone()
        else:
            row = conn.execute("SELECT id, email, role FROM users WHERE id = ?", (payload["sub"],)).fetchone()
        if not row:
            return None
        uid = row[0] if pg else row["id"]
        email = row[1] if pg else row["email"]
        role = row[2] if pg else row["role"]
        tokens = _create_tokens(uid, email, role)
        return {"accessToken": tokens["accessToken"], "refreshToken": tokens["refreshToken"]}
    finally:
        conn.close()


def verify_user_password(user_id: str, password: str) -> bool:
    _init_db()
    conn = _get_conn()
    try:
        pg = _use_pg()
        if pg:
            cur = conn.cursor()
            cur.execute("SELECT password_hash FROM users WHERE id = %s", (user_id,))
            row = cur.fetchone()
            return bool(row and _verify_password(password, row[0]))
        row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user_id,)).fetchone()
        return bool(row and _verify_password(password, row["password_hash"]))
    finally:
        conn.close()


def delete_user_account(user_id: str) -> bool:
    """Permanently delete a user account row. Returns True if deleted."""
    _init_db()
    conn = _get_conn()
    try:
        if _use_pg():
            cur = conn.cursor()
            cur.execute("DELETE FROM users WHERE id = %s", (user_id,))
            deleted = cur.rowcount > 0
            conn.commit()
            return deleted
        cur = conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()

def seed_demo_users():
    """Create demo users if they don't exist. Dev/test only: no-op in production."""
    if not is_dev_environment():
        return
    _init_db()
    for email, pw, name, role in [
        ("patient@medai.com", "demo123", "Demo Patient", "patient"),
        ("doctor@medai.com", "demo123", "Demo Doctor", "doctor"),
        ("admin@medai.com", "demo123", "Demo Admin", "admin"),
    ]:
        _create_user(email, pw, name, role)
        mark_email_verified_by_email(email)


def get_user_by_email(email: str) -> Optional[Dict[str, Any]]:
    _init_db()
    conn = _get_conn()
    try:
        if _use_pg():
            cur = conn.cursor()
            cur.execute(
                "SELECT id, email, password_hash, name, role, email_verified FROM users WHERE email = %s",
                (email.lower(),),
            )
            row = cur.fetchone()
        else:
            row = conn.execute("SELECT * FROM users WHERE email = ?", (email.lower(),)).fetchone()
        return _row_to_user(row) if row else None
    finally:
        conn.close()


def get_user_record(user_id: str) -> Optional[Dict[str, Any]]:
    _init_db()
    conn = _get_conn()
    try:
        if _use_pg():
            cur = conn.cursor()
            cur.execute(
                "SELECT id, email, password_hash, name, role, email_verified FROM users WHERE id = %s",
                (user_id,),
            )
            row = cur.fetchone()
        else:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return _row_to_user(row) if row else None
    finally:
        conn.close()


def is_email_verified(user_id: Optional[str]) -> bool:
    if not user_id:
        return False
    record = get_user_record(user_id)
    return bool(record and record.get("emailVerified"))


def get_verification_token(user_id: str) -> Optional[str]:
    _init_db()
    conn = _get_conn()
    try:
        if _use_pg():
            cur = conn.cursor()
            cur.execute("SELECT email_verification_token FROM users WHERE id = %s", (user_id,))
            row = cur.fetchone()
            return row[0] if row else None
        row = conn.execute("SELECT email_verification_token FROM users WHERE id = ?", (user_id,)).fetchone()
        return row["email_verification_token"] if row else None
    finally:
        conn.close()


def mark_email_verified_by_email(email: str) -> None:
    _init_db()
    conn = _get_conn()
    try:
        if _use_pg():
            cur = conn.cursor()
            cur.execute(
                """
                UPDATE users
                SET email_verified = 1, email_verification_token = NULL, email_verification_expiry = NULL
                WHERE email = %s
                """,
                (email.lower(),),
            )
        else:
            conn.execute(
                """
                UPDATE users
                SET email_verified = 1, email_verification_token = NULL, email_verification_expiry = NULL
                WHERE email = ?
                """,
                (email.lower(),),
            )
        conn.commit()
    finally:
        conn.close()


def verify_email_token(token: str, expected_user_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
    if not token or not str(token).strip():
        return None
    _init_db()
    conn = _get_conn()
    try:
        if _use_pg():
            cur = conn.cursor()
            cur.execute(
                """
                SELECT id, email, password_hash, name, role, email_verified, email_verification_expiry
                FROM users WHERE email_verification_token = %s
                """,
                (token.strip(),),
            )
            row = cur.fetchone()
            expiry = row[6] if row else None
        else:
            row = conn.execute("SELECT * FROM users WHERE email_verification_token = ?", (token.strip(),)).fetchone()
            expiry = row["email_verification_expiry"] if row else None
        if not row:
            return None
        user_id = row[0] if _use_pg() else row["id"]
        # The mailbox click alone must not upgrade an account whose password
        # and session still belong to whoever registered the address.
        if expected_user_id is not None and str(user_id) != str(expected_user_id):
            return None
        if expiry:
            try:
                expires = datetime.fromisoformat(str(expiry).replace("Z", "+00:00"))
                if expires.tzinfo is None:
                    expires = expires.replace(tzinfo=timezone.utc)
                if expires < datetime.now(timezone.utc):
                    return None
            except Exception:
                return None
        if _use_pg():
            cur = conn.cursor()
            cur.execute(
                """
                UPDATE users
                SET email_verified = 1, email_verification_token = NULL, email_verification_expiry = NULL
                WHERE id = %s
                """,
                (user_id,),
            )
        else:
            conn.execute(
                """
                UPDATE users
                SET email_verified = 1, email_verification_token = NULL, email_verification_expiry = NULL
                WHERE id = ?
                """,
                (user_id,),
            )
        conn.commit()
        return get_user_record(user_id)
    finally:
        conn.close()


def issue_verification_token(user_id: str) -> Optional[str]:
    _init_db()
    token = str(uuid.uuid4())
    expiry = (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
    conn = _get_conn()
    try:
        if _use_pg():
            cur = conn.cursor()
            cur.execute(
                """
                UPDATE users
                SET email_verified = 0, email_verification_token = %s, email_verification_expiry = %s
                WHERE id = %s
                """,
                (token, expiry, user_id),
            )
        else:
            conn.execute(
                """
                UPDATE users
                SET email_verified = 0, email_verification_token = ?, email_verification_expiry = ?
                WHERE id = ?
                """,
                (token, expiry, user_id),
            )
        conn.commit()
        return token
    finally:
        conn.close()
