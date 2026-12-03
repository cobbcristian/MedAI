"""JWT auth with SQLite (local) or PostgreSQL (Railway/production)."""
import os
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any

def _use_pg() -> bool:
    return os.environ.get("DATABASE_URL", "").startswith("postgresql")


def _get_conn():
    if _use_pg():
        import psycopg2
        conn = psycopg2.connect(os.environ["DATABASE_URL"])
        return conn
    import sqlite3
    db_path = os.environ.get("AUTH_DB_PATH", "auth.db")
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
        conn.commit()
    finally:
        conn.close()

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
    from jose import jwt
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
    from jose import jwt
    try:
        return jwt.decode(token, get_jwt_secret(), algorithms=["HS256"])
    except Exception:
        return None

def _row_to_user(row) -> Dict:
    if _use_pg():
        return {"id": str(row[0]), "email": row[1], "name": row[3], "role": row[4]}
    return {"id": row["id"], "email": row["email"], "name": row["name"], "role": row["role"]}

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
        if pg:
            cur = conn.cursor()
            cur.execute(
                "INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (%s, %s, %s, %s, %s, %s)",
                (uid, email.lower(), _hash_password(password), name, role, datetime.now(timezone.utc).isoformat())
            )
            conn.commit()
            cur.execute("SELECT id, email, password_hash, name, role FROM users WHERE id = %s", (uid,))
            row = cur.fetchone()
        else:
            conn.execute(
                "INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (uid, email.lower(), _hash_password(password), name, role, datetime.now(timezone.utc).isoformat())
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
            cur.execute("SELECT id, email, password_hash, name, role FROM users WHERE email = %s", (email.lower(),))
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
            cur.execute("SELECT id, email, password_hash, name, role FROM users WHERE id = %s", (payload["sub"],))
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
