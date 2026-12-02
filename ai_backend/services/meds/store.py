"""Per-user storage for the meds feature (SQLite at MEDS_DB_PATH).

Member/group IDs are encrypted at rest (Fernet; key from MEDS_ENCRYPTION_KEY or derived
from JWT_SECRET). Card and receipt images are never stored.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from .paths import meds_db_path

_SCHEMA = """
CREATE TABLE IF NOT EXISTS insurance_cards (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT, payer_name TEXT, plan_name TEXT, state TEXT,
  member_id_enc TEXT, member_id_last4 TEXT, group_no_enc TEXT, rx_bin TEXT, rx_pcn TEXT, rx_group TEXT, pbm TEXT,
  medicare_contract_plan TEXT, hios_plan_id TEXT, plan_key TEXT, plan_label TEXT, extra_json TEXT,
  is_primary INTEGER DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_cards_user ON insurance_cards(user_id);
CREATE TABLE IF NOT EXISTS rx_claims (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, source TEXT NOT NULL, document_type TEXT, service_date TEXT,
  drug_name TEXT, strength TEXT, rxcui TEXT, ndc TEXT, quantity REAL, days_supply REAL, pharmacy_name TEXT,
  billed_amount REAL, plan_paid REAL, patient_paid REAL, copay REAL, card_id TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_claims_user ON rx_claims(user_id, service_date);
"""


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _conn() -> sqlite3.Connection:
    conn = sqlite3.connect(meds_db_path(), timeout=10)
    conn.row_factory = sqlite3.Row
    conn.executescript(_SCHEMA)
    return conn


def _fernet():
    from cryptography.fernet import Fernet
    secret = os.environ.get("MEDS_ENCRYPTION_KEY")
    if not secret:
        try:
            from auth import get_jwt_secret
            secret = get_jwt_secret()
        except Exception:
            secret = os.environ.get("JWT_SECRET", "dev-meds-key")
    key = base64.urlsafe_b64encode(hashlib.sha256(("medai-meds-v1:" + str(secret)).encode()).digest())
    return Fernet(key)


def _enc(v: Optional[str]) -> Optional[str]:
    if not v:
        return None
    return _fernet().encrypt(str(v).encode()).decode()


def _dec(v: Optional[str]) -> Optional[str]:
    if not v:
        return None
    try:
        return _fernet().decrypt(v.encode()).decode()
    except Exception:
        return None


def _mask(v: Optional[str]) -> Optional[str]:
    if not v:
        return None
    return "•••• " + v[-4:] if len(v) > 4 else "••••"


def _card_out(r: sqlite3.Row, reveal: bool = False) -> Dict[str, Any]:
    member = _dec(r["member_id_enc"]) if reveal else None
    group = _dec(r["group_no_enc"]) if reveal else None
    return {
        "id": r["id"], "kind": r["kind"], "payer_name": r["payer_name"], "plan_name": r["plan_name"], "state": r["state"],
        "member_id_masked": ("•••• " + r["member_id_last4"]) if r["member_id_last4"] else None,
        "group_number_masked": _mask(_dec(r["group_no_enc"])) if r["group_no_enc"] else None,
        **({"member_id": member, "group_number": group} if reveal else {}),
        "rx_bin": r["rx_bin"], "rx_pcn": r["rx_pcn"], "rx_group": r["rx_group"], "pbm": r["pbm"],
        "medicare_contract_plan": r["medicare_contract_plan"], "hios_plan_id": r["hios_plan_id"],
        "plan_key": r["plan_key"], "plan_label": r["plan_label"], "is_primary": bool(r["is_primary"]),
        "extra": json.loads(r["extra_json"] or "{}"), "created_at": r["created_at"], "updated_at": r["updated_at"],
    }


def save_card(user_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
    conn = _conn()
    try:
        cid = str(uuid.uuid4())
        now = _now()
        member = (data.get("member_id") or "").strip() or None
        has_any = conn.execute("SELECT 1 FROM insurance_cards WHERE user_id=? LIMIT 1", (user_id,)).fetchone()
        primary = 1 if (data.get("is_primary") or not has_any) else 0
        if primary:
            conn.execute("UPDATE insurance_cards SET is_primary=0 WHERE user_id=?", (user_id,))
        extra = {k: data.get(k) for k in ("copays_printed", "effective_date", "customer_service_phone", "pharmacy_help_phone", "plan_type") if data.get(k)}
        conn.execute("""INSERT INTO insurance_cards VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""", (
            cid, user_id, data.get("kind"), data.get("payer_name"), data.get("plan_name"), data.get("state"),
            _enc(member), member[-4:] if member else None, _enc(data.get("group_number")),
            data.get("rx_bin"), data.get("rx_pcn"), data.get("rx_group"), data.get("pbm"),
            data.get("medicare_contract_plan"), data.get("hios_plan_id"), data.get("plan_key"), data.get("plan_label"),
            json.dumps(extra), primary, now, now))
        conn.commit()
        return _card_out(conn.execute("SELECT * FROM insurance_cards WHERE id=?", (cid,)).fetchone())
    finally:
        conn.close()


def list_cards(user_id: str) -> List[Dict[str, Any]]:
    conn = _conn()
    try:
        return [_card_out(r) for r in conn.execute(
            "SELECT * FROM insurance_cards WHERE user_id=? ORDER BY is_primary DESC, created_at DESC", (user_id,))]
    finally:
        conn.close()


def get_card(user_id: str, card_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
    conn = _conn()
    try:
        if card_id:
            r = conn.execute("SELECT * FROM insurance_cards WHERE user_id=? AND id=?", (user_id, card_id)).fetchone()
        else:
            r = conn.execute("SELECT * FROM insurance_cards WHERE user_id=? ORDER BY is_primary DESC, created_at DESC LIMIT 1",
                             (user_id,)).fetchone()
        return _card_out(r) if r else None
    finally:
        conn.close()


def update_card_plan(user_id: str, card_id: str, plan_key: Optional[str], plan_label: Optional[str], kind: Optional[str]) -> Optional[Dict[str, Any]]:
    conn = _conn()
    try:
        cur = conn.execute("UPDATE insurance_cards SET plan_key=?, plan_label=?, kind=COALESCE(?, kind), updated_at=? WHERE user_id=? AND id=?",
                           (plan_key, plan_label, kind, _now(), user_id, card_id))
        conn.commit()
        if not cur.rowcount:
            return None
        return _card_out(conn.execute("SELECT * FROM insurance_cards WHERE id=?", (card_id,)).fetchone())
    finally:
        conn.close()


def delete_card(user_id: str, card_id: str) -> bool:
    conn = _conn()
    try:
        cur = conn.execute("DELETE FROM insurance_cards WHERE user_id=? AND id=?", (user_id, card_id))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


CLAIM_FIELDS = ("document_type", "service_date", "drug_name", "strength", "rxcui", "ndc", "quantity", "days_supply",
                "pharmacy_name", "billed_amount", "plan_paid", "patient_paid", "copay", "card_id")


def add_claims(user_id: str, claims: List[Dict[str, Any]], source: str) -> List[Dict[str, Any]]:
    conn = _conn()
    try:
        out = []
        for c in claims:
            cid = str(uuid.uuid4())
            conn.execute(f"INSERT INTO rx_claims (id, user_id, source, {', '.join(CLAIM_FIELDS)}, created_at) "
                         f"VALUES (?,?,?,{','.join('?' * len(CLAIM_FIELDS))},?)",
                         (cid, user_id, source, *[c.get(f) for f in CLAIM_FIELDS], _now()))
            out.append({"id": cid, "source": source, **{f: c.get(f) for f in CLAIM_FIELDS}})
        conn.commit()
        return out
    finally:
        conn.close()


def list_claims(user_id: str, limit: int = 200) -> List[Dict[str, Any]]:
    conn = _conn()
    try:
        rows = conn.execute("SELECT * FROM rx_claims WHERE user_id=? ORDER BY COALESCE(service_date, created_at) DESC LIMIT ?",
                            (user_id, limit)).fetchall()
        return [{k: r[k] for k in r.keys() if k != "user_id"} for r in rows]
    finally:
        conn.close()


def delete_claim(user_id: str, claim_id: str) -> bool:
    conn = _conn()
    try:
        cur = conn.execute("DELETE FROM rx_claims WHERE user_id=? AND id=?", (user_id, claim_id))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def claims_summary(claims: List[Dict[str, Any]]) -> Dict[str, Any]:
    by_drug: Dict[str, Dict[str, Any]] = {}
    total_patient = total_plan = 0.0
    for c in claims:
        name = (c.get("drug_name") or "unknown").lower()
        d = by_drug.setdefault(name, {"drug_name": c.get("drug_name"), "fills": 0, "patient_paid": 0.0, "last_fill": None})
        d["fills"] += 1
        d["patient_paid"] = round(d["patient_paid"] + float(c.get("patient_paid") or 0), 2)
        if c.get("service_date") and (not d["last_fill"] or c["service_date"] > d["last_fill"]):
            d["last_fill"] = c["service_date"]
        total_patient += float(c.get("patient_paid") or 0)
        total_plan += float(c.get("plan_paid") or 0)
    return {"claims": len(claims), "total_patient_paid": round(total_patient, 2), "total_plan_paid": round(total_plan, 2),
            "by_drug": sorted(by_drug.values(), key=lambda d: -d["patient_paid"])}


def delete_all_for_user(user_id: str) -> Dict[str, int]:
    conn = _conn()
    try:
        a = conn.execute("DELETE FROM insurance_cards WHERE user_id=?", (user_id,)).rowcount
        b = conn.execute("DELETE FROM rx_claims WHERE user_id=?", (user_id,)).rowcount
        conn.commit()
        return {"insurance_cards": a or 0, "rx_claims": b or 0}
    finally:
        conn.close()
