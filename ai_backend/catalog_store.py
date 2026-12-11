"""Lab and scan catalog plus member orders.

Prices shipped here are placeholders for the menu, not contracted partner rates.
"""
from __future__ import annotations

import os
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Sequence

from consumer_store import _get_conn, _init, _use_pg

ORDER_STATUSES = ("pending_payment", "ordered", "scheduled", "collected", "results_ready", "cancelled")
FULFILLMENT_STATUSES = ("ordered", "scheduled", "collected", "results_ready")
PLACEHOLDER_NOTE = "Placeholder price. Not a contracted partner rate."

# id, kind, slug, name, category, sex, description, what_it_checks, prep, turnaround, price_cents, sort
_SEED: Sequence[tuple] = (
    (
        "panel-essentials",
        "panel",
        "essentials-baseline",
        "Essentials / Baseline",
        "Blood panels",
        "any",
        "A broad preventive blood panel for a first or yearly checkup.",
        "Cholesterol, glucose, kidney and liver chemistries, blood counts, and common wellness markers.",
        "Fast for 8–12 hours unless your clinician says otherwise. Drink water. Take usual medicines unless told to hold them.",
        "Most results in 2–5 business days after the draw.",
        19900,
        10,
    ),
    (
        "panel-heart",
        "panel",
        "heart-metabolic",
        "Heart & Metabolic",
        "Blood panels",
        "any",
        "Bloodwork aimed at heart and metabolic risk, for discussion with a clinician.",
        "Lipids, glucose, HbA1c, and related metabolic markers.",
        "Fast for 8–12 hours. Avoid a heavy workout the morning of the draw.",
        "2–5 business days after the draw.",
        24900,
        20,
    ),
    (
        "panel-hormones-male",
        "panel",
        "hormones-male",
        "Hormones (male)",
        "Blood panels",
        "male",
        "Hormone bloodwork with male reference context.",
        "Testosterone and related hormone markers a clinician may use for energy, mood, or reproductive questions.",
        "Morning draw is preferred for testosterone. Fast only if this is combined with a metabolic panel.",
        "3–7 business days after the draw.",
        18900,
        30,
    ),
    (
        "panel-hormones-female",
        "panel",
        "hormones-female",
        "Hormones (female)",
        "Blood panels",
        "female",
        "Hormone bloodwork with female reference context.",
        "Cycle-related hormones a clinician may review for periods, fertility, or midlife questions.",
        "Note the day of your cycle if you have one. Morning draw is preferred.",
        "3–7 business days after the draw.",
        18900,
        40,
    ),
    (
        "panel-thyroid",
        "panel",
        "thyroid",
        "Thyroid",
        "Blood panels",
        "any",
        "A focused thyroid blood panel.",
        "TSH and related thyroid hormones.",
        "Take biotin-containing supplements only if your clinician says they will not affect the assay. No fasting required for thyroid alone.",
        "2–4 business days after the draw.",
        9900,
        50,
    ),
    (
        "panel-inflammation",
        "panel",
        "inflammation",
        "Inflammation",
        "Blood panels",
        "any",
        "Markers clinicians sometimes use when asking about inflammation.",
        "hs-CRP and related inflammation markers.",
        "Avoid a hard workout the day before if you can. No fasting required for this panel alone.",
        "2–5 business days after the draw.",
        7900,
        60,
    ),
    (
        "panel-nutrients",
        "panel",
        "nutrients-vitamins",
        "Nutrients / Vitamins",
        "Blood panels",
        "any",
        "Vitamin and nutrient levels people often ask about when they feel run down.",
        "Vitamin D, B12, folate, ferritin, and related nutrient markers.",
        "List supplements you take. Fasting is not usually required.",
        "3–7 business days after the draw.",
        14900,
        70,
    ),
    (
        "panel-liver-kidney",
        "panel",
        "liver-kidney",
        "Liver / Kidney",
        "Blood panels",
        "any",
        "Chemistry focused on liver and kidney function.",
        "Liver enzymes, bilirubin, creatinine, and eGFR-related markers.",
        "Drink water. Fast if this draw is combined with lipids or glucose.",
        "1–3 business days after the draw.",
        8900,
        80,
    ),
    (
        "panel-lipids",
        "panel",
        "advanced-lipids",
        "Advanced Lipids / ApoB / Lp(a)",
        "Blood panels",
        "any",
        "A deeper lipid look than a standard cholesterol panel.",
        "Apolipoprotein B, lipoprotein(a), and an advanced lipid breakdown.",
        "Fast for 8–12 hours. Lp(a) itself does not require fasting, but the bundle does.",
        "4–8 business days after the draw.",
        12900,
        90,
    ),
    (
        "panel-cancer",
        "panel",
        "cancer-markers",
        "Cancer markers",
        "Blood panels",
        "any",
        "Selected blood markers. They do not screen for every cancer and are not a diagnosis.",
        "PSA where relevant, and other markers a clinician may choose to review.",
        "Follow the prep on your order. Some markers are affected by recent exams or infection.",
        "4–10 business days after the draw.",
        21900,
        100,
    ),
    (
        "panel-autoimmune",
        "panel",
        "autoimmune",
        "Autoimmune",
        "Blood panels",
        "any",
        "A starter autoimmune blood panel for clinician review.",
        "ANA and related autoimmune markers.",
        "No fasting. Tell the lab about immune medicines.",
        "5–10 business days after the draw.",
        18900,
        110,
    ),
    (
        "panel-sti",
        "panel",
        "sti-screen",
        "STI",
        "Blood panels",
        "any",
        "A confidential blood screen for common sexually transmitted infections.",
        "HIV, syphilis, and other blood-based STI tests included on the order.",
        "No fasting. Results are private to your account.",
        "2–7 business days after the draw.",
        12900,
        120,
    ),
    (
        "marker-apob",
        "biomarker",
        "apob",
        "ApoB",
        "A la carte biomarkers",
        "any",
        "A single apolipoprotein B test.",
        "ApoB, a count-related lipid marker.",
        "Fast for 8–12 hours if drawn with other lipids.",
        "3–6 business days.",
        3900,
        200,
    ),
    (
        "marker-lpa",
        "biomarker",
        "lp-a",
        "Lp(a)",
        "A la carte biomarkers",
        "any",
        "A single lipoprotein(a) test.",
        "Lp(a), a lipid marker that is mostly inherited.",
        "Fasting is not required for Lp(a) alone.",
        "4–8 business days.",
        4900,
        210,
    ),
    (
        "marker-hba1c",
        "biomarker",
        "hba1c",
        "HbA1c",
        "A la carte biomarkers",
        "any",
        "A single hemoglobin A1c test.",
        "Average blood sugar over about three months.",
        "No fasting required.",
        "1–3 business days.",
        2900,
        220,
    ),
    (
        "marker-tsh",
        "biomarker",
        "tsh",
        "TSH",
        "A la carte biomarkers",
        "any",
        "A single thyroid-stimulating hormone test.",
        "TSH.",
        "Morning draw is fine. Mention biotin supplements.",
        "1–3 business days.",
        2500,
        230,
    ),
    (
        "marker-vitd",
        "biomarker",
        "vitamin-d",
        "Vitamin D",
        "A la carte biomarkers",
        "any",
        "A single vitamin D test.",
        "25-hydroxy vitamin D.",
        "No fasting required.",
        "2–5 business days.",
        3500,
        240,
    ),
    (
        "marker-ferritin",
        "biomarker",
        "ferritin",
        "Ferritin",
        "A la carte biomarkers",
        "any",
        "A single ferritin test.",
        "Iron stores.",
        "Morning is preferred. No fasting required.",
        "1–3 business days.",
        2900,
        250,
    ),
    (
        "marker-hscrp",
        "biomarker",
        "hs-crp",
        "hs-CRP",
        "A la carte biomarkers",
        "any",
        "A single high-sensitivity CRP test.",
        "A low-level inflammation marker.",
        "Skip a hard workout the day before if you can.",
        "2–4 business days.",
        2900,
        260,
    ),
    (
        "marker-testosterone",
        "biomarker",
        "testosterone",
        "Testosterone",
        "A la carte biomarkers",
        "male",
        "A single total testosterone test.",
        "Total testosterone.",
        "Draw in the morning.",
        "2–5 business days.",
        4500,
        270,
    ),
    (
        "marker-estradiol",
        "biomarker",
        "estradiol",
        "Estradiol",
        "A la carte biomarkers",
        "female",
        "A single estradiol test.",
        "Estradiol.",
        "Note cycle day if you have a cycle.",
        "2–5 business days.",
        4500,
        280,
    ),
    (
        "marker-psa",
        "biomarker",
        "psa",
        "PSA",
        "A la carte biomarkers",
        "male",
        "A single prostate-specific antigen test. Not a cancer diagnosis.",
        "PSA.",
        "Avoid ejaculation and vigorous cycling for 48 hours before the draw if you can.",
        "2–4 business days.",
        3900,
        290,
    ),
    (
        "scan-full-body",
        "scan",
        "full-body-mri",
        "Full-body MRI",
        "Scans",
        "any",
        "A whole-body MRI booking. It does not find every disease, and it is not recommended for everyone.",
        "Head, neck, chest, abdomen, and pelvis as the center protocol allows.",
        "Leave metal at home. Tell the center about implants. Wear clothes without metal. Plan for a long appointment.",
        "Scheduling varies. A radiologist report is often ready in 5–10 business days after the scan.",
        249900,
        300,
    ),
    (
        "scan-head",
        "scan",
        "head-brain-mri",
        "Head / brain MRI",
        "Scans",
        "any",
        "An MRI focused on the head and brain.",
        "Brain and surrounding structures, as the protocol specifies.",
        "Remove metal. Mention implants, claustrophobia, and pregnancy.",
        "Report often ready in 3–7 business days after the scan.",
        89900,
        310,
    ),
    (
        "scan-torso",
        "scan",
        "torso-mri",
        "Torso MRI",
        "Scans",
        "any",
        "An MRI of the chest, abdomen, and pelvis.",
        "Organs in the torso covered by the center protocol.",
        "Fast if the center asks. Remove metal.",
        "Report often ready in 5–10 business days after the scan.",
        129900,
        320,
    ),
    (
        "scan-cac",
        "scan",
        "coronary-calcium-ct",
        "Coronary calcium CT",
        "Scans",
        "any",
        "A quick CT that looks for calcium in the coronary arteries.",
        "Coronary artery calcium score.",
        "No caffeine the morning of the scan if the center asks. Wear a shirt without metal.",
        "Score often ready in 2–5 business days.",
        29900,
        330,
    ),
    (
        "scan-dexa",
        "scan",
        "dexa-body-composition",
        "DEXA body composition",
        "Scans",
        "any",
        "A low-dose DEXA scan for body composition.",
        "Fat, lean mass, and bone-density context, depending on the center protocol.",
        "Avoid calcium supplements the morning of the scan. Wear light clothes without metal.",
        "Report often ready in 1–3 business days.",
        14900,
        340,
    ),
    (
        "scan-carotid",
        "scan",
        "carotid-ultrasound",
        "Carotid ultrasound",
        "Scans",
        "any",
        "An ultrasound of the arteries in the neck.",
        "Carotid plaque and blood-flow context.",
        "No special fasting. Wear a top that leaves the neck clear.",
        "Report often ready in 2–5 business days.",
        19900,
        350,
    ),
)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _apply_migration(conn) -> None:
    path = os.path.join(os.path.dirname(__file__), "migrations", "001_catalog_orders.sql")
    script = open(path, encoding="utf-8").read()
    statements = [part.strip() for part in script.split(";") if part.strip()]
    cur = conn.cursor()
    for statement in statements:
        cur.execute(statement)


