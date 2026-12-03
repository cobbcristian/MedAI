"""Consumer health data storage (push tokens, HealthKit metrics, lab summaries).

Uses PostgreSQL when DATABASE_URL starts with postgresql, otherwise SQLite.
"""
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional


def _use_pg() -> bool:
    return os.environ.get("DATABASE_URL", "").startswith("postgresql")


def _get_conn():
    if _use_pg():
        import psycopg2
        return psycopg2.connect(os.environ["DATABASE_URL"])
    import sqlite3
    db_path = (
        os.environ.get("CONSUMER_DB_PATH")
        or os.environ.get("AUTH_DB_PATH")
        or "consumer.db"
    )
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    return conn


def _init() -> None:
    conn = _get_conn()
    try:
        if _use_pg():
            cur = conn.cursor()
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS push_tokens (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    expo_push_token TEXT NOT NULL,
                    platform TEXT NOT NULL DEFAULT 'ios',
                    device_name TEXT,
                    lab_alerts_enabled INTEGER NOT NULL DEFAULT 1,
                    updated_at TEXT NOT NULL,
                    UNIQUE (user_id, expo_push_token)
                )
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS notification_preferences (
                    user_id TEXT PRIMARY KEY,
                    lab_alerts_enabled INTEGER NOT NULL DEFAULT 1,
                    updated_at TEXT NOT NULL
                )
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS healthkit_metrics (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    recorded_date TEXT NOT NULL,
                    steps INTEGER,
                    heart_rate_avg DOUBLE PRECISION,
                    heart_rate_resting DOUBLE PRECISION,
                    sleep_hours DOUBLE PRECISION,
                    source TEXT NOT NULL DEFAULT 'apple_healthkit',
                    synced_at TEXT NOT NULL,
                    UNIQUE (user_id, recorded_date)
                )
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS lab_results (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    panel_name TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'ready',
                    collected_at TEXT,
                    reviewed_at TEXT,
                    clinician_name TEXT,
                    summary_note TEXT,
                    biomarkers_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS health_context (
                    user_id TEXT PRIMARY KEY,
                    context_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
        else:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS push_tokens (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    expo_push_token TEXT NOT NULL,
                    platform TEXT NOT NULL DEFAULT 'ios',
                    device_name TEXT,
                    lab_alerts_enabled INTEGER NOT NULL DEFAULT 1,
                    updated_at TEXT NOT NULL,
                    UNIQUE (user_id, expo_push_token)
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS notification_preferences (
                    user_id TEXT PRIMARY KEY,
                    lab_alerts_enabled INTEGER NOT NULL DEFAULT 1,
                    updated_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS healthkit_metrics (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    recorded_date TEXT NOT NULL,
                    steps INTEGER,
                    heart_rate_avg REAL,
                    heart_rate_resting REAL,
                    sleep_hours REAL,
                    source TEXT NOT NULL DEFAULT 'apple_healthkit',
                    synced_at TEXT NOT NULL,
                    UNIQUE (user_id, recorded_date)
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS lab_results (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    panel_name TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'ready',
                    collected_at TEXT,
                    reviewed_at TEXT,
                    clinician_name TEXT,
                    summary_note TEXT,
                    biomarkers_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS health_context (
                    user_id TEXT PRIMARY KEY,
                    context_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
        conn.commit()
    finally:
        conn.close()


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def upsert_push_token(
    user_id: str,
    expo_push_token: str,
    platform: str = "ios",
    device_name: Optional[str] = None,
    lab_alerts_enabled: bool = True,
) -> Dict[str, Any]:
    _init()
    now = _now_iso()
    enabled_int = 1 if lab_alerts_enabled else 0
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        tid = str(uuid.uuid4())
        if pg:
            cur.execute(
                """
                INSERT INTO push_tokens (id, user_id, expo_push_token, platform, device_name, lab_alerts_enabled, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (user_id, expo_push_token) DO UPDATE SET
                    platform = EXCLUDED.platform,
                    device_name = EXCLUDED.device_name,
                    lab_alerts_enabled = EXCLUDED.lab_alerts_enabled,
                    updated_at = EXCLUDED.updated_at
                """,
                (tid, user_id, expo_push_token, platform, device_name, enabled_int, now),
            )
            cur.execute(
                """
                INSERT INTO notification_preferences (user_id, lab_alerts_enabled, updated_at)
                VALUES (%s, %s, %s)
                ON CONFLICT (user_id) DO UPDATE SET
                    lab_alerts_enabled = EXCLUDED.lab_alerts_enabled,
                    updated_at = EXCLUDED.updated_at
                """,
                (user_id, enabled_int, now),
            )
        else:
            cur.execute(
                """
                INSERT INTO push_tokens (id, user_id, expo_push_token, platform, device_name, lab_alerts_enabled, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (user_id, expo_push_token) DO UPDATE SET
                    platform = excluded.platform,
                    device_name = excluded.device_name,
                    lab_alerts_enabled = excluded.lab_alerts_enabled,
                    updated_at = excluded.updated_at
                """,
                (tid, user_id, expo_push_token, platform, device_name, enabled_int, now),
            )
            cur.execute(
                """
                INSERT INTO notification_preferences (user_id, lab_alerts_enabled, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT (user_id) DO UPDATE SET
                    lab_alerts_enabled = excluded.lab_alerts_enabled,
                    updated_at = excluded.updated_at
                """,
                (user_id, enabled_int, now),
            )
        conn.commit()
        return {
            "user_id": user_id,
            "expo_push_token": expo_push_token,
            "platform": platform,
            "device_name": device_name,
            "lab_alerts_enabled": bool(enabled_int),
            "updated_at": now,
        }
    finally:
        conn.close()


def remove_push_token(user_id: str, expo_push_token: Optional[str] = None) -> int:
    _init()
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        if expo_push_token:
            q = "DELETE FROM push_tokens WHERE user_id = %s AND expo_push_token = %s" if pg else "DELETE FROM push_tokens WHERE user_id = ? AND expo_push_token = ?"
            cur.execute(q, (user_id, expo_push_token))
        else:
            q = "DELETE FROM push_tokens WHERE user_id = %s" if pg else "DELETE FROM push_tokens WHERE user_id = ?"
            cur.execute(q, (user_id,))
        deleted = cur.rowcount or 0
        conn.commit()
        return deleted
    finally:
        conn.close()


def list_user_push_tokens(user_id: str) -> List[Dict[str, Any]]:
    _init()
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        q = (
            "SELECT expo_push_token, platform, device_name, lab_alerts_enabled, updated_at FROM push_tokens WHERE user_id = %s"
            if pg
            else "SELECT expo_push_token, platform, device_name, lab_alerts_enabled, updated_at FROM push_tokens WHERE user_id = ?"
        )
        cur.execute(q, (user_id,))
        rows = cur.fetchall()
        return [
            {
                "expo_push_token": r[0],
                "platform": r[1],
                "device_name": r[2],
                "lab_alerts_enabled": bool(r[3]),
                "updated_at": r[4],
            }
            for r in rows
        ]
    finally:
        conn.close()


def get_notification_prefs(user_id: str) -> Dict[str, Any]:
    _init()
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        q = (
            "SELECT lab_alerts_enabled, updated_at FROM notification_preferences WHERE user_id = %s"
            if pg
            else "SELECT lab_alerts_enabled, updated_at FROM notification_preferences WHERE user_id = ?"
        )
        cur.execute(q, (user_id,))
        row = cur.fetchone()
        tokens = list_user_push_tokens(user_id)
        if not row:
            return {
                "lab_alerts_enabled": True,
                "registered_devices": len(tokens),
                "updated_at": None,
            }
        return {
            "lab_alerts_enabled": bool(row[0]),
            "registered_devices": len(tokens),
            "updated_at": row[1],
        }
    finally:
        conn.close()


def set_notification_prefs(user_id: str, lab_alerts_enabled: bool) -> Dict[str, Any]:
    _init()
    now = _now_iso()
    enabled_int = 1 if lab_alerts_enabled else 0
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        if pg:
            cur.execute(
                """
                INSERT INTO notification_preferences (user_id, lab_alerts_enabled, updated_at)
                VALUES (%s, %s, %s)
                ON CONFLICT (user_id) DO UPDATE SET
                    lab_alerts_enabled = EXCLUDED.lab_alerts_enabled,
                    updated_at = EXCLUDED.updated_at
                """,
                (user_id, enabled_int, now),
            )
            cur.execute(
                "UPDATE push_tokens SET lab_alerts_enabled = %s, updated_at = %s WHERE user_id = %s",
                (enabled_int, now, user_id),
            )
        else:
            cur.execute(
                """
                INSERT INTO notification_preferences (user_id, lab_alerts_enabled, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT (user_id) DO UPDATE SET
                    lab_alerts_enabled = excluded.lab_alerts_enabled,
                    updated_at = excluded.updated_at
                """,
                (user_id, enabled_int, now),
            )
            cur.execute(
                "UPDATE push_tokens SET lab_alerts_enabled = ?, updated_at = ? WHERE user_id = ?",
                (enabled_int, now, user_id),
            )
        conn.commit()
        return get_notification_prefs(user_id)
    finally:
        conn.close()


def upsert_healthkit_metric(
    user_id: str,
    recorded_date: str,
    steps: Optional[int] = None,
    heart_rate_avg: Optional[float] = None,
    heart_rate_resting: Optional[float] = None,
    sleep_hours: Optional[float] = None,
    source: str = "apple_healthkit",
) -> Dict[str, Any]:
    _init()
    now = _now_iso()
    mid = str(uuid.uuid4())
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        if pg:
            cur.execute(
                """
                INSERT INTO healthkit_metrics (
                    id, user_id, recorded_date, steps, heart_rate_avg, heart_rate_resting, sleep_hours, source, synced_at
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (user_id, recorded_date) DO UPDATE SET
                    steps = COALESCE(EXCLUDED.steps, healthkit_metrics.steps),
                    heart_rate_avg = COALESCE(EXCLUDED.heart_rate_avg, healthkit_metrics.heart_rate_avg),
                    heart_rate_resting = COALESCE(EXCLUDED.heart_rate_resting, healthkit_metrics.heart_rate_resting),
                    sleep_hours = COALESCE(EXCLUDED.sleep_hours, healthkit_metrics.sleep_hours),
                    source = EXCLUDED.source,
                    synced_at = EXCLUDED.synced_at
                """,
                (mid, user_id, recorded_date, steps, heart_rate_avg, heart_rate_resting, sleep_hours, source, now),
            )
        else:
            cur.execute(
                """
                INSERT INTO healthkit_metrics (
                    id, user_id, recorded_date, steps, heart_rate_avg, heart_rate_resting, sleep_hours, source, synced_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (user_id, recorded_date) DO UPDATE SET
                    steps = COALESCE(excluded.steps, healthkit_metrics.steps),
                    heart_rate_avg = COALESCE(excluded.heart_rate_avg, healthkit_metrics.heart_rate_avg),
                    heart_rate_resting = COALESCE(excluded.heart_rate_resting, healthkit_metrics.heart_rate_resting),
                    sleep_hours = COALESCE(excluded.sleep_hours, healthkit_metrics.sleep_hours),
                    source = excluded.source,
                    synced_at = excluded.synced_at
                """,
                (mid, user_id, recorded_date, steps, heart_rate_avg, heart_rate_resting, sleep_hours, source, now),
            )
        conn.commit()
        return {
            "recorded_date": recorded_date,
            "steps": steps,
            "heart_rate_avg": heart_rate_avg,
            "heart_rate_resting": heart_rate_resting,
            "sleep_hours": sleep_hours,
            "source": source,
            "synced_at": now,
        }
    finally:
        conn.close()


def list_healthkit_metrics(user_id: str, limit: int = 14) -> List[Dict[str, Any]]:
    _init()
    cap = max(1, min(limit, 90))
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        q = (
            """
            SELECT recorded_date, steps, heart_rate_avg, heart_rate_resting, sleep_hours, source, synced_at
            FROM healthkit_metrics
            WHERE user_id = %s
            ORDER BY recorded_date DESC
            LIMIT %s
            """
            if pg
            else """
            SELECT recorded_date, steps, heart_rate_avg, heart_rate_resting, sleep_hours, source, synced_at
            FROM healthkit_metrics
            WHERE user_id = ?
            ORDER BY recorded_date DESC
            LIMIT ?
            """
        )
        cur.execute(q, (user_id, cap))
        rows = cur.fetchall()
        return [
            {
                "recorded_date": r[0],
                "steps": r[1],
                "heart_rate_avg": r[2],
                "heart_rate_resting": r[3],
                "sleep_hours": r[4],
                "source": r[5],
                "synced_at": r[6],
            }
            for r in rows
        ]
    finally:
        conn.close()


def create_lab_result(
    user_id: str,
    panel_name: str,
    status: str = "ready",
    collected_at: Optional[str] = None,
    reviewed_at: Optional[str] = None,
    clinician_name: Optional[str] = None,
    summary_note: Optional[str] = None,
    biomarkers: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    _init()
    lid = str(uuid.uuid4())
    now = _now_iso()
    biomarkers_list = biomarkers or []
    biomarkers_json = json.dumps(biomarkers_list)
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        q = (
            """
            INSERT INTO lab_results (
                id, user_id, panel_name, status, collected_at, reviewed_at, clinician_name, summary_note, biomarkers_json, created_at
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """
            if pg
            else """
            INSERT INTO lab_results (
                id, user_id, panel_name, status, collected_at, reviewed_at, clinician_name, summary_note, biomarkers_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """
        )
        cur.execute(
            q,
            (lid, user_id, panel_name, status, collected_at, reviewed_at, clinician_name, summary_note, biomarkers_json, now),
        )
        conn.commit()
        return {
            "id": lid,
            "user_id": user_id,
            "panel_name": panel_name,
            "status": status,
            "collected_at": collected_at,
            "reviewed_at": reviewed_at,
            "clinician_name": clinician_name,
            "summary_note": summary_note,
            "biomarkers": biomarkers_list,
            "created_at": now,
        }
    finally:
        conn.close()


def list_lab_results(user_id: str, limit: int = 50) -> List[Dict[str, Any]]:
    _init()
    cap = max(1, min(limit, 100))
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        q = (
            """
            SELECT id, panel_name, status, collected_at, reviewed_at, clinician_name, summary_note, biomarkers_json, created_at
            FROM lab_results
            WHERE user_id = %s
            ORDER BY created_at DESC
            LIMIT %s
            """
            if pg
            else """
            SELECT id, panel_name, status, collected_at, reviewed_at, clinician_name, summary_note, biomarkers_json, created_at
            FROM lab_results
            WHERE user_id = ?
            ORDER BY created_at DESC
            LIMIT ?
            """
        )
        cur.execute(q, (user_id, cap))
        rows = cur.fetchall()
        out = []
        for r in rows:
            try:
                markers = json.loads(r[7]) if r[7] else []
            except json.JSONDecodeError:
                markers = []
            out.append(
                {
                    "id": r[0],
                    "panel_name": r[1],
                    "status": r[2],
                    "collected_at": r[3],
                    "reviewed_at": r[4],
                    "clinician_name": r[5],
                    "summary_note": r[6],
                    "biomarkers": markers,
                    "created_at": r[8],
                }
            )
        return out
    finally:
        conn.close()


def save_health_context(user_id: str, context_json: str) -> str:
    _init()
    now = _now_iso()
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        if pg:
            cur.execute(
                """
                INSERT INTO health_context (user_id, context_json, updated_at)
                VALUES (%s, %s, %s)
                ON CONFLICT (user_id) DO UPDATE SET
                    context_json = EXCLUDED.context_json,
                    updated_at = EXCLUDED.updated_at
                """,
                (user_id, context_json, now),
            )
        else:
            cur.execute(
                """
                INSERT INTO health_context (user_id, context_json, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT (user_id) DO UPDATE SET
                    context_json = excluded.context_json,
                    updated_at = excluded.updated_at
                """,
                (user_id, context_json, now),
            )
        conn.commit()
        return now
    finally:
        conn.close()


def get_health_context(user_id: str) -> Optional[str]:
    _init()
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        q = "SELECT context_json FROM health_context WHERE user_id = %s" if pg else "SELECT context_json FROM health_context WHERE user_id = ?"
        cur.execute(q, (user_id,))
        row = cur.fetchone()
        return row[0] if row else None
    finally:
        conn.close()


def delete_all_consumer_data(user_id: str) -> Dict[str, int]:
    """Delete all consumer records (push tokens, preferences, HealthKit metrics, labs, health context, orders) for user_id."""
    _init()
    from catalog_store import ensure_catalog

    ensure_catalog()
    conn = _get_conn()
    counts: Dict[str, int] = {}
    try:
        pg = _use_pg()
        cur = conn.cursor()
        item_sql = (
            "DELETE FROM catalog_order_items WHERE order_id IN (SELECT id FROM catalog_orders WHERE user_id = %s)"
            if pg
            else "DELETE FROM catalog_order_items WHERE order_id IN (SELECT id FROM catalog_orders WHERE user_id = ?)"
        )
        cur.execute(item_sql, (user_id,))
        counts["catalog_order_items"] = cur.rowcount or 0
        for table in ("push_tokens", "notification_preferences", "healthkit_metrics", "lab_results", "health_context", "catalog_orders"):
            q = f"DELETE FROM {table} WHERE user_id = %s" if pg else f"DELETE FROM {table} WHERE user_id = ?"
            cur.execute(q, (user_id,))
            counts[table] = cur.rowcount or 0
        conn.commit()
        return counts
    finally:
        conn.close()
