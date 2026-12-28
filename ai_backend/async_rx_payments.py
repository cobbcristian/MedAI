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
    _fetchone,
    _get_conn,
    _new_id,
    _now,
    get_intake_for_checkout,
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

PAID_STATUSES = {"paid", "refunded"}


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


def checkout_success_url(lookup_token: str, intake_id: str) -> str:
    base = (os.environ.get("STRIPE_SUCCESS_URL") or f"{frontend_base_url()}/intake/payment/success").strip()
    return _append_query(
        base,
        {
            "session_id": "{CHECKOUT_SESSION_ID}",
            "token": lookup_token,
            "intake_id": intake_id,
        },
    )


def checkout_cancel_url(lookup_token: str, intake_id: str, category: str) -> str:
    base = (os.environ.get("STRIPE_CANCEL_URL") or f"{frontend_base_url()}/intake/payment/cancel").strip()
    return _append_query(
        base,
        {
            "token": lookup_token,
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


def _find_payment(
    conn,
    *,
    session_id: Optional[str] = None,
    payment_intent_id: Optional[str] = None,
    charge_id: Optional[str] = None,
    intake_id: Optional[str] = None,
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
        if intake_id:
            row = _fetchone(
                conn,
                """
                SELECT * FROM async_rx_payments
                WHERE stripe_payment_intent_id = ? AND intake_id = ?
                ORDER BY created_at DESC
                """,
                (payment_intent_id, intake_id),
            )
            if row:
                return row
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
        if intake_id:
            row = _fetchone(
                conn,
                """
                SELECT * FROM async_rx_payments
                WHERE stripe_charge_id = ? AND intake_id = ?
                ORDER BY created_at DESC
                """,
                (charge_id, intake_id),
            )
            if row:
                return row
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
    if intake_id:
        return _fetchone(
            conn,
            """
            SELECT * FROM async_rx_payments
            WHERE intake_id = ?
            ORDER BY created_at DESC
            """,
            (intake_id,),
        )
    return None


def _set_intake_payment_status(conn, intake_id: str, payment_status: str) -> None:
    _execute(
        conn,
        "UPDATE async_rx_intakes SET payment_status = ?, updated_at = ? WHERE id = ?",
        (payment_status, _now(), intake_id),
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
        existing = _fetchone(
            conn,
            "SELECT * FROM async_rx_payments WHERE stripe_checkout_session_id = ?",
            (session_id,),
        )
        if existing:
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
        _set_intake_payment_status(conn, intake_id, "pending")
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
    if current == "paid" and incoming in {"pending", "failed"}:
        return "paid"
    return incoming


def apply_payment_update(
    *,
    status: str,
    session_id: Optional[str] = None,
    payment_intent_id: Optional[str] = None,
    charge_id: Optional[str] = None,
    intake_id: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """Idempotently persist a payment/order status change."""
    init_async_rx_schema()
    conn = _get_conn()
    try:
        row = _find_payment(
            conn,
            session_id=session_id,
            payment_intent_id=payment_intent_id,
            charge_id=charge_id,
            intake_id=intake_id,
        )
        if not row:
            return None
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
        _set_intake_payment_status(conn, row["intake_id"], next_status)
        conn.commit()
        return _fetchone(conn, "SELECT * FROM async_rx_payments WHERE id = ?", (row["id"],))
    finally:
        conn.close()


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
        latest = get_latest_payment_for_intake(intake_id)
        return {
            "success": True,
            "already_paid": True,
            "checkout_url": None,
            "product_type": expected_product,
            "amount_cents": intake["final_price_cents"],
            "payment": _payment_view(latest) if latest else None,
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
                "success_url": checkout_success_url(lookup_token, intake["intake_id"]),
                "cancel_url": checkout_cancel_url(lookup_token, intake["intake_id"], intake["category"]),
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
    return {
        "success": True,
        "already_paid": False,
        "checkout_url": checkout_url,
        "session_id": session_id,
        "product_type": expected_product,
        "amount_cents": amount_cents,
        "payment": _payment_view(payment) if payment else None,
    }


def session_status(session_id: str, lookup_token: str) -> Dict[str, Any]:
    payment = get_payment_by_session(session_id)
    if not payment:
        return {"success": False, "error": "not_found", "message": "Checkout session not found."}

    intake = get_intake_for_checkout(payment["intake_id"], lookup_token)
    if not intake:
        return {"success": False, "error": "not_found", "message": "Checkout session not found."}

    if (payment.get("status") or "") in {"pending", "unpaid", ""}:
        _sync_session_from_stripe(session_id)
        payment = get_payment_by_session(session_id) or payment
        intake = get_intake_for_checkout(payment["intake_id"], lookup_token) or intake

    return {
        "success": True,
        "session_id": session_id,
        "intake_id": payment["intake_id"],
        "product_type": payment["product_type"],
        "category": payment["category"],
        "amount_cents": payment["amount_cents"],
        "payment_status": payment["status"],
        "intake_status": intake.get("status"),
        "paid": (payment.get("status") or "") == "paid",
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
        intake_id=(data.get("metadata") or {}).get("intake_id") or data.get("client_reference_id"),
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


def _metadata_intake_id(payload: Dict[str, Any]) -> Optional[str]:
    metadata = payload.get("metadata") or {}
    if isinstance(metadata, dict):
        intake_id = metadata.get("intake_id")
        if intake_id:
            return str(intake_id)
    client_reference_id = payload.get("client_reference_id")
    return str(client_reference_id) if client_reference_id else None


def process_stripe_event(event: Any) -> Dict[str, Any]:
    data = _stripe_dict(event)
    event_id = str(data.get("id") or getattr(event, "id", "") or "")
    event_type = str(data.get("type") or getattr(event, "type", "") or "")
    if not event_id or not event_type:
        return {"success": False, "error": "invalid_event"}

    init_async_rx_schema()
    if _event_already_processed(event_id):
        return {"success": True, "duplicate": True, "event_id": event_id, "type": event_type}

    obj = ((data.get("data") or {}).get("object")) or {}
    if not isinstance(obj, dict):
        obj = _stripe_dict(obj)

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
                intake_id=_metadata_intake_id(obj),
            )
        elif session_id:
            apply_payment_update(
                status="pending",
                session_id=session_id,
                payment_intent_id=payment_intent_id if isinstance(payment_intent_id, str) else None,
                intake_id=_metadata_intake_id(obj),
            )
    elif event_type == "checkout.session.async_payment_failed":
        apply_payment_update(
            status="failed",
            session_id=obj.get("id"),
            intake_id=_metadata_intake_id(obj),
        )
    elif event_type == "payment_intent.succeeded":
        charge_id = obj.get("latest_charge")
        if isinstance(charge_id, dict):
            charge_id = charge_id.get("id")
        apply_payment_update(
            status="paid",
            payment_intent_id=obj.get("id"),
            charge_id=charge_id if isinstance(charge_id, str) else None,
            intake_id=_metadata_intake_id(obj),
        )
    elif event_type == "payment_intent.payment_failed":
        apply_payment_update(
            status="failed",
            payment_intent_id=obj.get("id"),
            intake_id=_metadata_intake_id(obj),
        )
    elif event_type == "charge.refunded":
        payment_intent_id = obj.get("payment_intent")
        if isinstance(payment_intent_id, dict):
            payment_intent_id = payment_intent_id.get("id")
        apply_payment_update(
            status="refunded",
            payment_intent_id=payment_intent_id if isinstance(payment_intent_id, str) else None,
            charge_id=obj.get("id"),
            intake_id=_metadata_intake_id(obj),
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