def ensure_catalog() -> None:
    _init()
    conn = _get_conn()
    try:
        _apply_migration(conn)
        _seed(conn)
        conn.commit()
    finally:
        conn.close()


def _seed(conn) -> None:
    now = _now()
    pg = _use_pg()
    cur = conn.cursor()
    sql = (
        """
        INSERT INTO catalog_items (
            id, kind, slug, name, category, sex, description, what_it_checks, prep_notes,
            turnaround, price_cents, price_is_placeholder, available, sort_order, updated_at
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 1, 1, %s, %s)
        ON CONFLICT (id) DO NOTHING
        """
        if pg
        else """
        INSERT OR IGNORE INTO catalog_items (
            id, kind, slug, name, category, sex, description, what_it_checks, prep_notes,
            turnaround, price_cents, price_is_placeholder, available, sort_order, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
        """
    )
    for row in _SEED:
        cur.execute(sql, (*row[:11], row[11], now))


def _row_item(row) -> Dict[str, Any]:
    return {
        "id": row[0],
        "kind": row[1],
        "slug": row[2],
        "name": row[3],
        "category": row[4],
        "sex": row[5],
        "description": row[6],
        "what_it_checks": row[7],
        "prep_notes": row[8],
        "turnaround": row[9],
        "price_cents": row[10],
        "price_is_placeholder": bool(row[11]),
        "price_note": PLACEHOLDER_NOTE if row[11] else "",
        "available": bool(row[12]),
        "sort_order": row[13],
        "updated_at": row[14],
    }


