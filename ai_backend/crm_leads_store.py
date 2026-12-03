"""CRM leads: PostgreSQL when DATABASE_URL is postgresql*, else JSON file in data/."""
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

_USE_PG = os.environ.get("DATABASE_URL", "").startswith("postgresql")


def crm_storage_backend() -> str:
    """postgresql when DATABASE_URL starts with postgresql (same rule as auth.py); else JSON file."""
    return "postgresql" if _USE_PG else "json_file"


def _data_dir() -> Path:
    d = Path(__file__).resolve().parent / "data"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _json_path() -> Path:
    return _data_dir() / "crm_leads.json"


def _pg_conn():
    import psycopg2

    return psycopg2.connect(os.environ["DATABASE_URL"])


def init_crm() -> None:
    if not _USE_PG:
        return
    conn = _pg_conn()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS crm_leads (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                contact_name TEXT NOT NULL,
                clinic_label TEXT NOT NULL,
                email TEXT,
                phone TEXT,
                stage TEXT NOT NULL DEFAULT 'new',
                vertical TEXT,
                notes TEXT,
                last_contacted_at TEXT
            )
            """
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_crm_leads_user_id ON crm_leads (user_id)"
        )
        conn.commit()
    finally:
        conn.close()


def _row_from_pg(row) -> Dict[str, Any]:
    return {
        "id": row[0],
        "user_id": row[1],
        "created_at": row[2],
        "updated_at": row[3],
        "contact_name": row[4],
        "clinic_label": row[5],
        "email": row[6],
        "phone": row[7],
        "stage": row[8],
        "vertical": row[9],
        "notes": row[10],
        "last_contacted_at": row[11],
    }


def _load_json_leads() -> List[Dict[str, Any]]:
    p = _json_path()
    if not p.is_file():
        return []
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except json.JSONDecodeError:
        return []


def _save_json_leads(leads: List[Dict[str, Any]]) -> None:
    _json_path().write_text(json.dumps(leads, indent=2, default=str), encoding="utf-8")


def create_lead(
    user_id: str,
    contact_name: str,
    clinic_label: str,
    email: Optional[str],
    phone: Optional[str],
    stage: str,
    vertical: Optional[str],
    notes: Optional[str],
) -> Dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    rec = {
        "id": str(uuid.uuid4()),
        "user_id": user_id,
        "created_at": now,
        "updated_at": now,
        "contact_name": contact_name,
        "clinic_label": clinic_label,
        "email": email,
        "phone": phone,
        "stage": stage,
        "vertical": vertical,
        "notes": notes,
        "last_contacted_at": None,
    }
    if _USE_PG:
        init_crm()
        conn = _pg_conn()
        try:
            cur = conn.cursor()
            cur.execute(
                """
                INSERT INTO crm_leads (
                    id, user_id, created_at, updated_at, contact_name, clinic_label,
                    email, phone, stage, vertical, notes, last_contacted_at
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    rec["id"],
                    rec["user_id"],
                    rec["created_at"],
                    rec["updated_at"],
                    rec["contact_name"],
                    rec["clinic_label"],
                    rec["email"],
                    rec["phone"],
                    rec["stage"],
                    rec["vertical"],
                    rec["notes"],
                    rec["last_contacted_at"],
                ),
            )
            conn.commit()
        finally:
            conn.close()
        return rec
    leads = _load_json_leads()
    leads.append(rec)
    _save_json_leads(leads)
    return rec


def list_leads(user_id: str, is_admin: bool, limit: int = 500) -> List[Dict[str, Any]]:
    cap = max(1, min(limit, 2000))
    if _USE_PG:
        init_crm()
        conn = _pg_conn()
        try:
            cur = conn.cursor()
            if is_admin:
                cur.execute(
                    """
                    SELECT id, user_id, created_at, updated_at, contact_name, clinic_label,
                           email, phone, stage, vertical, notes, last_contacted_at
                    FROM crm_leads
                    ORDER BY updated_at DESC
                    LIMIT %s
                    """,
                    (cap,),
                )
            else:
                cur.execute(
                    """
                    SELECT id, user_id, created_at, updated_at, contact_name, clinic_label,
                           email, phone, stage, vertical, notes, last_contacted_at
                    FROM crm_leads
                    WHERE user_id = %s
                    ORDER BY updated_at DESC
                    LIMIT %s
                    """,
                    (user_id, cap),
                )
            rows = cur.fetchall()
            return [_row_from_pg(r) for r in rows]
        finally:
            conn.close()
    leads = _load_json_leads()
    if not is_admin:
        leads = [L for L in leads if str(L.get("user_id")) == user_id]
    leads.sort(key=lambda L: L.get("updated_at") or L.get("created_at") or "", reverse=True)
    return leads[:cap]


