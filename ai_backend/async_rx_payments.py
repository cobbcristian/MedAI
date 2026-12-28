"""Stripe Checkout and webhook handling for Florida async Rx visits."""
from __future__ import annotations

import logging
import os
import secrets
import string
from typing import Any, Dict, Optional
from urllib.parse import urlencode, urlparse, urlunparse, parse_qsl

from stripe import SignatureVerificationError, StripeClient, Webhook

from async_rx_store import (
    ASYNC_RX_PRICING,
    _execute,
    _fetchall,
    _fetchone,
    _get_conn,
    _new_id,
    _now,
    _use_pg,
    get_intake_for_checkout,
    grant_referral_reward_for_paid_intake,
    init_async_rx_schema,
)

logger = logging.getLogger("medai")

PRODUCT_BY_CATEGORY = {
    "glp1": "visit",
    "hair_loss": "visit",
    "ed": "visit",
    "acne": "visit",
    "refill": "refill",
    "multi_med": "bundle",
}

PRICE_ENV_BY_PRODUCT = {
    "visit": "STRIPE_PRICE_VISIT",
    "refill": "STRIPE_PRICE_REFILL",
    "bundle": "STRIPE_PRICE_BUNDLE",
}

PRODUCT_ENV_BY_PRODUCT = {
    "visit": "STRIPE_PRODUCT_VISIT",
    "refill": "STRIPE_PRODUCT_REFILL",
    "bundle": "STRIPE_PRODUCT_BUNDLE",
}

DEFAULT_PRICE_IDS = {
    "visit": "price_1UrSPiPEEKm3504OBKsNNCVp",
    "refill": "price_1UrSQ6PEEKm3504OYxTX4xgT",
    "bundle": "price_1UrSQJPEEKm3504OvRyaSf1m",
}

DEFAULT_PRODUCT_IDS = {
    "visit": "prod_VtEtuen2YAeeGS",
    "refill": "prod_VtEtCcjAhL7UUa",
    "bundle": "prod_VtEu9pvX3R7lzD",
}

PRODUCT_NAMES = {
    "visit": "MedAI Async Rx Visit",
    "refill": "MedAI Prescription Refill",
    "bundle": "MedAI Visit + Refill Bundle",
}

HANDLED_WEBHOOK_EVENTS = {
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "checkout.session.async_payment_failed",
    "payment_intent.succeeded",
    "payment_intent.payment_failed",
    "charge.refunded",
}

PAID_STATUSES = {"paid", "refunded", "partially_refunded"}
SETTLED_PAYMENT_STATUSES = {"paid", "refunded", "partially_refunded"}


def stripe_secret_key() -> str:
    return (os.environ.get("STRIPE_SECRET_KEY") or "").strip()


def stripe_webhook_secret() -> str:
    return (os.environ.get("STRIPE_WEBHOOK_SECRET") or "").strip()


def stripe_configured() -> bool:
    return bool(stripe_secret_key())


def get_stripe_client() -> Optional[StripeClient]:
    key = stripe_secret_key()
    if not key:
        return None
    return StripeClient(key)


def product_type_for_category(category: str) -> str:
    product_type = PRODUCT_BY_CATEGORY.get((category or "").strip().lower())
    if not product_type:
        raise ValueError("Unknown async Rx category")
    return product_type


def price_id_for_product(product_type: str) -> str:
    env_name = PRICE_ENV_BY_PRODUCT[product_type]
    return (os.environ.get(env_name) or DEFAULT_PRICE_IDS[product_type]).strip()


def product_id_for_product(product_type: str) -> str:
    env_name = PRODUCT_ENV_BY_PRODUCT[product_type]
    return (os.environ.get(env_name) or DEFAULT_PRODUCT_IDS[product_type]).strip()


def frontend_base_url() -> str:
    return (
        os.environ.get("FRONTEND_URL")
        or os.environ.get("PUBLIC_WEB_URL")
        or "https://medai-rho.vercel.app"
    ).rstrip("/")


def _append_query(url: str, params: Dict[str, str]) -> str:
    parsed = urlparse(url)
    query = dict(parse_qsl(parsed.query, keep_blank_values=True))
    query.update({key: value for key, value in params.items() if value})
    return urlunparse(parsed._replace(query=urlencode(query, safe="{}")))


def checkout_success_url(intake_id: str) -> str:
    base = (os.environ.get("STRIPE_SUCCESS_URL") or f"{frontend_base_url()}/intake/payment/success").strip()
    return _append_query(
        base,
        {
            "session_id": "{CHECKOUT_SESSION_ID}",
            "intake_id": intake_id,
        },
    )