_ITEM_COLUMNS = """
    id, kind, slug, name, category, sex, description, what_it_checks, prep_notes,
    turnaround, price_cents, price_is_placeholder, available, sort_order, updated_at
"""


def list_items(*, kind: Optional[str] = None, include_unavailable: bool = False) -> List[Dict[str, Any]]:
    ensure_catalog()
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        clauses = []
        params: List[Any] = []
        if kind:
            clauses.append("kind = %s" if pg else "kind = ?")
            params.append(kind)
        if not include_unavailable:
            clauses.append("available = 1")
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        cur.execute(f"SELECT {_ITEM_COLUMNS} FROM catalog_items {where} ORDER BY sort_order, name", params)
        return [_row_item(row) for row in cur.fetchall()]
    finally:
        conn.close()


def get_item(item_id: str) -> Optional[Dict[str, Any]]:
    ensure_catalog()
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        q = f"SELECT {_ITEM_COLUMNS} FROM catalog_items WHERE id = %s OR slug = %s" if pg else f"SELECT {_ITEM_COLUMNS} FROM catalog_items WHERE id = ? OR slug = ?"
        cur.execute(q, (item_id, item_id))
        row = cur.fetchone()
        return _row_item(row) if row else None
    finally:
        conn.close()


def update_item(item_id: str, fields: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    ensure_catalog()
    allowed = {
        "name",
        "description",
        "what_it_checks",
        "prep_notes",
        "turnaround",
        "price_cents",
        "available",
        "category",
    }
    sets = []
    params: List[Any] = []
    pg = _use_pg()
    for key, value in fields.items():
        if key not in allowed:
            continue
        if key == "available":
            value = 1 if value else 0
        if key == "price_cents":
            value = int(value)
        sets.append(f"{key} = %s" if pg else f"{key} = ?")
        params.append(value)
    if not sets:
        return get_item(item_id)
    sets.append("updated_at = %s" if pg else "updated_at = ?")
    params.append(_now())
    params.extend([item_id, item_id])
    conn = _get_conn()
    try:
        cur = conn.cursor()
        where = "id = %s OR slug = %s" if pg else "id = ? OR slug = ?"
        cur.execute(f"UPDATE catalog_items SET {', '.join(sets)} WHERE {where}", params)
        conn.commit()
    finally:
        conn.close()
    return get_item(item_id)


def create_order(
    user_id: str,
    items: Sequence[Dict[str, Any]],
    *,
    suggestion_note: Optional[str] = None,
    stripe_session_id: Optional[str] = None,
    status: str = "ordered",
) -> Dict[str, Any]:
    if status not in ORDER_STATUSES:
        raise ValueError("invalid status")
    ensure_catalog()
    order_id = str(uuid.uuid4())
    now = _now()
    total = sum(int(item["price_cents"]) for item in items)
    pg = _use_pg()
    conn = _get_conn()
    try:
        cur = conn.cursor()
        if pg:
            cur.execute(
                """
                INSERT INTO catalog_orders (
                    id, user_id, status, total_cents, currency, stripe_session_id, suggestion_note, created_at, updated_at
                ) VALUES (%s, %s, %s, %s, 'usd', %s, %s, %s, %s)
                """,
                (order_id, user_id, status, total, stripe_session_id, suggestion_note, now, now),
            )
            for item in items:
                cur.execute(
                    """
                    INSERT INTO catalog_order_items (id, order_id, catalog_item_id, name, price_cents, quantity)
                    VALUES (%s, %s, %s, %s, %s, 1)
                    """,
                    (str(uuid.uuid4()), order_id, item["id"], item["name"], int(item["price_cents"])),
                )
        else:
            cur.execute(
                """
                INSERT INTO catalog_orders (
                    id, user_id, status, total_cents, currency, stripe_session_id, suggestion_note, created_at, updated_at
                ) VALUES (?, ?, ?, ?, 'usd', ?, ?, ?, ?)
                """,
                (order_id, user_id, status, total, stripe_session_id, suggestion_note, now, now),
            )
            for item in items:
                cur.execute(
                    """
                    INSERT INTO catalog_order_items (id, order_id, catalog_item_id, name, price_cents, quantity)
                    VALUES (?, ?, ?, ?, ?, 1)
                    """,
                    (str(uuid.uuid4()), order_id, item["id"], item["name"], int(item["price_cents"])),
                )
        conn.commit()
    finally:
        conn.close()
    return get_order(order_id, user_id=None)


def _order_from_row(row, line_rows) -> Dict[str, Any]:
    return {
        "id": row[0],
        "user_id": row[1],
        "status": row[2],
        "total_cents": row[3],
        "currency": row[4],
        "stripe_session_id": row[5],
        "suggestion_note": row[6],
        "created_at": row[7],
        "updated_at": row[8],
        "price_note": PLACEHOLDER_NOTE,
        "items": [
            {
                "id": line[0],
                "catalog_item_id": line[1],
                "name": line[2],
                "price_cents": line[3],
                "quantity": line[4],
            }
            for line in line_rows
        ],
    }


def get_order(order_id: str, user_id: Optional[str]) -> Optional[Dict[str, Any]]:
    ensure_catalog()
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        if user_id:
            q = "SELECT id, user_id, status, total_cents, currency, stripe_session_id, suggestion_note, created_at, updated_at FROM catalog_orders WHERE id = %s AND user_id = %s" if pg else "SELECT id, user_id, status, total_cents, currency, stripe_session_id, suggestion_note, created_at, updated_at FROM catalog_orders WHERE id = ? AND user_id = ?"
            cur.execute(q, (order_id, user_id))
        else:
            q = "SELECT id, user_id, status, total_cents, currency, stripe_session_id, suggestion_note, created_at, updated_at FROM catalog_orders WHERE id = %s" if pg else "SELECT id, user_id, status, total_cents, currency, stripe_session_id, suggestion_note, created_at, updated_at FROM catalog_orders WHERE id = ?"
            cur.execute(q, (order_id,))
        row = cur.fetchone()
        if not row:
            return None
        iq = "SELECT id, catalog_item_id, name, price_cents, quantity FROM catalog_order_items WHERE order_id = %s" if pg else "SELECT id, catalog_item_id, name, price_cents, quantity FROM catalog_order_items WHERE order_id = ?"
        cur.execute(iq, (order_id,))
        return _order_from_row(row, cur.fetchall())
    finally:
        conn.close()


def list_orders(user_id: Optional[str] = None, limit: int = 50) -> List[Dict[str, Any]]:
    ensure_catalog()
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        cap = max(1, min(limit, 100))
        if user_id:
            q = "SELECT id FROM catalog_orders WHERE user_id = %s ORDER BY created_at DESC LIMIT %s" if pg else "SELECT id FROM catalog_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ?"
            cur.execute(q, (user_id, cap))
        else:
            q = "SELECT id FROM catalog_orders ORDER BY created_at DESC LIMIT %s" if pg else "SELECT id FROM catalog_orders ORDER BY created_at DESC LIMIT ?"
            cur.execute(q, (cap,))
        ids = [row[0] for row in cur.fetchall()]
    finally:
        conn.close()
    return [order for order in (get_order(order_id, user_id=None) for order_id in ids) if order]


def _can_set_status(current: str, status: str) -> bool:
    if current == status:
        return True
    if current == "pending_payment":
        return status == "cancelled"
    if current == "cancelled":
        return False
    if current in FULFILLMENT_STATUSES and status in FULFILLMENT_STATUSES:
        return True
    return False


def set_order_status(order_id: str, status: str) -> Optional[Dict[str, Any]]:
    if status not in ORDER_STATUSES:
        raise ValueError("invalid status")
    current = get_order(order_id, user_id=None)
    if not current:
        return None
    if not _can_set_status(current["status"], status):
        raise ValueError("invalid transition")
    ensure_catalog()
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        q = (
            "UPDATE catalog_orders SET status = %s, updated_at = %s WHERE id = %s AND status = %s"
            if pg
            else "UPDATE catalog_orders SET status = ?, updated_at = ? WHERE id = ? AND status = ?"
        )
        cur.execute(q, (status, _now(), order_id, current["status"]))
        conn.commit()
        changed = cur.rowcount != 0
    finally:
        conn.close()
    latest = get_order(order_id, user_id=None)
    if changed:
        return latest
    if latest and latest["status"] == status:
        return latest
    raise ValueError("invalid transition")


def mark_order_paid(order_id: str) -> Optional[Dict[str, Any]]:
    """Move a pending or cancelled Stripe order to ordered once payment is confirmed."""
    current = get_order(order_id, user_id=None)
    if not current:
        return None
    if current["status"] in FULFILLMENT_STATUSES:
        return current
    if current["status"] not in ("pending_payment", "cancelled"):
        return None
    ensure_catalog()
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        q = (
            "UPDATE catalog_orders SET status = 'ordered', updated_at = %s WHERE id = %s AND status IN ('pending_payment', 'cancelled')"
            if pg
            else "UPDATE catalog_orders SET status = 'ordered', updated_at = ? WHERE id = ? AND status IN ('pending_payment', 'cancelled')"
        )
        cur.execute(q, (_now(), order_id))
        conn.commit()
    finally:
        conn.close()
    latest = get_order(order_id, user_id=None)
    if latest and latest["status"] in FULFILLMENT_STATUSES:
        return latest
    return None


def cancel_pending_order(order_id: str) -> Optional[Dict[str, Any]]:
    """Cancel only while the row is still unpaid. A paid row is left unchanged."""
    current = get_order(order_id, user_id=None)
    if not current:
        return None
    if current["status"] != "pending_payment":
        return current
    ensure_catalog()
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        q = (
            "UPDATE catalog_orders SET status = 'cancelled', updated_at = %s WHERE id = %s AND status = 'pending_payment'"
            if pg
            else "UPDATE catalog_orders SET status = 'cancelled', updated_at = ? WHERE id = ? AND status = 'pending_payment'"
        )
        cur.execute(q, (_now(), order_id))
        conn.commit()
    finally:
        conn.close()
    return get_order(order_id, user_id=None)


def attach_stripe_session(order_id: str, session_id: str) -> None:
    ensure_catalog()
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        q = "UPDATE catalog_orders SET stripe_session_id = %s, updated_at = %s WHERE id = %s" if pg else "UPDATE catalog_orders SET stripe_session_id = ?, updated_at = ? WHERE id = ?"
        cur.execute(q, (session_id, _now(), order_id))
        conn.commit()
    finally:
        conn.close()


def delete_order(order_id: str) -> None:
    ensure_catalog()
    conn = _get_conn()
    try:
        pg = _use_pg()
        cur = conn.cursor()
        cur.execute("DELETE FROM catalog_order_items WHERE order_id = %s" if pg else "DELETE FROM catalog_order_items WHERE order_id = ?", (order_id,))
        cur.execute("DELETE FROM catalog_orders WHERE id = %s" if pg else "DELETE FROM catalog_orders WHERE id = ?", (order_id,))
        conn.commit()
    finally:
        conn.close()