def patch_lead(
    lead_id: str,
    user_id: str,
    is_admin: bool,
    stage: Optional[str] = None,
    notes: Optional[str] = None,
    contact_name: Optional[str] = None,
    email: Optional[str] = None,
    phone: Optional[str] = None,
    clinic_label: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    now = datetime.now(timezone.utc).isoformat()
    if _USE_PG:
        init_crm()
        conn = _pg_conn()
        try:
            cur = conn.cursor()
            if is_admin:
                cur.execute(
                    """
                    SELECT id, user_id, created_at, updated_at, contact_name, clinic_label,
                           email, phone, stage, vertical, notes, last_contacted_at
                    FROM crm_leads WHERE id = %s
                    """,
                    (lead_id,),
                )
            else:
                cur.execute(
                    """
                    SELECT id, user_id, created_at, updated_at, contact_name, clinic_label,
                           email, phone, stage, vertical, notes, last_contacted_at
                    FROM crm_leads WHERE id = %s AND user_id = %s
                    """,
                    (lead_id, user_id),
                )
            row = cur.fetchone()
            if not row:
                return None
            L = _row_from_pg(row)
            if stage is not None:
                L["stage"] = stage.strip()
            if notes is not None:
                L["notes"] = notes.strip() or None
            if contact_name is not None:
                L["contact_name"] = contact_name.strip()
            if email is not None:
                L["email"] = email.strip() or None
            if phone is not None:
                L["phone"] = phone.strip() or None
            if clinic_label is not None:
                L["clinic_label"] = clinic_label.strip()
            L["updated_at"] = now
            cur.execute(
                """
                UPDATE crm_leads SET
                    updated_at = %s, contact_name = %s, clinic_label = %s, email = %s,
                    phone = %s, stage = %s, vertical = %s, notes = %s, last_contacted_at = %s
                WHERE id = %s
                """,
                (
                    L["updated_at"],
                    L["contact_name"],
                    L["clinic_label"],
                    L["email"],
                    L["phone"],
                    L["stage"],
                    L["vertical"],
                    L["notes"],
                    L["last_contacted_at"],
                    lead_id,
                ),
            )
            conn.commit()
            return L
        finally:
            conn.close()
    leads = _load_json_leads()
    idx = None
    for i, L in enumerate(leads):
        if str(L.get("id")) != lead_id:
            continue
        if not is_admin and str(L.get("user_id")) != user_id:
            return None
        idx = i
        break
    if idx is None:
        return None
    L = leads[idx]
    if stage is not None:
        L["stage"] = stage.strip()
    if notes is not None:
        L["notes"] = notes.strip() or None
    if contact_name is not None:
        L["contact_name"] = contact_name.strip()
    if email is not None:
        L["email"] = email.strip() or None
    if phone is not None:
        L["phone"] = phone.strip() or None
    if clinic_label is not None:
        L["clinic_label"] = clinic_label.strip()
    L["updated_at"] = now
    _save_json_leads(leads)
    return L


def get_lead_by_id(lead_id: str, user_id: str, is_admin: bool) -> Optional[Dict[str, Any]]:
    if _USE_PG:
        init_crm()
        conn = _pg_conn()
        try:
            cur = conn.cursor()
            if is_admin:
                cur.execute(
                    """
                    SELECT id, user_id, created_at, updated_at, contact_name, clinic_label,
                           email, phone, stage, vertical, notes, last_contacted_at
                    FROM crm_leads WHERE id = %s
                    """,
                    (lead_id,),
                )
            else:
                cur.execute(
                    """
                    SELECT id, user_id, created_at, updated_at, contact_name, clinic_label,
                           email, phone, stage, vertical, notes, last_contacted_at
                    FROM crm_leads WHERE id = %s AND user_id = %s
                    """,
                    (lead_id, user_id),
                )
            row = cur.fetchone()
            return _row_from_pg(row) if row else None
        finally:
            conn.close()
    for L in _load_json_leads():
        if str(L.get("id")) != lead_id:
            continue
        if not is_admin and str(L.get("user_id")) != user_id:
            return None
        return L
    return None


def lead_stats(user_id: str, is_admin: bool) -> Dict[str, Any]:
    """Aggregate counts for pipeline dashboard (uses same visibility rules as list_leads)."""
    leads = list_leads(user_id, is_admin, limit=10000)
    by_stage: Dict[str, int] = {}
    for L in leads:
        st = (L.get("stage") or "new").strip().lower() or "new"
        by_stage[st] = by_stage.get(st, 0) + 1
    return {
        "total": len(leads),
        "by_stage": by_stage,
        "crm_storage": crm_storage_backend(),
    }


def mark_lead_contacted(lead_id: str, user_id: str, is_admin: bool) -> None:
    now = datetime.now(timezone.utc).isoformat()
    if _USE_PG:
        init_crm()
        conn = _pg_conn()
        try:
            cur = conn.cursor()
            if is_admin:
                cur.execute(
                    """
                    UPDATE crm_leads SET last_contacted_at = %s, updated_at = %s,
                        stage = CASE WHEN lower(COALESCE(stage, '')) = 'new' THEN 'contacted' ELSE stage END
                    WHERE id = %s
                    """,
                    (now, now, lead_id),
                )
            else:
                cur.execute(
                    """
                    UPDATE crm_leads SET last_contacted_at = %s, updated_at = %s,
                        stage = CASE WHEN lower(COALESCE(stage, '')) = 'new' THEN 'contacted' ELSE stage END
                    WHERE id = %s AND user_id = %s
                    """,
                    (now, now, lead_id, user_id),
                )
            conn.commit()
        finally:
            conn.close()
        return
    leads = _load_json_leads()
    for L in leads:
        if str(L.get("id")) != lead_id:
            continue
        if not is_admin and str(L.get("user_id")) != user_id:
            return
        L["last_contacted_at"] = now
        if (L.get("stage") or "").lower() == "new":
            L["stage"] = "contacted"
        L["updated_at"] = now
        _save_json_leads(leads)
        return
