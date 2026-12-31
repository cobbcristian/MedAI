"""Async Rx visit intake and referral storage.

Uses PostgreSQL when DATABASE_URL starts with postgresql, otherwise the same
SQLite file as auth. Schema init is idempotent: CREATE TABLE IF NOT EXISTS.
"""
from __future__ import annotations

import json
import logging
import os
import re
import secrets
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Sequence

from sqlite_paths import resolve_auth_db_path

logger = logging.getLogger("medai")

MAX_MEDICAL_ANSWERS_CHARS = 8000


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


def _new_referral_code() -> str:
    return secrets.token_urlsafe(8).upper()[:10]


def init_async_rx_schema() -> None:
    """Create async Rx tables and indexes if they are missing. Safe to rerun."""
    conn = _get_conn()
    try:
        statements = [
            """
            CREATE TABLE IF NOT EXISTS async_rx_referral_codes (
                id TEXT PRIMARY KEY,
                code TEXT NOT NULL UNIQUE,
                owner_email TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS async_rx_referral_usages (
                id TEXT PRIMARY KEY,
                referral_code_id TEXT NOT NULL,
                used_by_email TEXT NOT NULL,
                intake_id TEXT NOT NULL,
                discount_cents INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                UNIQUE(referral_code_id, used_by_email)
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS async_rx_intakes (
                id TEXT PRIMARY KEY,
                lookup_token TEXT UNIQUE,
                email TEXT NOT NULL,
                phone TEXT,
                state TEXT NOT NULL,
                category TEXT NOT NULL,
                medication_category TEXT,
                pharmacy_preference TEXT,
                selected_pharmacy TEXT,
                base_price_cents INTEGER NOT NULL,
                discount_cents INTEGER NOT NULL,
                final_price_cents INTEGER NOT NULL,
                referral_code_used TEXT,
                patient_referral_code TEXT NOT NULL,
                florida_resident_confirmed INTEGER NOT NULL,
                consent_given INTEGER NOT NULL,
                medical_answers TEXT,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS async_rx_referral_credits (
                id TEXT PRIMARY KEY,
                referrer_email TEXT NOT NULL,
                referred_email TEXT NOT NULL,
                intake_id TEXT NOT NULL UNIQUE,
                credit_cents INTEGER NOT NULL,
                created_at TEXT NOT NULL
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS patient_credits (
                id TEXT PRIMARY KEY,
                email TEXT NOT NULL,
                amount_cents INTEGER NOT NULL,
                reason TEXT NOT NULL,
                source_intake_id TEXT UNIQUE,
                referred_email TEXT,
                created_at TEXT NOT NULL
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS async_rx_payments (
                id TEXT PRIMARY KEY,
                intake_id TEXT NOT NULL,
                email TEXT NOT NULL,
                product_type TEXT NOT NULL,
                category TEXT NOT NULL,
                amount_cents INTEGER NOT NULL,
                currency TEXT NOT NULL,
                status TEXT NOT NULL,
                stripe_checkout_session_id TEXT UNIQUE,
                stripe_payment_intent_id TEXT,
                stripe_charge_id TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS stripe_webhook_events (
                event_id TEXT PRIMARY KEY,
                event_type TEXT NOT NULL,
                processed_at TEXT NOT NULL
            )
            """,
        ]
        for statement in statements:
            _execute(conn, statement)
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_referral_codes_code ON async_rx_referral_codes (code)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_referral_codes_email ON async_rx_referral_codes (owner_email)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_referral_usages_code ON async_rx_referral_usages (referral_code_id)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_referral_credits_referrer ON async_rx_referral_credits (referrer_email)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_patient_credits_email ON patient_credits (email)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_intakes_email ON async_rx_intakes (email)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_intakes_lookup ON async_rx_intakes (lookup_token)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_async_rx_payments_intake ON async_rx_payments (intake_id)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_async_rx_payments_email ON async_rx_payments (email)")
        _execute(conn, "CREATE INDEX IF NOT EXISTS idx_async_rx_payments_pi ON async_rx_payments (stripe_payment_intent_id)")
        conn.commit()
        try:
            _execute(conn, "ALTER TABLE async_rx_intakes ADD COLUMN payment_status TEXT")
            conn.commit()
        except Exception:
            try:
                conn.rollback()
            except Exception:
                pass
        try:
            _execute(conn, "ALTER TABLE async_rx_intakes ADD COLUMN clinician_status TEXT")
            conn.commit()
        except Exception:
            try:
                conn.rollback()
            except Exception:
                pass
        try:
            _execute(conn, "CREATE UNIQUE INDEX IF NOT EXISTS idx_referral_usages_email ON async_rx_referral_usages (used_by_email)")
            conn.commit()
        except Exception:
            try:
                conn.rollback()
            except Exception:
                pass
            logger.warning(
                "Could not create unique referral-usage email index; falling back to a non-unique lookup index"
            )
            _execute(
                conn,
                "CREATE INDEX IF NOT EXISTS idx_referral_usages_email_lookup ON async_rx_referral_usages (used_by_email)",
            )
            conn.commit()
    finally:
        conn.close()


