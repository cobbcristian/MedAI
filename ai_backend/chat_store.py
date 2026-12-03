"""Persistent chat storage - SQLite or PostgreSQL."""
import os
import json
from datetime import datetime
from typing import List, Dict, Any

_USE_PG = os.environ.get("DATABASE_URL", "").startswith("postgresql")

def _get_conn():
    if _USE_PG:
        import psycopg2
        return psycopg2.connect(os.environ["DATABASE_URL"])
    import sqlite3
    return sqlite3.connect(os.environ.get("CHAT_DB_PATH", "chat.db"))

def _init():
    conn = _get_conn()
    try:
        if _USE_PG:
            conn.cursor().execute("""
                CREATE TABLE IF NOT EXISTS chat_messages (
                    id SERIAL PRIMARY KEY,
                    room_id VARCHAR(64) NOT NULL,
                    sender VARCHAR(64) NOT NULL,
                    text TEXT NOT NULL,
                    data TEXT,
                    created_at TIMESTAMPTZ DEFAULT NOW()
                )
            """)
        else:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS chat_messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    room_id TEXT NOT NULL,
                    sender TEXT NOT NULL,
                    text TEXT NOT NULL,
                    data TEXT,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP
                )
            """)
        conn.commit()
    finally:
        conn.close()

def get_messages(room_id: str, limit: int = 100) -> List[Dict]:
    _init()
    conn = _get_conn()
    try:
        cur = conn.cursor() if _USE_PG else conn
        cur.execute(
            "SELECT room_id, sender, text, data, created_at FROM chat_messages WHERE room_id = %s ORDER BY id DESC LIMIT %s" if _USE_PG else
            "SELECT room_id, sender, text, data, created_at FROM chat_messages WHERE room_id = ? ORDER BY id DESC LIMIT ?",
            (room_id, limit)
        )
        rows = cur.fetchall()
        out = []
        for r in reversed(rows):
            data = json.loads(r[3]) if r[3] else {}
            out.append({
                "sender": r[1],
                "text": r[2],
                "timestamp": r[4].isoformat() if hasattr(r[4], "isoformat") else str(r[4]),
                **data
            })
        return out
    finally:
        conn.close()

def add_message(room_id: str, sender: str, text: str, extra: Dict = None) -> Dict:
    _init()
    conn = _get_conn()
    try:
        cur = conn.cursor() if _USE_PG else conn
        data = json.dumps(extra or {})
        cur.execute(
            "INSERT INTO chat_messages (room_id, sender, text, data) VALUES (%s, %s, %s, %s)" if _USE_PG else
            "INSERT INTO chat_messages (room_id, sender, text, data) VALUES (?, ?, ?, ?)",
            (room_id, sender, text, data)
        )
        conn.commit()
        return {"sender": sender, "text": text, "timestamp": datetime.utcnow().isoformat(), **(extra or {})}
    finally:
        conn.close()


def delete_user_messages(user_id: str) -> int:
    """Remove chat messages for rooms owned by user_id during account deletion."""
    if not user_id:
        return 0
    _init()
    conn = _get_conn()
    try:
        cur = conn.cursor()
        pattern_prefix = f"user_{user_id}%"
        pattern_part = f"user_%_{user_id}%"
        if _USE_PG:
            cur.execute(
                "DELETE FROM chat_messages WHERE room_id LIKE %s OR room_id LIKE %s",
                (pattern_prefix, pattern_part),
            )
        else:
            cur.execute(
                "DELETE FROM chat_messages WHERE room_id LIKE ? OR room_id LIKE ?",
                (pattern_prefix, pattern_part),
            )
        deleted = cur.rowcount or 0
        conn.commit()
        return deleted
    finally:
        conn.close()