def checkout_cancel_url(intake_id: str, category: str) -> str:
    base = (os.environ.get("STRIPE_CANCEL_URL") or f"{frontend_base_url()}/intake/payment/cancel").strip()
    return _append_query(
        base,
        {
            "intake_id": intake_id,
            "category": category,
        },
    )


def _integration_identifier() -> str:
    suffix = "".join(secrets.choice(string.ascii_lowercase) for _ in range(8))
    return f"medai_async_rx_{suffix}"


def _stripe_dict(obj: Any) -> Dict[str, Any]:
    if obj is None:
        return {}
    if isinstance(obj, dict):
        return obj
    if hasattr(obj, "to_dict"):
        converted = obj.to_dict()
        return converted if isinstance(converted, dict) else {}
    return {}


def _line_items(product_type: str, amount_cents: int, catalog_cents: int) -> list:
    if amount_cents == catalog_cents:
        return [{"price": price_id_for_product(product_type), "quantity": 1}]
    return [
        {
            "quantity": 1,
            "price_data": {
                "currency": "usd",
                "unit_amount": amount_cents,
                "product": product_id_for_product(product_type),
            },
        }
    ]


def _payment_view(row: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "payment_id": row["id"],
        "intake_id": row["intake_id"],
        "product_type": row["product_type"],
        "category": row["category"],
        "amount_cents": row["amount_cents"],
        "currency": row["currency"],
        "status": row["status"],
        "stripe_checkout_session_id": row.get("stripe_checkout_session_id"),
        "stripe_payment_intent_id": row.get("stripe_payment_intent_id"),
    }


def get_payment_by_session(session_id: str) -> Optional[Dict[str, Any]]:
    if not session_id:
        return None
    init_async_rx_schema()
    conn = _get_conn()
    try:
        return _fetchone(
            conn,
            "SELECT * FROM async_rx_payments WHERE stripe_checkout_session_id = ?",
            (session_id,),
        )
    finally:
        conn.close()


def get_latest_payment_for_intake(intake_id: str) -> Optional[Dict[str, Any]]:
    if not intake_id:
        return None
    init_async_rx_schema()
    conn = _get_conn()
    try:
        return _fetchone(
            conn,
            """
            SELECT * FROM async_rx_payments
            WHERE intake_id = ?
            ORDER BY created_at DESC
            """,
            (intake_id,),
        )
    finally:
        conn.close()


def get_settled_payment_for_intake(intake_id: str) -> Optional[Dict[str, Any]]:
    if not intake_id:
        return None
    init_async_rx_schema()
    conn = _get_conn()
    try:
        return _fetchone(
            conn,
            """
            SELECT * FROM async_rx_payments
            WHERE intake_id = ?
              AND lower(COALESCE(status, '')) IN ('paid', 'refunded', 'partially_refunded')
            ORDER BY created_at DESC
            """,
            (intake_id,),
        )
    finally:
        conn.close()


def get_payment_by_id(payment_id: str) -> Optional[Dict[str, Any]]:
    if not payment_id:
        return None
    init_async_rx_schema()
    conn = _get_conn()
    try:
        return _fetchone(conn, "SELECT * FROM async_rx_payments WHERE id = ?", (payment_id,))
    finally:
        conn.close()