ASYNC_RX_PRICING = {
    "glp1": {"name": "Branded Self-Pay GLP-1", "price_cents": 4900, "description": "LillyDirect/NovoCare GLP-1 async visit"},
    "hair_loss": {"name": "Hair Loss", "price_cents": 4900, "description": "Finasteride/Minoxidil async visit"},
    "ed": {"name": "Erectile Dysfunction", "price_cents": 4900, "description": "Tadalafil/Sildenafil async visit"},
    "acne": {"name": "Acne Treatment", "price_cents": 4900, "description": "Tretinoin async visit"},
    "refill": {"name": "90-Day Maintenance Refill", "price_cents": 3900, "description": "Simple refill for existing prescriptions"},
    "multi_med": {"name": "Multi-Medication Bundle", "price_cents": 6900, "description": "Bundle multiple medications in one visit"},
}

REFERRAL_DISCOUNT_CENTS = 1500

CATEGORY_MEDICATIONS = {
    "glp1": {"semaglutide", "tirzepatide"},
    "hair_loss": {"finasteride", "minoxidil"},
    "ed": {"tadalafil", "sildenafil"},
    "acne": {"tretinoin"},
}

REQUIRED_CLINICAL_ANSWERS = {
    "glp1": (
        "weight_lbs",
        "height_in",
        "diabetes",
        "thyroid_history",
        "pancreatitis_history",
        "medical_history",
        "current_medications",
        "allergies",
    ),
    "hair_loss": (
        "duration",
        "prior_treatment",
        "scalp_condition",
        "medical_history",
        "current_medications",
        "allergies",
    ),
    "ed": (
        "nitrate_use",
        "heart_condition",
        "medical_history",
        "current_medications",
        "allergies",
    ),
    "acne": (
        "current_treatment",
        "pregnant_or_planning",
        "medical_history",
        "current_medications",
        "allergies",
    ),
    "refill": (
        "medication_name",
        "last_fill",
        "condition_changed",
        "medical_history",
        "current_medications",
        "allergies",
    ),
    "multi_med": (
        "medications",
        "reason",
        "medical_history",
        "current_medications",
        "allergies",
    ),
}

YES_NO_ANSWERS = {
    "diabetes",
    "thyroid_history",
    "pancreatitis_history",
    "nitrate_use",
    "heart_condition",
    "pregnant_or_planning",
    "condition_changed",
}


def _answer_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "yes" if value else "no"
    return str(value).strip()


