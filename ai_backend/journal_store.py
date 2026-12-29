"""Medication journal storage (medications, dose/side-effect/weight logs).

Uses PostgreSQL when DATABASE_URL starts with postgresql, otherwise the consumer
SQLite file via sqlite_paths. All queries are parameterized and scoped by user_id.
"""
from __future__ import annotations

import json
import os
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Sequence

from sqlite_paths import resolve_consumer_db_path

MAX_NAME = 120
MAX_TEXT = 500
MAX_SIDE_EFFECTS = 20
ALLOWED_SCHEDULES = {
    "daily",
    "twice_daily",
    "weekly",
    "every_other_day",
    "as_needed",
    "other",
}


def _use_pg() -> bool:
    return os.environ.get("DATABASE_URL", "").startswith("postgresql")


def _get_conn():
    if _use_pg():
        import psycopg2

        return psycopg2.connect(os.environ["DATABASE_URL"])
    import sqlite3

    db_path = resolve_consumer_db_path()
    conn = sqlite3.connect(db_path, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def _sql(sql: str) -> str:
    return sql.replace("?", "%s") if _use_pg() else sql


def _now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _new_id() -> str:
    return str(uuid.uuid4())


def _row_to_dict(cur, row) -> Optional[Dict[str, Any]]:
    if row is None:
        return None
    if isinstance(row, dict):
        return dict(row)
    if hasattr(row, "keys"):
        return {key: row[key] for key in row.keys()}
    columns = [desc[0] for desc in (cur.description or [])]
    return {columns[i]: row[i] for i in range(len(columns))}


def _execute(conn, sql: str, params: Sequence[Any] = ()):
    cur = conn.cursor()
    cur.execute(_sql(sql), tuple(params))
    return cur


def _fetchone(conn, sql: str, params: Sequence[Any] = ()) -> Optional[Dict[str, Any]]:
    cur = _execute(conn, sql, params)
    return _row_to_dict(cur, cur.fetchone())


def _fetchall(conn, sql: str, params: Sequence[Any] = ()) -> List[Dict[str, Any]]:
    cur = _execute(conn, sql, params)
    return [_row_to_dict(cur, row) for row in cur.fetchall() if row is not None]


def init_journal_schema() -> None:
    conn = _get_conn()
    try:
        _execute(
            conn,
            """
            CREATE TABLE IF NOT EXISTS journal_medications (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                name TEXT NOT NULL,
                strength TEXT,
                start_date TEXT,
                schedule TEXT,
                pharmacy TEXT,
                days_supply INTEGER,
                last_fill_date TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """,
        )
        _execute(
            conn,
            """
            CREATE TABLE IF NOT EXISTS journal_entries (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                medication_id TEXT NOT NULL,
                logged_on TEXT NOT NULL,
                dose_taken TEXT,
                strength_differed INTEGER NOT NULL DEFAULT 0,
                expected_strength TEXT,
                received_strength TEXT,
                side_effects TEXT,
                severity INTEGER,
                weight_lbs REAL,
                notes TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """,
        )
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_journal_meds_user ON journal_medications (user_id)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_journal_entries_user ON journal_entries (user_id)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_journal_entries_med ON journal_entries (medication_id)")
        conn.commit()
    finally:
        conn.close()


def _clip(value: Optional[str], limit: int) -> Optional[str]:
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    return text[:limit]


def _parse_date(value: Optional[str]) -> Optional[str]:
    if not value:
        return None
    text = str(value).strip()[:10]
    try:
        date.fromisoformat(text)
    except ValueError:
        return None
    return text


def refill_due_info(last_fill_date: Optional[str], days_supply: Optional[int], today: Optional[date] = None) -> Dict[str, Any]:
    today = today or date.today()
    fill = _parse_date(last_fill_date)
    if not fill or not days_supply or int(days_supply) <= 0:
        return {"refill_due_date": None, "days_until_refill": None, "overdue": False, "label": None}
    due = date.fromisoformat(fill) + timedelta(days=int(days_supply))
    delta = (due - today).days
    if delta < 0:
        label = "overdue"
    elif delta == 0:
        label = "Refill due today"
    else:
        label = f"Refill due in {delta} days"
    return {
        "refill_due_date": due.isoformat(),
        "days_until_refill": delta,
        "overdue": delta < 0,
        "label": label,
    }


def _public_med(row: Dict[str, Any]) -> Dict[str, Any]:
    days = row.get("days_supply")
    try:
        days_int = int(days) if days is not None else None
    except (TypeError, ValueError):
        days_int = None
    refill = refill_due_info(row.get("last_fill_date"), days_int)
    return {
        "id": row["id"],
        "name": row["name"],
        "strength": row.get("strength"),
        "start_date": row.get("start_date"),
        "schedule": row.get("schedule"),
        "pharmacy": row.get("pharmacy"),
        "days_supply": days_int,
        "last_fill_date": row.get("last_fill_date"),
        "created_at": row.get("created_at"),
        "updated_at": row.get("updated_at"),
        **refill,
    }


def _public_entry(row: Dict[str, Any]) -> Dict[str, Any]:
    effects = row.get("side_effects")
    parsed: List[str] = []
    if isinstance(effects, list):
        parsed = [str(x) for x in effects]
    elif isinstance(effects, str) and effects:
        try:
            loaded = json.loads(effects)
            if isinstance(loaded, list):
                parsed = [str(x) for x in loaded]
        except json.JSONDecodeError:
            parsed = [effects]
    severity = row.get("severity")
    try:
        severity_int = int(severity) if severity is not None else None
    except (TypeError, ValueError):
        severity_int = None
    weight = row.get("weight_lbs")
    try:
        weight_val = float(weight) if weight is not None else None
    except (TypeError, ValueError):
        weight_val = None
    return {
        "id": row["id"],
        "medication_id": row["medication_id"],
        "logged_on": row.get("logged_on"),
        "dose_taken": row.get("dose_taken"),
        "strength_differed": bool(row.get("strength_differed")),
        "expected_strength": row.get("expected_strength"),
        "received_strength": row.get("received_strength"),
        "side_effects": parsed,
        "severity": severity_int,
        "weight_lbs": weight_val,
        "notes": row.get("notes"),
        "created_at": row.get("created_at"),
        "updated_at": row.get("updated_at"),
    }


def list_medications(user_id: str) -> List[Dict[str, Any]]:
    init_journal_schema()
    conn = _get_conn()
    try:
        rows = _fetchall(
            conn,
            "SELECT * FROM journal_medications WHERE user_id = ? ORDER BY created_at DESC",
            (user_id,),
        )
        return [_public_med(row) for row in rows]
    finally:
        conn.close()


def get_medication(user_id: str, medication_id: str) -> Optional[Dict[str, Any]]:
    init_journal_schema()
    conn = _get_conn()
    try:
        row = _fetchone(
            conn,
            "SELECT * FROM journal_medications WHERE id = ? AND user_id = ?",
            (medication_id, user_id),
        )
        return _public_med(row) if row else None
    finally:
        conn.close()


def create_medication(user_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
    init_journal_schema()
    name = _clip(data.get("name"), MAX_NAME)
    if not name:
        raise ValueError("Medication name is required")
    schedule = _clip(data.get("schedule"), 40)
    if schedule and schedule not in ALLOWED_SCHEDULES:
        schedule = "other"
    days = data.get("days_supply")
    days_int = None
    if days is not None and str(days).strip() != "":
        days_int = int(days)
        if days_int < 1 or days_int > 365:
            raise ValueError("days_supply must be between 1 and 365")
    now = _now()
    med_id = _new_id()
    conn = _get_conn()
    try:
        _execute(
            conn,
            """
            INSERT INTO journal_medications (
                id, user_id, name, strength, start_date, schedule, pharmacy,
                days_supply, last_fill_date, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                med_id,
                user_id,
                name,
                _clip(data.get("strength"), 80),
                _parse_date(data.get("start_date")),
                schedule,
                _clip(data.get("pharmacy"), 120),
                days_int,
                _parse_date(data.get("last_fill_date")),
                now,
                now,
            ),
        )
        conn.commit()
    finally:
        conn.close()
    saved = get_medication(user_id, med_id)
    if not saved:
        raise RuntimeError("Medication could not be saved")
    return saved


def update_medication(user_id: str, medication_id: str, data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    existing = get_medication(user_id, medication_id)
    if not existing:
        return None
    merged = {**existing, **{k: v for k, v in data.items() if v is not None or k in data}}
    name = _clip(merged.get("name"), MAX_NAME)
    if not name:
        raise ValueError("Medication name is required")
    schedule = _clip(merged.get("schedule"), 40)
    if schedule and schedule not in ALLOWED_SCHEDULES:
        schedule = "other"
    days = merged.get("days_supply")
    days_int = None
    if days is not None and str(days).strip() != "":
        days_int = int(days)
        if days_int < 1 or days_int > 365:
            raise ValueError("days_supply must be between 1 and 365")
    conn = _get_conn()
    try:
        cur = _execute(
            conn,
            """
            UPDATE journal_medications
            SET name = ?, strength = ?, start_date = ?, schedule = ?, pharmacy = ?,
                days_supply = ?, last_fill_date = ?, updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (
                name,
                _clip(merged.get("strength"), 80),
                _parse_date(merged.get("start_date")),
                schedule,
                _clip(merged.get("pharmacy"), 120),
                days_int,
                _parse_date(merged.get("last_fill_date")),
                _now(),
                medication_id,
                user_id,
            ),
        )
        conn.commit()
        if (cur.rowcount or 0) < 1:
            return None
    finally:
        conn.close()
    return get_medication(user_id, medication_id)


def delete_medication(user_id: str, medication_id: str) -> bool:
    init_journal_schema()
    conn = _get_conn()
    try:
        _execute(
            conn,
            "DELETE FROM journal_entries WHERE medication_id = ? AND user_id = ?",
            (medication_id, user_id),
        )
        cur = _execute(
            conn,
            "DELETE FROM journal_medications WHERE id = ? AND user_id = ?",
            (medication_id, user_id),
        )
        conn.commit()
        return (cur.rowcount or 0) > 0
    finally:
        conn.close()


def list_entries(user_id: str, medication_id: Optional[str] = None) -> List[Dict[str, Any]]:
    init_journal_schema()
    conn = _get_conn()
    try:
        if medication_id:
            rows = _fetchall(
                conn,
                """
                SELECT * FROM journal_entries
                WHERE user_id = ? AND medication_id = ?
                ORDER BY logged_on DESC, created_at DESC
                """,
                (user_id, medication_id),
            )
        else:
            rows = _fetchall(
                conn,
                "SELECT * FROM journal_entries WHERE user_id = ? ORDER BY logged_on DESC, created_at DESC",
                (user_id,),
            )
        return [_public_entry(row) for row in rows]
    finally:
        conn.close()


def get_entry(user_id: str, entry_id: str) -> Optional[Dict[str, Any]]:
    init_journal_schema()
    conn = _get_conn()
    try:
        row = _fetchone(
            conn,
            "SELECT * FROM journal_entries WHERE id = ? AND user_id = ?",
            (entry_id, user_id),
        )
        return _public_entry(row) if row else None
    finally:
        conn.close()


def _normalize_effects(raw: Any) -> List[str]:
    if raw is None:
        return []
    if isinstance(raw, str):
        items = [raw]
    elif isinstance(raw, list):
        items = raw
    else:
        return []
    out = []
    for item in items[:MAX_SIDE_EFFECTS]:
        text = _clip(str(item), 80)
        if text:
            out.append(text)
    return out


def create_entry(user_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
    init_journal_schema()
    medication_id = str(data.get("medication_id") or "")
    if not get_medication(user_id, medication_id):
        raise ValueError("Medication not found")
    logged_on = _parse_date(data.get("logged_on")) or date.today().isoformat()
    severity = data.get("severity")
    severity_int = None
    if severity is not None and str(severity).strip() != "":
        severity_int = int(severity)
        if severity_int < 1 or severity_int > 5:
            raise ValueError("severity must be between 1 and 5")
    weight = data.get("weight_lbs")
    weight_val = None
    if weight is not None and str(weight).strip() != "":
        weight_val = float(weight)
        if weight_val < 50 or weight_val > 800:
            raise ValueError("weight_lbs is out of range")
    now = _now()
    entry_id = _new_id()
    conn = _get_conn()
    try:
        _execute(
            conn,
            """
            INSERT INTO journal_entries (
                id, user_id, medication_id, logged_on, dose_taken, strength_differed,
                expected_strength, received_strength, side_effects, severity, weight_lbs,
                notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                entry_id,
                user_id,
                medication_id,
                logged_on,
                _clip(data.get("dose_taken"), 80),
                1 if data.get("strength_differed") else 0,
                _clip(data.get("expected_strength"), 80),
                _clip(data.get("received_strength"), 80),
                json.dumps(_normalize_effects(data.get("side_effects"))),
                severity_int,
                weight_val,
                _clip(data.get("notes"), MAX_TEXT),
                now,
                now,
            ),
        )
        conn.commit()
    finally:
        conn.close()
    saved = get_entry(user_id, entry_id)
    if not saved:
        raise RuntimeError("Journal entry could not be saved")
    return saved


def update_entry(user_id: str, entry_id: str, data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    existing = get_entry(user_id, entry_id)
    if not existing:
        return None
    merged = {**existing, **data}
    logged_on = _parse_date(merged.get("logged_on")) or existing["logged_on"]
    severity = merged.get("severity")
    severity_int = None
    if severity is not None and str(severity).strip() != "":
        severity_int = int(severity)
        if severity_int < 1 or severity_int > 5:
            raise ValueError("severity must be between 1 and 5")
    weight = merged.get("weight_lbs")
    weight_val = None
    if weight is not None and str(weight).strip() != "":
        weight_val = float(weight)
        if weight_val < 50 or weight_val > 800:
            raise ValueError("weight_lbs is out of range")
    conn = _get_conn()
    try:
        cur = _execute(
            conn,
            """
            UPDATE journal_entries
            SET logged_on = ?, dose_taken = ?, strength_differed = ?, expected_strength = ?,
                received_strength = ?, side_effects = ?, severity = ?, weight_lbs = ?,
                notes = ?, updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (
                logged_on,
                _clip(merged.get("dose_taken"), 80),
                1 if merged.get("strength_differed") else 0,
                _clip(merged.get("expected_strength"), 80),
                _clip(merged.get("received_strength"), 80),
                json.dumps(_normalize_effects(merged.get("side_effects"))),
                severity_int,
                weight_val,
                _clip(merged.get("notes"), MAX_TEXT),
                _now(),
                entry_id,
                user_id,
            ),
        )
        conn.commit()
        if (cur.rowcount or 0) < 1:
            return None
    finally:
        conn.close()
    return get_entry(user_id, entry_id)


def delete_entry(user_id: str, entry_id: str) -> bool:
    init_journal_schema()
    conn = _get_conn()
    try:
        cur = _execute(
            conn,
            "DELETE FROM journal_entries WHERE id = ? AND user_id = ?",
            (entry_id, user_id),
        )
        conn.commit()
        return (cur.rowcount or 0) > 0
    finally:
        conn.close()


def export_summary(user_id: str) -> Dict[str, Any]:
    meds = list_medications(user_id)
    entries = list_entries(user_id)
    by_med: Dict[str, List[Dict[str, Any]]] = {}
    for entry in entries:
        by_med.setdefault(entry["medication_id"], []).append(entry)
    medications = []
    for med in meds:
        med_entries = by_med.get(med["id"], [])
        medications.append(
            {
                **med,
                "entries": med_entries,
                "dose_history": [
                    {
                        "date": e["logged_on"],
                        "dose_taken": e.get("dose_taken"),
                        "strength_differed": e.get("strength_differed"),
                        "received_strength": e.get("received_strength"),
                    }
                    for e in med_entries
                ],
                "side_effects": [
                    {
                        "date": e["logged_on"],
                        "side_effects": e.get("side_effects") or [],
                        "severity": e.get("severity"),
                    }
                    for e in med_entries
                    if e.get("side_effects") or e.get("severity")
                ],
                "weights": [
                    {"date": e["logged_on"], "weight_lbs": e.get("weight_lbs")}
                    for e in med_entries
                    if e.get("weight_lbs") is not None
                ],
            }
        )
    return {
        "generated_at": _now(),
        "disclaimer": (
            "This summary is a personal log for discussion with a licensed clinician. "
            "It is not a diagnosis, dosing instruction, or medical advice."
        ),
        "medications": medications,
    }


def delete_all_for_user(user_id: str) -> Dict[str, int]:
    init_journal_schema()
    conn = _get_conn()
    try:
        entries = _execute(conn, "DELETE FROM journal_entries WHERE user_id = ?", (user_id,))
        meds = _execute(conn, "DELETE FROM journal_medications WHERE user_id = ?", (user_id,))
        conn.commit()
        return {
            "journal_entries": entries.rowcount or 0,
            "journal_medications": meds.rowcount or 0,
        }
    finally:
        conn.close()