def _find_payment(
    conn,
    *,
    session_id: Optional[str] = None,
    payment_intent_id: Optional[str] = None,
    charge_id: Optional[str] = None,
    payment_id: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    if session_id:
        row = _fetchone(
            conn,
            "SELECT * FROM async_rx_payments WHERE stripe_checkout_session_id = ?",
            (session_id,),
        )
        if row:
            return row
    if payment_intent_id:
        row = _fetchone(
            conn,
            """
            SELECT * FROM async_rx_payments
            WHERE stripe_payment_intent_id = ?
            ORDER BY created_at DESC
            """,
            (payment_intent_id,),
        )
        if row:
            return row
    if charge_id:
        row = _fetchone(
            conn,
            """
            SELECT * FROM async_rx_payments
            WHERE stripe_charge_id = ?
            ORDER BY created_at DESC
            """,
            (charge_id,),
        )
        if row:
            return row
    if payment_id:
        return _fetchone(conn, "SELECT * FROM async_rx_payments WHERE id = ?", (payment_id,))
    return None


def _begin_payment_write(conn, intake_id: Optional[str] = None) -> None:
    """Serialize payment writes so a stale recompute cannot overwrite a paid visit."""
    if not _use_pg():
        conn.isolation_level = None
        conn.execute("BEGIN IMMEDIATE")
        return
    if intake_id:
        _execute(conn, "SELECT id FROM async_rx_intakes WHERE id = ? FOR UPDATE", (intake_id,))


def _sync_intake_payment_from_rows(conn, intake_id: str) -> None:
    """Set intake payment status from all of its payment rows.

    A paid or partially refunded row keeps the visit settled even if a different
    Checkout Session later fails, expires, or is canceled. Non-settled writes
    also refuse to overwrite a settled intake if a concurrent paid update landed
    after this transaction read the payment rows.
    """
    rows = _fetchall(
        conn,
        "SELECT status FROM async_rx_payments WHERE intake_id = ?",
        (intake_id,),
    )
    statuses = {(row.get("status") or "pending").lower() for row in rows}
    if "paid" in statuses:
        payment_status = "paid"
    elif "partially_refunded" in statuses:
        payment_status = "partially_refunded"
    elif "refunded" in statuses:
        payment_status = "refunded"
    elif "pending" in statuses:
        payment_status = "pending"
    elif "failed" in statuses:
        payment_status = "failed"
    elif "canceled" in statuses:
        payment_status = "canceled"
    elif "expired" in statuses:
        payment_status = "expired"
    else:
        return
    now = _now()
    if payment_status in {"paid", "partially_refunded"}:
        _execute(
            conn,
            """
            UPDATE async_rx_intakes
            SET payment_status = ?,
                status = CASE WHEN status = 'awaiting_payment' THEN 'pending_review' ELSE status END,
                updated_at = ?
            WHERE id = ?
            """,
            (payment_status, now, intake_id),
        )
        return
    if payment_status == "refunded":
        _execute(
            conn,
            "UPDATE async_rx_intakes SET payment_status = ?, updated_at = ? WHERE id = ?",
            (payment_status, now, intake_id),
        )
        return
    _execute(
        conn,
        """
        UPDATE async_rx_intakes
        SET payment_status = ?, updated_at = ?
        WHERE id = ?
          AND lower(COALESCE(payment_status, 'unpaid')) NOT IN ('paid', 'refunded', 'partially_refunded')
        """,
        (payment_status, now, intake_id),
    )


def _record_payment_row(
    *,
    intake_id: str,
    email: str,
    product_type: str,
    category: str,
    amount_cents: int,
    session_id: str,
    payment_intent_id: Optional[str],
) -> Dict[str, Any]:
    init_async_rx_schema()
    conn = _get_conn()
    try:
        _begin_payment_write(conn, intake_id)
        existing = _fetchone(
            conn,
            "SELECT * FROM async_rx_payments WHERE stripe_checkout_session_id = ?",
            (session_id,),
        )
        if existing:
            conn.commit()
            return existing
        payment_id = _new_id()
        now = _now()
        _execute(
            conn,
            """
            INSERT INTO async_rx_payments (
                id, intake_id, email, product_type, category, amount_cents, currency,
                status, stripe_checkout_session_id, stripe_payment_intent_id, stripe_charge_id,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payment_id,
                intake_id,
                email,
                product_type,
                category,
                amount_cents,
                "usd",
                "pending",
                session_id,
                payment_intent_id,
                None,
                now,
                now,
            ),
        )
        _sync_intake_payment_from_rows(conn, intake_id)
        conn.commit()
        return _fetchone(conn, "SELECT * FROM async_rx_payments WHERE id = ?", (payment_id,))
    finally:
        conn.close()


def _next_status(current: str, incoming: str) -> str:
    current = (current or "pending").lower()
    incoming = incoming.lower()
    if current == "refunded":
        return "refunded"
    if incoming == "refunded":
        return "refunded"
    if current == "partially_refunded" and incoming in {"pending", "failed", "canceled", "paid"}:
        return "partially_refunded"
    if incoming == "partially_refunded":
        return "partially_refunded" if current != "refunded" else "refunded"
    if current == "paid" and incoming in {"pending", "failed", "canceled"}:
        return "paid"
    return incoming


def _grant_referral_after_payment(intake_id: str, *, raise_on_error: bool) -> None:
    try:
        grant_referral_reward_for_paid_intake(intake_id)
    except Exception:
        logger.exception("Referral reward could not be recorded after payment")
        if raise_on_error:
            raise


def apply_payment_update(
    *,
    status: str,
    session_id: Optional[str] = None,
    payment_intent_id: Optional[str] = None,
    charge_id: Optional[str] = None,
    payment_id: Optional[str] = None,
    raise_on_grant_error: bool = False,
) -> Optional[Dict[str, Any]]:
    """Idempotently persist a payment/order status change."""
    init_async_rx_schema()
    conn = _get_conn()
    try:
        _begin_payment_write(conn)
        row = _find_payment(
            conn,
            session_id=session_id,
            payment_intent_id=payment_intent_id,
            charge_id=charge_id,
            payment_id=payment_id,
        )
        if not row:
            conn.commit()
            return None
        if _use_pg():
            _begin_payment_write(conn, row["intake_id"])
            row = _find_payment(
                conn,
                session_id=session_id,
                payment_intent_id=payment_intent_id,
                charge_id=charge_id,
                payment_id=payment_id,
            ) or row
        next_status = _next_status(row.get("status") or "pending", status)
        _execute(
            conn,
            """
            UPDATE async_rx_payments
            SET status = ?,
                stripe_checkout_session_id = COALESCE(?, stripe_checkout_session_id),
                stripe_payment_intent_id = COALESCE(?, stripe_payment_intent_id),
                stripe_charge_id = COALESCE(?, stripe_charge_id),
                updated_at = ?
            WHERE id = ?
            """,
            (
                next_status,
                session_id,
                payment_intent_id,
                charge_id,
                _now(),
                row["id"],
            ),
        )
        _sync_intake_payment_from_rows(conn, row["intake_id"])
        conn.commit()
        updated = _fetchone(conn, "SELECT * FROM async_rx_payments WHERE id = ?", (row["id"],))
    finally:
        conn.close()
    if updated and (updated.get("status") or "").lower() in {"paid", "partially_refunded"}:
        _grant_referral_after_payment(updated["intake_id"], raise_on_error=raise_on_grant_error)
    return updated


def _open_payments_for_intake(intake_id: str) -> list:
    init_async_rx_schema()
    conn = _get_conn()
    try:
        return _fetchall(
            conn,
            """
            SELECT * FROM async_rx_payments
            WHERE intake_id = ?
            ORDER BY created_at ASC
            """,
            (intake_id,),
        )
    finally:
        conn.close()


def _mark_payment_expired(payment_id: str) -> None:
    conn = _get_conn()
    try:
        _execute(
            conn,
            """
            UPDATE async_rx_payments
            SET status = ?, updated_at = ?
            WHERE id = ?
              AND lower(COALESCE(status, 'pending')) NOT IN ('paid', 'refunded', 'partially_refunded')
            """,
            ("expired", _now(), payment_id),
        )
        conn.commit()
    finally:
        conn.close()


def _expire_open_checkout_sessions(intake_id: str, client: StripeClient) -> Dict[str, Any]:
    """Expire earlier open Checkout Sessions so a retry cannot be charged twice.

    If an earlier session already completed payment, persist that paid status and
    return the paid payment row instead of creating another session. A completed
    session whose payment is still unpaid is treated as in-flight. Retrieve or
    expire failures block a new session so the earlier Checkout cannot settle
    alongside a second payable session.
    """
    for row in _open_payments_for_intake(intake_id):
        status = (row.get("status") or "").lower()
        if status in SETTLED_PAYMENT_STATUSES:
            return {"paid_row": row}
        session_id = row.get("stripe_checkout_session_id")
        if not session_id:
            continue
        try:
            session = client.v1.checkout.sessions.retrieve(session_id)
        except Exception:
            logger.exception("Could not retrieve earlier Stripe Checkout Session %s", session_id)
            return {"blocked": "stripe_error"}
        data = _stripe_dict(session)
        payment_status = (data.get("payment_status") or getattr(session, "payment_status", "") or "").lower()
        session_status_value = (data.get("status") or getattr(session, "status", "") or "").lower()
        payment_intent_id = data.get("payment_intent") or getattr(session, "payment_intent", None)
        if isinstance(payment_intent_id, dict):
            payment_intent_id = payment_intent_id.get("id")
        if payment_status in {"paid", "no_payment_required"}:
            apply_payment_update(
                status="paid",
                session_id=session_id,
                payment_intent_id=payment_intent_id if isinstance(payment_intent_id, str) else None,
            )
            return {"paid_row": get_payment_by_session(session_id) or row}
        if session_status_value == "complete":
            intent_status = _checkout_payment_intent_status(client, payment_intent_id)
            if intent_status == "succeeded":
                apply_payment_update(
                    status="paid",
                    session_id=session_id,
                    payment_intent_id=payment_intent_id if isinstance(payment_intent_id, str) else None,
                )
                return {"paid_row": get_payment_by_session(session_id) or row}
            if intent_status == "retrieve_failed":
                return {"blocked": "stripe_error"}
            if status == "failed" or intent_status in {"canceled", "requires_payment_method"}:
                apply_payment_update(
                    status="failed",
                    session_id=session_id,
                    payment_intent_id=payment_intent_id if isinstance(payment_intent_id, str) else None,
                )
                continue
            return {"blocked": "payment_processing"}
        if session_status_value == "open":
            try:
                client.v1.checkout.sessions.expire(session_id)
            except Exception:
                logger.exception("Could not expire earlier Stripe Checkout Session %s", session_id)
                return {"blocked": "stripe_error"}
        _mark_payment_expired(row["id"])
    return {}


def _checkout_payment_intent_status(client: StripeClient, payment_intent_id: Any) -> str:
    if not isinstance(payment_intent_id, str) or not payment_intent_id:
        return ""
    try:
        intent = client.v1.payment_intents.retrieve(payment_intent_id)
    except Exception:
        logger.exception("Could not retrieve PaymentIntent %s for Checkout retry", payment_intent_id)
        return "retrieve_failed"
    data = _stripe_dict(intent)
    return str(data.get("status") or getattr(intent, "status", "") or "").lower()


def _persist_session_payment_intent(client: StripeClient, session_id: str, payment_row_id: str, metadata: Dict[str, str]) -> Optional[str]:
    """Store the Checkout Session PaymentIntent and stamp lookup metadata onto it."""
    payment_intent_id = None
    try:
        session = client.v1.checkout.sessions.retrieve(session_id)
        data = _stripe_dict(session)
        payment_intent_id = data.get("payment_intent") or getattr(session, "payment_intent", None)
        if isinstance(payment_intent_id, dict):
            payment_intent_id = payment_intent_id.get("id")
    except Exception:
        logger.exception("Could not retrieve Checkout Session %s after create", session_id)
    if not isinstance(payment_intent_id, str) or not payment_intent_id:
        return None
    apply_payment_update(
        status="pending",
        session_id=session_id,
        payment_intent_id=payment_intent_id,
        payment_id=payment_row_id,
    )
    try:
        client.v1.payment_intents.update(
            payment_intent_id,
            {
                "metadata": {
                    **metadata,
                    "checkout_session_id": session_id,
                    "payment_row_id": payment_row_id,
                }
            },
        )
    except Exception:
        logger.exception("Could not stamp PaymentIntent metadata for session %s", session_id)
    return payment_intent_id


def create_checkout_session(
    intake_id: str,
    lookup_token: str,
    product_type: Optional[str] = None,
) -> Dict[str, Any]:
    intake = get_intake_for_checkout(intake_id, lookup_token)
    if not intake:
        return {"success": False, "error": "not_found", "message": "Intake not found."}

    expected_product = product_type_for_category(intake["category"])
    requested = (product_type or expected_product).strip().lower()
    if requested not in PRICE_ENV_BY_PRODUCT:
        return {"success": False, "error": "invalid_product", "message": "Unknown payment product."}
    if requested != expected_product:
        return {
            "success": False,
            "error": "product_mismatch",
            "message": "The selected product does not match this visit.",
        }

    if (intake.get("payment_status") or "").lower() in PAID_STATUSES:
        settled = get_settled_payment_for_intake(intake_id) or get_latest_payment_for_intake(intake_id)
        _grant_referral_after_payment(intake_id, raise_on_error=False)
        return {
            "success": True,
            "already_paid": True,
            "checkout_url": None,
            "product_type": expected_product,
            "amount_cents": intake["final_price_cents"],
            "payment": _payment_view(settled) if settled else None,
        }

    amount_cents = int(intake["final_price_cents"])
    if amount_cents <= 0:
        return {"success": False, "error": "invalid_amount", "message": "This visit has no payable amount."}

    client = get_stripe_client()
    if not client:
        return {
            "success": False,
            "error": "stripe_unconfigured",
            "message": "Card payment is not configured.",
        }

    expire_result = _expire_open_checkout_sessions(intake_id, client)
    paid_row = expire_result.get("paid_row")
    if paid_row:
        latest_intake = get_intake_for_checkout(intake_id, lookup_token) or intake
        _grant_referral_after_payment(intake_id, raise_on_error=False)
        return {
            "success": True,
            "already_paid": True,
            "checkout_url": None,
            "product_type": expected_product,
            "amount_cents": latest_intake["final_price_cents"],
            "payment": _payment_view(paid_row),
        }
    if expire_result.get("blocked") == "payment_processing":
        return {
            "success": False,
            "error": "payment_processing",
            "message": "A previous payment is still processing. Wait for confirmation before retrying.",
        }
    if expire_result.get("blocked") == "stripe_error":
        return {
            "success": False,
            "error": "stripe_error",
            "message": "Checkout could not be started.",
        }

    catalog_cents = int(ASYNC_RX_PRICING[intake["category"]]["price_cents"])
    metadata = {
        "intake_id": intake["intake_id"],
        "product_type": expected_product,
        "category": intake["category"],
        "patient_email": intake["email"],
    }
    try:
        session = client.v1.checkout.sessions.create(
            {
                "mode": "payment",
                "line_items": _line_items(expected_product, amount_cents, catalog_cents),
                "success_url": checkout_success_url(intake["intake_id"]),
                "cancel_url": checkout_cancel_url(intake["intake_id"], intake["category"]),
                "customer_email": intake["email"],
                "client_reference_id": intake["intake_id"],
                "metadata": metadata,
                "payment_intent_data": {"metadata": metadata},
                "integration_identifier": _integration_identifier(),
            }
        )
    except Exception:
        logger.exception("Stripe Checkout Session could not be created")
        return {
            "success": False,
            "error": "stripe_error",
            "message": "Checkout could not be started.",
        }

    session_data = _stripe_dict(session)
    session_id = session_data.get("id") or getattr(session, "id", None)
    checkout_url = session_data.get("url") or getattr(session, "url", None)
    payment_intent_id = session_data.get("payment_intent") or getattr(session, "payment_intent", None)
    if isinstance(payment_intent_id, dict):
        payment_intent_id = payment_intent_id.get("id")
    if not session_id or not checkout_url:
        return {
            "success": False,
            "error": "stripe_error",
            "message": "Checkout could not be started.",
        }

    payment = _record_payment_row(
        intake_id=intake["intake_id"],
        email=intake["email"],
        product_type=expected_product,
        category=intake["category"],
        amount_cents=amount_cents,
        session_id=session_id,
        payment_intent_id=payment_intent_id if isinstance(payment_intent_id, str) else None,
    )
    if payment:
        metadata["payment_row_id"] = payment["id"]
        metadata["checkout_session_id"] = session_id
        persisted_pi = _persist_session_payment_intent(client, session_id, payment["id"], metadata)
        if persisted_pi:
            payment = get_payment_by_session(session_id) or payment
    return {
        "success": True,
        "already_paid": False,
        "checkout_url": checkout_url,
        "session_id": session_id,
        "product_type": expected_product,
        "amount_cents": amount_cents,
        "payment": _payment_view(payment) if payment else None,
    }


def session_status(session_id: str, lookup_token: Optional[str] = None) -> Dict[str, Any]:
    payment = get_payment_by_session(session_id)
    if not payment:
        return {"success": False, "error": "not_found", "message": "Checkout session not found."}

    intake = None
    if lookup_token:
        intake = get_intake_for_checkout(payment["intake_id"], lookup_token)
        if not intake:
            return {"success": False, "error": "not_found", "message": "Checkout session not found."}

    current_status = (payment.get("status") or "").lower()
    if current_status not in SETTLED_PAYMENT_STATUSES:
        _sync_session_from_stripe(session_id)
        payment = get_payment_by_session(session_id) or payment
        if lookup_token:
            intake = get_intake_for_checkout(payment["intake_id"], lookup_token) or intake

    if intake is None:
        conn = _get_conn()
        try:
            intake_row = _fetchone(
                conn,
                "SELECT status, payment_status FROM async_rx_intakes WHERE id = ?",
                (payment["intake_id"],),
            )
        finally:
            conn.close()
        intake = {
            "status": (intake_row or {}).get("status"),
            "payment_status": (intake_row or {}).get("payment_status"),
        }

    paid = (payment.get("status") or "") in {"paid", "partially_refunded"}
    if paid:
        _grant_referral_after_payment(payment["intake_id"], raise_on_error=False)
    return {
        "success": True,
        "session_id": session_id,
        "intake_id": payment["intake_id"],
        "product_type": payment["product_type"],
        "category": payment["category"],
        "amount_cents": payment["amount_cents"],
        "payment_status": payment["status"],
        "intake_status": intake.get("status"),
        "paid": paid,
    }


def _sync_session_from_stripe(session_id: str) -> None:
    """If the webhook is delayed, copy a paid Checkout Session into local status."""
    client = get_stripe_client()
    if not client or not session_id:
        return
    try:
        session = client.v1.checkout.sessions.retrieve(session_id)
    except Exception:
        logger.exception("Could not retrieve Stripe Checkout Session")
        return
    data = _stripe_dict(session)
    payment_status = (data.get("payment_status") or getattr(session, "payment_status", "") or "").lower()
    if payment_status != "paid":
        return
    payment_intent_id = data.get("payment_intent") or getattr(session, "payment_intent", None)
    if isinstance(payment_intent_id, dict):
        payment_intent_id = payment_intent_id.get("id")
    apply_payment_update(
        status="paid",
        session_id=session_id,
        payment_intent_id=payment_intent_id if isinstance(payment_intent_id, str) else None,
    )


def _event_already_processed(event_id: str) -> bool:
    conn = _get_conn()
    try:
        row = _fetchone(conn, "SELECT event_id FROM stripe_webhook_events WHERE event_id = ?", (event_id,))
        return bool(row)
    finally:
        conn.close()


def _mark_event_processed(event_id: str, event_type: str) -> None:
    conn = _get_conn()
    try:
        existing = _fetchone(conn, "SELECT event_id FROM stripe_webhook_events WHERE event_id = ?", (event_id,))
        if existing:
            return
        _execute(
            conn,
            "INSERT INTO stripe_webhook_events (event_id, event_type, processed_at) VALUES (?, ?, ?)",
            (event_id, event_type, _now()),
        )
        conn.commit()
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
    finally:
        conn.close()


def _metadata_value(payload: Dict[str, Any], key: str) -> Optional[str]:
    metadata = payload.get("metadata") or {}
    if isinstance(metadata, dict):
        value = metadata.get(key)
        if value:
            return str(value)
    return None


def _resolve_payment_intent_keys(payload: Dict[str, Any]) -> Dict[str, Optional[str]]:
    """Resolve a PaymentIntent event to an exact session or payment row."""
    payment_intent_id = payload.get("id")
    session_id = _metadata_value(payload, "checkout_session_id")
    payment_id = _metadata_value(payload, "payment_row_id")
    if (not session_id or not payment_id) and payment_intent_id:
        client = get_stripe_client()
        if client:
            try:
                intent = client.v1.payment_intents.retrieve(payment_intent_id)
                data = _stripe_dict(intent)
                session_id = session_id or _metadata_value(data, "checkout_session_id")
                payment_id = payment_id or _metadata_value(data, "payment_row_id")
            except Exception:
                logger.exception("Could not retrieve PaymentIntent %s", payment_intent_id)
    return {
        "payment_intent_id": str(payment_intent_id) if payment_intent_id else None,
        "session_id": session_id,
        "payment_id": payment_id,
    }


def _retry_referral_grant_from_event(event_type: str, obj: Dict[str, Any]) -> None:
    """Retry a deferred referral grant when Stripe redelivers a paid event."""
    if event_type not in {
        "checkout.session.completed",
        "checkout.session.async_payment_succeeded",
        "payment_intent.succeeded",
    }:
        return
    session_id = obj.get("id") if event_type.startswith("checkout.session") else _metadata_value(obj, "checkout_session_id")
    payment_intent_id = obj.get("id") if event_type.startswith("payment_intent") else obj.get("payment_intent")
    if isinstance(payment_intent_id, dict):
        payment_intent_id = payment_intent_id.get("id")
    payment = None
    if isinstance(session_id, str) and session_id:
        payment = get_payment_by_session(session_id)
    if payment is None and isinstance(payment_intent_id, str) and payment_intent_id:
        init_async_rx_schema()
        conn = _get_conn()
        try:
            payment = _find_payment(conn, payment_intent_id=payment_intent_id)
        finally:
            conn.close()
    if payment and (payment.get("status") or "").lower() in {"paid", "partially_refunded"}:
        _grant_referral_after_payment(payment["intake_id"], raise_on_error=True)


def _refund_status_from_charge(payload: Dict[str, Any]) -> str:
    amount = payload.get("amount")
    amount_refunded = payload.get("amount_refunded")
    refunded_flag = payload.get("refunded")
    try:
        amount_cents = int(amount) if amount is not None else None
        refunded_cents = int(amount_refunded) if amount_refunded is not None else None
    except (TypeError, ValueError):
        amount_cents = None
        refunded_cents = None
    if refunded_flag is True or (
        amount_cents is not None
        and refunded_cents is not None
        and amount_cents > 0
        and refunded_cents >= amount_cents
    ):
        return "refunded"
    if refunded_cents is not None and refunded_cents > 0:
        return "partially_refunded"
    return "refunded"


def process_stripe_event(event: Any) -> Dict[str, Any]:
    data = _stripe_dict(event)
    event_id = str(data.get("id") or getattr(event, "id", "") or "")
    event_type = str(data.get("type") or getattr(event, "type", "") or "")
    if not event_id or not event_type:
        return {"success": False, "error": "invalid_event"}

    init_async_rx_schema()
    obj = ((data.get("data") or {}).get("object")) or {}
    if not isinstance(obj, dict):
        obj = _stripe_dict(obj)

    if _event_already_processed(event_id):
        _retry_referral_grant_from_event(event_type, obj)
        return {"success": True, "duplicate": True, "event_id": event_id, "type": event_type}

    if event_type not in HANDLED_WEBHOOK_EVENTS:
        _mark_event_processed(event_id, event_type)
        return {"success": True, "ignored": True, "event_id": event_id, "type": event_type}

    if event_type in {"checkout.session.completed", "checkout.session.async_payment_succeeded"}:
        payment_status = str(obj.get("payment_status") or "").lower()
        session_id = obj.get("id")
        payment_intent_id = obj.get("payment_intent")
        if isinstance(payment_intent_id, dict):
            payment_intent_id = payment_intent_id.get("id")
        if payment_status == "paid" or event_type == "checkout.session.async_payment_succeeded":
            apply_payment_update(
                status="paid",
                session_id=session_id,
                payment_intent_id=payment_intent_id if isinstance(payment_intent_id, str) else None,
                payment_id=_metadata_value(obj, "payment_row_id"),
                raise_on_grant_error=True,
            )
        elif session_id:
            apply_payment_update(
                status="pending",
                session_id=session_id,
                payment_intent_id=payment_intent_id if isinstance(payment_intent_id, str) else None,
                payment_id=_metadata_value(obj, "payment_row_id"),
            )
    elif event_type == "checkout.session.async_payment_failed":
        apply_payment_update(
            status="failed",
            session_id=obj.get("id"),
            payment_id=_metadata_value(obj, "payment_row_id"),
        )
    elif event_type == "payment_intent.succeeded":
        charge_id = obj.get("latest_charge")
        if isinstance(charge_id, dict):
            charge_id = charge_id.get("id")
        keys = _resolve_payment_intent_keys(obj)
        apply_payment_update(
            status="paid",
            session_id=keys["session_id"],
            payment_intent_id=keys["payment_intent_id"],
            charge_id=charge_id if isinstance(charge_id, str) else None,
            payment_id=keys["payment_id"],
            raise_on_grant_error=True,
        )
    elif event_type == "payment_intent.payment_failed":
        keys = _resolve_payment_intent_keys(obj)
        apply_payment_update(
            status="failed",
            session_id=keys["session_id"],
            payment_intent_id=keys["payment_intent_id"],
            payment_id=keys["payment_id"],
        )
    elif event_type == "charge.refunded":
        payment_intent_id = obj.get("payment_intent")
        if isinstance(payment_intent_id, dict):
            payment_intent_id = payment_intent_id.get("id")
        apply_payment_update(
            status=_refund_status_from_charge(obj),
            session_id=_metadata_value(obj, "checkout_session_id"),
            payment_intent_id=payment_intent_id if isinstance(payment_intent_id, str) else None,
            charge_id=obj.get("id"),
            payment_id=_metadata_value(obj, "payment_row_id"),
        )

    _mark_event_processed(event_id, event_type)
    return {"success": True, "duplicate": False, "event_id": event_id, "type": event_type}


def verify_and_process_webhook(payload: bytes, signature_header: Optional[str]) -> Dict[str, Any]:
    secret = stripe_webhook_secret()
    if not secret:
        return {"success": False, "error": "webhook_unconfigured", "status_code": 503}
    if not signature_header:
        return {"success": False, "error": "missing_signature", "status_code": 400}
    try:
        event = Webhook.construct_event(payload, signature_header, secret)
    except SignatureVerificationError:
        return {"success": False, "error": "invalid_signature", "status_code": 400}
    except ValueError:
        return {"success": False, "error": "invalid_payload", "status_code": 400}
    result = process_stripe_event(event)
    result["status_code"] = 200 if result.get("success") else 400
    return result