def validate_clinical_intake(
    category: str,
    medication_category: Optional[str],
    medical_answers: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    """Require category-specific clinical answers and a medication choice."""
    answers = medical_answers if isinstance(medical_answers, dict) else {}
    missing = [
        key
        for key in REQUIRED_CLINICAL_ANSWERS.get(category, ())
        if not _answer_text(answers.get(key))
    ]
    if missing:
        return {
            "success": False,
            "error": "clinical_answers_required",
            "message": "Clinical questionnaire answers are required before review.",
        }

    for key in YES_NO_ANSWERS:
        if key in REQUIRED_CLINICAL_ANSWERS.get(category, ()):
            value = _answer_text(answers.get(key)).lower()
            if value not in {"yes", "no", "true", "false"}:
                return {
                    "success": False,
                    "error": "clinical_answers_invalid",
                    "message": "Yes/no clinical answers must be yes or no.",
                }

    try:
        encoded_answers = json.dumps(answers)
    except (TypeError, ValueError):
        return {
            "success": False,
            "error": "clinical_answers_invalid",
            "message": "Clinical questionnaire answers could not be stored.",
        }
    if len(encoded_answers) > MAX_MEDICAL_ANSWERS_CHARS:
        return {
            "success": False,
            "error": "clinical_answers_too_large",
            "message": "Clinical questionnaire answers are too large.",
        }

    medication = (medication_category or "").strip().lower()
    if not medication:
        medication = _answer_text(answers.get("medication_name") or answers.get("medications")).lower()
    if not medication:
        return {
            "success": False,
            "error": "medication_required",
            "message": "A preferred medication is required.",
        }

    allowed = CATEGORY_MEDICATIONS.get(category)
    if allowed and medication not in allowed:
        return {
            "success": False,
            "error": "invalid_medication",
            "message": "Choose a medication offered for this visit type.",
        }

    return {"success": True, "medication_category": medication}

CASH_PHARMACIES = [
    {"id": "costplus", "name": "Cost Plus Drugs", "description": "Mark Cuban's transparent pharmacy pricing"},
    {"id": "amazon", "name": "Amazon Pharmacy / RxPass", "description": "$5/month for eligible generics"},
    {"id": "healthwarehouse", "name": "HealthWarehouse", "description": "Licensed, low-cost online pharmacy"},
    {"id": "lillydirect", "name": "LillyDirect Zepbound", "description": "Direct from Lilly for branded GLP-1 vials"},
    {"id": "novocare", "name": "NovoCare Wegovy", "description": "Novo Nordisk patient savings program"},
    {"id": "local", "name": "Local Florida Pharmacy", "description": "Your preferred local pharmacy"},
]


def get_pricing_catalog() -> Dict[str, Any]:
    return {
        "categories": ASYNC_RX_PRICING,
        "referral_discount_cents": REFERRAL_DISCOUNT_CENTS,
        "cash_pharmacies": CASH_PHARMACIES,
        "medai_pass": {
            "price_cents": 900,
            "interval": "month",
            "features": ["AI lab interpretation", "Apple Health/Hume sync", "Refill reminders", "Caregiver sharing"],
            "cancel_policy": "1-click cancel anytime",
        },
    }


def validate_referral_code(code: str, patient_email: Optional[str] = None) -> Dict[str, Any]:
    """Validate a referral code. Returns {valid: bool, ...}

    When patient_email is provided, also apply self-referral, reuse, and first-visit rules
    so the intake form can preview the same price the server will charge.
    """
    if not code or not isinstance(code, str):
        return {"valid": False, "reason": "empty_code"}
    code = code.strip().upper()
    if len(code) < 4:
        return {"valid": False, "reason": "invalid_format"}

    conn = _get_conn()
    try:
        row = _fetchone(conn, "SELECT * FROM async_rx_referral_codes WHERE code = ?", (code,))
        if not row:
            return {"valid": False, "reason": "not_found"}
        result = {
            "valid": True,
            "code": row["code"],
            "discount_cents": REFERRAL_DISCOUNT_CENTS,
            "discount_display": f"${REFERRAL_DISCOUNT_CENTS / 100:.0f} off",
        }
    finally:
        conn.close()

    email = (patient_email or "").strip().lower()
    if email and "@" in email:
        eligibility = check_referral_eligibility(code, email)
        if not eligibility.get("eligible"):
            # Do not leak whether this email already has an intake, owns a code, or used one.
            return {
                "valid": False,
                "reason": "not_eligible",
                "code": code,
            }
    return result


def get_or_create_referral_code(email: str) -> Dict[str, Any]:
    """Get existing or create new referral code for an email."""
    email = email.strip().lower()
    conn = _get_conn()
    try:
        existing = _fetchone(
            conn,
            "SELECT * FROM async_rx_referral_codes WHERE lower(owner_email) = ?",
            (email,),
        )
        if existing:
            return {"code": existing["code"], "created": False}
        
        code = _new_referral_code()
        while _fetchone(conn, "SELECT id FROM async_rx_referral_codes WHERE code = ?", (code,)):
            code = _new_referral_code()
        
        _execute(
            conn,
            "INSERT INTO async_rx_referral_codes (id, code, owner_email, created_at) VALUES (?, ?, ?, ?)",
            (_new_id(), code, email, _now()),
        )
        conn.commit()
        return {"code": code, "created": True}
    finally:
        conn.close()


def stripe_payments_required() -> bool:
    """True when live card checkout is configured for async Rx visits."""
    return bool((os.environ.get("STRIPE_SECRET_KEY") or "").strip())


def check_referral_eligibility(
    referrer_code: str,
    patient_email: str,
    conn=None,
) -> Dict[str, Any]:
    """Check if patient can use this referral code.

    Blocks self-referral, reuse, and any discount after the patient's first intake.
    When Stripe checkout is enabled, a paid visit or another unpaid discounted
    intake for the same email consumes first-visit eligibility.
    """
    if not referrer_code:
        return {"eligible": True, "discount_cents": 0, "reason": "no_code"}

    referrer_code = referrer_code.strip().upper()
    patient_email = patient_email.strip().lower()
    owns_conn = conn is None
    if owns_conn:
        conn = _get_conn()
    try:
        code_row = _fetchone(
            conn,
            "SELECT * FROM async_rx_referral_codes WHERE code = ?",
            (referrer_code,),
        )
        if not code_row:
            return {"eligible": False, "discount_cents": 0, "reason": "invalid_code"}

        if code_row["owner_email"].lower() == patient_email:
            return {"eligible": False, "discount_cents": 0, "reason": "self_referral"}

        existing_use = _fetchone(
            conn,
            """
            SELECT id FROM async_rx_referral_usages
            WHERE lower(used_by_email) = ?
            """,
            (patient_email,),
        )
        if existing_use:
            return {"eligible": False, "discount_cents": 0, "reason": "already_used"}

        if stripe_payments_required():
            prior_intake = _fetchone(
                conn,
                """
                SELECT id FROM async_rx_intakes
                WHERE lower(email) = ?
                  AND (
                    lower(COALESCE(payment_status, 'unpaid')) IN ('paid', 'refunded', 'partially_refunded')
                    OR COALESCE(discount_cents, 0) > 0
                  )
                """,
                (patient_email,),
            )
        else:
            prior_intake = _fetchone(
                conn,
                "SELECT id FROM async_rx_intakes WHERE lower(email) = ?",
                (patient_email,),
            )
        if prior_intake:
            return {"eligible": False, "discount_cents": 0, "reason": "not_first_visit"}

        return {
            "eligible": True,
            "discount_cents": REFERRAL_DISCOUNT_CENTS,
            "referral_code_id": code_row["id"],
            "referrer_email": code_row["owner_email"],
        }
    finally:
        if owns_conn:
            conn.close()


def calculate_visit_price(
    category: str,
    referral_code: Optional[str],
    patient_email: str,
) -> Dict[str, Any]:
    """Calculate the final price for a visit, applying referral discount if eligible."""
    if category not in ASYNC_RX_PRICING:
        return {"error": "invalid_category", "valid": False}
    
    base_price = ASYNC_RX_PRICING[category]["price_cents"]
    
    if not referral_code:
        return {
            "valid": True,
            "base_price_cents": base_price,
            "discount_cents": 0,
            "final_price_cents": base_price,
            "referral_applied": False,
        }
    
    eligibility = check_referral_eligibility(referral_code, patient_email)
    discount = eligibility.get("discount_cents", 0) if eligibility.get("eligible") else 0
    final = max(0, base_price - discount)

    return {
        "valid": True,
        "base_price_cents": base_price,
        "discount_cents": discount,
        "final_price_cents": final,
        "referral_applied": discount > 0,
        "referral_eligibility": eligibility,
    }


def _serialize_patient_intake(conn, email: str) -> None:
    """Serialize first-visit and referral checks for one email on Postgres."""
    if _use_pg():
        _execute(conn, "SELECT pg_advisory_xact_lock(hashtext(?))", (email,))


def _is_unique_violation(exc: Exception) -> bool:
    name = type(exc).__name__
    if name in {"IntegrityError", "UniqueViolation"}:
        return True
    message = str(exc).lower()
    return "unique" in message or "duplicate" in message


def submit_intake(
    email: str,
    phone: Optional[str],
    state: str,
    category: str,
    medication_category: Optional[str],
    pharmacy_preference: Optional[str],
    selected_pharmacy: Optional[str],
    florida_resident_confirmed: bool,
    consent_given: bool,
    medical_answers: Optional[Dict[str, Any]],
    referral_code: Optional[str],
) -> Dict[str, Any]:
    """Submit an async Rx intake. Server computes price from category."""
    if category not in ASYNC_RX_PRICING:
        return {"success": False, "error": "invalid_category"}
    
    if state.upper() != "FL":
        return {"success": False, "error": "florida_only", "message": "MedAI Async Rx is currently available only in Florida."}
    
    if not florida_resident_confirmed:
        return {"success": False, "error": "residency_required", "message": "Florida residency confirmation is required."}
    
    if not consent_given:
        return {"success": False, "error": "consent_required", "message": "Patient consent is required to proceed."}

    clinical = validate_clinical_intake(category, medication_category, medical_answers)
    if not clinical.get("success"):
        return clinical
    medication_category = clinical["medication_category"]
    
    email = email.strip().lower()
    if not email or "@" not in email:
        return {"success": False, "error": "invalid_email"}
    
    if category not in ASYNC_RX_PRICING:
        return {"success": False, "error": "invalid_category"}

    patient_referral = get_or_create_referral_code(email)
    base_price = ASYNC_RX_PRICING[category]["price_cents"]

    conn = _get_conn()
    try:
        if not _use_pg():
            conn.isolation_level = None
            conn.execute("BEGIN IMMEDIATE")
        else:
            _serialize_patient_intake(conn, email)

        eligibility = {"eligible": False, "discount_cents": 0, "reason": "no_code"}
        if referral_code:
            eligibility = check_referral_eligibility(referral_code, email, conn=conn)
        discount = eligibility.get("discount_cents", 0) if eligibility.get("eligible") else 0
        final_price = max(0, base_price - discount)
        referral_applied = discount > 0

        intake_id = _new_id()
        lookup_token = secrets.token_urlsafe(32)
        now = _now()
        payments_required = stripe_payments_required()
        intake_status = "awaiting_payment" if payments_required else "pending_review"

        _execute(
            conn,
            """
            INSERT INTO async_rx_intakes (
                id, lookup_token, email, phone, state, category, medication_category,
                pharmacy_preference, selected_pharmacy, base_price_cents, discount_cents,
                final_price_cents, referral_code_used, patient_referral_code,
                florida_resident_confirmed, consent_given, medical_answers, status,
                payment_status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                intake_id,
                lookup_token,
                email,
                phone,
                state.upper(),
                category,
                medication_category,
                pharmacy_preference,
                selected_pharmacy,
                base_price,
                discount,
                final_price,
                referral_code.strip().upper() if referral_code else None,
                patient_referral["code"],
                1 if florida_resident_confirmed else 0,
                1 if consent_given else 0,
                json.dumps(medical_answers) if medical_answers else None,
                intake_status,
                "unpaid",
                now,
                now,
            ),
        )

        if referral_applied and eligibility.get("referral_code_id") and not payments_required:
            recorded = _record_referral_usage_and_credit(
                conn,
                referral_code_id=eligibility["referral_code_id"],
                referrer_email=eligibility.get("referrer_email"),
                patient_email=email,
                intake_id=intake_id,
                discount_cents=discount,
                now=now,
            )
            if not recorded:
                discount = 0
                final_price = base_price
                referral_applied = False
                _execute(
                    conn,
                    """
                    UPDATE async_rx_intakes
                    SET discount_cents = ?, final_price_cents = ?, referral_code_used = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (0, base_price, None, now, intake_id),
                )

        conn.commit()

        return {
            "success": True,
            "intake_id": intake_id,
            "lookup_token": lookup_token,
            "category": category,
            "category_name": ASYNC_RX_PRICING[category]["name"],
            "base_price_cents": base_price,
            "discount_cents": discount,
            "final_price_cents": final_price,
            "referral_applied": referral_applied,
            "your_referral_code": patient_referral["code"],
            "status": intake_status,
            "payment_status": "unpaid",
            "message": f"Your async Rx request has been submitted. Complete payment of ${final_price / 100:.2f} to send it for clinician review.",
        }
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        raise
    finally:
        conn.close()


LOOKUP_TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{20,128}$")
CLINICIAN_STATUSES = ("pending_review", "prescribed", "not_prescribed", "needs_info")


def lookup_token_is_well_formed(lookup_token: str) -> bool:
    return bool(lookup_token and LOOKUP_TOKEN_RE.match(lookup_token))


def _pharmacy_label(pharmacy_id: Optional[str]) -> Optional[str]:
    if not pharmacy_id:
        return None
    for item in CASH_PHARMACIES:
        if item["id"] == pharmacy_id:
            return item["name"]
    return None


def get_intake_by_token(lookup_token: str) -> Optional[Dict[str, Any]]:
    """Get intake by lookup token (used for confirmation page)."""
    if not lookup_token_is_well_formed(lookup_token):
        return None
    conn = _get_conn()
    try:
        row = _fetchone(
            conn,
            """
            SELECT id, category, final_price_cents, patient_referral_code, status, payment_status,
                   created_at, selected_pharmacy, clinician_status
            FROM async_rx_intakes WHERE lookup_token = ?
            """,
            (lookup_token,),
        )
        if not row:
            return None
        pharmacy_id = row.get("selected_pharmacy") or None
        clinician_status = (row.get("clinician_status") or "pending_review").strip() or "pending_review"
        if clinician_status not in CLINICIAN_STATUSES:
            clinician_status = "pending_review"
        return {
            "intake_id": row["id"],
            "category": row["category"],
            "category_name": ASYNC_RX_PRICING.get(row["category"], {}).get("name", row["category"]),
            "final_price_cents": row["final_price_cents"],
            "your_referral_code": row["patient_referral_code"],
            "status": row["status"],
            "payment_status": row.get("payment_status") or "unpaid",
            "submitted_at": row["created_at"],
            "selected_pharmacy": pharmacy_id,
            "pharmacy_name": _pharmacy_label(pharmacy_id),
            "clinician_status": clinician_status,
        }
    finally:
        conn.close()


def update_clinician_status(intake_id: str, clinician_status: str) -> Optional[Dict[str, Any]]:
    """Admin-only clinician decision update. Does not change payment fields."""
    status = (clinician_status or "").strip().lower()
    if status not in CLINICIAN_STATUSES:
        return None
    if not intake_id or len(intake_id) > 64:
        return None
    init_async_rx_schema()
    conn = _get_conn()
    try:
        row = _fetchone(conn, "SELECT id FROM async_rx_intakes WHERE id = ?", (intake_id,))
        if not row:
            return None
        _execute(
            conn,
            "UPDATE async_rx_intakes SET clinician_status = ?, updated_at = ? WHERE id = ?",
            (status, _now(), intake_id),
        )
        conn.commit()
        return {"intake_id": intake_id, "clinician_status": status}
    finally:
        conn.close()


def ensure_checkout_referral_price(intake_id: str, lookup_token: str) -> Optional[Dict[str, Any]]:
    """Re-check a stored referral discount before charging an unpaid intake."""
    intake = get_intake_for_checkout(intake_id, lookup_token)
    if not intake:
        return None
    if int(intake.get("discount_cents") or 0) <= 0 or not stripe_payments_required():
        return intake

    conn = _get_conn()
    try:
        if not _use_pg():
            conn.isolation_level = None
            conn.execute("BEGIN IMMEDIATE")
        else:
            _serialize_patient_intake(conn, intake["email"])
        row = _fetchone(
            conn,
            """
            SELECT id, email, created_at, discount_cents, base_price_cents, payment_status
            FROM async_rx_intakes
            WHERE id = ? AND lookup_token = ?
            """,
            (intake_id, lookup_token),
        )
        if not row:
            return None
        if (row.get("payment_status") or "").lower() in {"paid", "refunded", "partially_refunded"}:
            conn.commit()
            return get_intake_for_checkout(intake_id, lookup_token)
        email = (row.get("email") or "").strip().lower()
        paid_other = _fetchone(
            conn,
            """
            SELECT id FROM async_rx_intakes
            WHERE lower(email) = ?
              AND id != ?
              AND lower(COALESCE(payment_status, 'unpaid')) IN ('paid', 'refunded', 'partially_refunded')
            """,
            (email, intake_id),
        )
        existing_use = _fetchone(
            conn,
            "SELECT id FROM async_rx_referral_usages WHERE lower(used_by_email) = ?",
            (email,),
        )
        earlier_discount = _fetchone(
            conn,
            """
            SELECT id FROM async_rx_intakes
            WHERE lower(email) = ?
              AND id != ?
              AND COALESCE(discount_cents, 0) > 0
              AND created_at <= ?
            """,
            (email, intake_id, row.get("created_at")),
        )
        if paid_other or existing_use or earlier_discount:
            _execute(
                conn,
                """
                UPDATE async_rx_intakes
                SET discount_cents = 0,
                    final_price_cents = base_price_cents,
                    referral_code_used = NULL,
                    updated_at = ?
                WHERE id = ?
                """,
                (_now(), intake_id),
            )
        conn.commit()
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        raise
    finally:
        conn.close()
    return get_intake_for_checkout(intake_id, lookup_token)


def get_intake_for_checkout(intake_id: str, lookup_token: str) -> Optional[Dict[str, Any]]:
    """Load an intake when both the id and lookup token match."""
    if not intake_id or not lookup_token:
        return None
    conn = _get_conn()
    try:
        row = _fetchone(
            conn,
            """
            SELECT id, lookup_token, email, category, base_price_cents, discount_cents,
                   final_price_cents, status, payment_status
            FROM async_rx_intakes
            WHERE id = ? AND lookup_token = ?
            """,
            (intake_id, lookup_token),
        )
        if not row:
            return None
        return {
            "intake_id": row["id"],
            "email": row["email"],
            "category": row["category"],
            "base_price_cents": row["base_price_cents"],
            "discount_cents": row["discount_cents"],
            "final_price_cents": row["final_price_cents"],
            "status": row["status"],
            "payment_status": row.get("payment_status") or "unpaid",
        }
    finally:
        conn.close()


def _record_referral_usage_and_credit(
    conn,
    *,
    referral_code_id: str,
    referrer_email: Optional[str],
    patient_email: str,
    intake_id: str,
    discount_cents: int,
    now: str,
) -> bool:
    """Insert referral usage and referrer credit. Returns False on unique reuse."""
    _execute(conn, "SAVEPOINT referral_usage")
    try:
        _execute(
            conn,
            """
            INSERT INTO async_rx_referral_usages (id, referral_code_id, used_by_email, intake_id, discount_cents, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                _new_id(),
                referral_code_id,
                patient_email,
                intake_id,
                discount_cents,
                now,
            ),
        )
        cleaned_referrer = (referrer_email or "").strip().lower()
        if cleaned_referrer:
            existing_credit = _fetchone(
                conn,
                "SELECT id FROM async_rx_referral_credits WHERE intake_id = ?",
                (intake_id,),
            )
            if not existing_credit:
                _execute(
                    conn,
                    """
                    INSERT INTO async_rx_referral_credits (
                        id, referrer_email, referred_email, intake_id, credit_cents, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        _new_id(),
                        cleaned_referrer,
                        patient_email,
                        intake_id,
                        REFERRAL_DISCOUNT_CENTS,
                        now,
                    ),
                )
                _execute(
                    conn,
                    """
                    INSERT INTO patient_credits (
                        id, email, amount_cents, reason, source_intake_id, referred_email, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        _new_id(),
                        cleaned_referrer,
                        REFERRAL_DISCOUNT_CENTS,
                        "referral_reward",
                        intake_id,
                        patient_email,
                        now,
                    ),
                )
        _execute(conn, "RELEASE SAVEPOINT referral_usage")
        return True
    except Exception as exc:
        if not _is_unique_violation(exc):
            raise
        _execute(conn, "ROLLBACK TO SAVEPOINT referral_usage")
        return False


def grant_referral_reward_for_paid_intake(intake_id: str) -> bool:
    """Idempotently record referral usage and referrer credit after payment succeeds."""
    if not intake_id:
        return False
    init_async_rx_schema()
    conn = _get_conn()
    try:
        intake = _fetchone(
            conn,
            """
            SELECT id, email, discount_cents, referral_code_used, payment_status
            FROM async_rx_intakes WHERE id = ?
            """,
            (intake_id,),
        )
        if not intake:
            return False
        if (intake.get("payment_status") or "").lower() not in {"paid", "partially_refunded", "refunded"}:
            return False
        referral_code = (intake.get("referral_code_used") or "").strip().upper()
        discount_cents = int(intake.get("discount_cents") or 0)
        if not referral_code or discount_cents <= 0:
            return False
        existing_credit = _fetchone(
            conn,
            "SELECT id FROM async_rx_referral_credits WHERE intake_id = ?",
            (intake_id,),
        )
        existing_use = _fetchone(
            conn,
            "SELECT id FROM async_rx_referral_usages WHERE intake_id = ?",
            (intake_id,),
        )
        if existing_credit and existing_use:
            return True
        code_row = _fetchone(
            conn,
            "SELECT * FROM async_rx_referral_codes WHERE code = ?",
            (referral_code,),
        )
        if not code_row:
            return False
        recorded = _record_referral_usage_and_credit(
            conn,
            referral_code_id=code_row["id"],
            referrer_email=code_row.get("owner_email"),
            patient_email=(intake.get("email") or "").strip().lower(),
            intake_id=intake_id,
            discount_cents=discount_cents,
            now=_now(),
        )
        conn.commit()
        return recorded
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        raise
    finally:
        conn.close()


def get_referral_credit_cents(email: str) -> int:
    """Return unused recorded referral credit for a referrer email."""
    email = (email or "").strip().lower()
    if not email:
        return 0
    conn = _get_conn()
    try:
        row = _fetchone(
            conn,
            "SELECT COALESCE(SUM(amount_cents), 0) AS total FROM patient_credits WHERE lower(email) = ?",
            (email,),
        )
        total = int((row or {}).get("total") or 0)
        # New rewards are written to both tables. Count legacy rows only when
        # they were never copied into patient_credits, so mixed balances add up
        # without double-counting the same intake.
        legacy = _fetchone(
            conn,
            """
            SELECT COALESCE(SUM(c.credit_cents), 0) AS total
            FROM async_rx_referral_credits c
            WHERE lower(c.referrer_email) = ?
              AND NOT EXISTS (
                  SELECT 1 FROM patient_credits p
                  WHERE p.source_intake_id = c.intake_id
              )
            """,
            (email,),
        )
        return total + int((legacy or {}).get("total") or 0)
    finally:
        conn.close()


def delete_intakes_for_email(email: str) -> int:
    """Delete email-keyed async Rx rows after the caller has confirmed a verified account.

    Account deletion must not call this for unverified or legacy users: public
    intake stores questionnaires and payments by email without proving ownership.
    """
    email = email.strip().lower()
    if not email:
        return 0
    init_async_rx_schema()
    conn = _get_conn()
    try:
        result = _execute(conn, "DELETE FROM async_rx_intakes WHERE lower(email) = ?", (email,))
        count = result.rowcount if hasattr(result, "rowcount") else 0
        _execute(conn, "DELETE FROM async_rx_payments WHERE lower(email) = ?", (email,))
        _execute(conn, "DELETE FROM async_rx_referral_codes WHERE lower(owner_email) = ?", (email,))
        _execute(conn, "DELETE FROM async_rx_referral_usages WHERE lower(used_by_email) = ?", (email,))
        _execute(
            conn,
            "DELETE FROM async_rx_referral_credits WHERE lower(referrer_email) = ? OR lower(referred_email) = ?",
            (email, email),
        )
        _execute(
            conn,
            "DELETE FROM patient_credits WHERE lower(email) = ? OR lower(referred_email) = ?",
            (email, email),
        )
        conn.commit()
        return count
    finally:
        conn.close()
