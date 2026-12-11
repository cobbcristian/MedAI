"""Member catalog, checkout, and admin edits for labs and scans."""
from __future__ import annotations

import json
import os
from datetime import datetime
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

import stripe
from fastapi import APIRouter, Depends, File, Header, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field

from auth import get_user_by_token
from consumer_store import create_lab_result, get_health_context
from catalog_store import (
    ORDER_STATUSES,
    PLACEHOLDER_NOTE,
    attach_stripe_session,
    cancel_pending_order,
    create_order,
    delete_order,
    get_item,
    get_order,
    list_items,
    list_orders,
    mark_order_paid,
    set_order_status,
    update_item,
)
from services.catalog_suggest import suggest_catalog

router = APIRouter(tags=["catalog"])

# Stripe rejects a USD Checkout charge under $0.50.
_STRIPE_MIN_CENTS = 50
_MAX_CHECKOUT_ITEMS = 20


def _user(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    result = get_user_by_token(authorization.replace("Bearer ", "").strip())
    if not result:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    return result["user"]


def _require_admin(user: Dict[str, Any]) -> None:
    if (user.get("role") or "").lower() != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")


def _audit(request: Request, user: Dict[str, Any], action: str, resource_type: str, resource_id: str) -> None:
    """Same fields as the app audit log: user, action, resource, and IP. Never the file or values."""
    try:
        entry = {
            "timestamp": datetime.now().isoformat(),
            "user_id": user.get("id", "unknown"),
            "action": action,
            "resource_type": resource_type,
            "resource_id": resource_id,
            "ip_address": request.client.host if request.client else "unknown",
            "success": True,
        }
        path = os.environ.get("AUDIT_LOG_PATH", "audit_logs.jsonl")
        with open(path, "a", encoding="utf-8") as handle:
            handle.write(json.dumps(entry) + "\n")
    except Exception:
        return


class SuggestRequest(BaseModel):
    age: Optional[int] = None
    sex: Optional[str] = None
    goals: List[str] = Field(default_factory=list)
    use_health_context: bool = False


class CheckoutRequest(BaseModel):
    item_ids: List[str] = Field(default_factory=list)
    suggestion_note: Optional[str] = None


class ConfirmPaymentRequest(BaseModel):
    session_id: str


class ItemUpdateRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    what_it_checks: Optional[str] = None
    prep_notes: Optional[str] = None
    turnaround: Optional[str] = None
    price_cents: Optional[int] = None
    available: Optional[bool] = None
    category: Optional[str] = None


class OrderStatusRequest(BaseModel):
    status: str


def _health_hints(user_id: str) -> Dict[str, Any]:
    stored = get_health_context(user_id)
    if not stored:
        return {}
    try:
        parsed = json.loads(stored)
    except json.JSONDecodeError:
        return {}
    if not isinstance(parsed, dict):
        return {}
    characteristics = parsed.get("characteristics") if isinstance(parsed.get("characteristics"), dict) else {}
    clinical = parsed.get("clinical") if isinstance(parsed.get("clinical"), dict) else {}
    conditions = clinical.get("conditions") if isinstance(clinical.get("conditions"), list) else []
    names = []
    for row in conditions[:8]:
        if isinstance(row, dict) and isinstance(row.get("name"), str):
            names.append(row["name"][:80])
    age = characteristics.get("age_years")
    return {
        "age": int(age) if isinstance(age, int) else None,
        "sex": characteristics.get("biological_sex") if isinstance(characteristics.get("biological_sex"), str) else None,
        "condition_names": names,
    }


@router.get("/api/catalog/items")
async def catalog_items(kind: Optional[str] = None, user: Dict = Depends(_user)):
    if kind and kind not in ("panel", "biomarker", "scan"):
        raise HTTPException(status_code=400, detail="Unknown catalog kind")
    items = list_items(kind=kind, include_unavailable=(user.get("role") or "").lower() == "admin")
    return {"success": True, "items": items, "price_note": PLACEHOLDER_NOTE}


@router.get("/api/catalog/items/{item_id}")
async def catalog_item(item_id: str, user: Dict = Depends(_user)):
    item = get_item(item_id)
    if not item or (not item["available"] and (user.get("role") or "").lower() != "admin"):
        raise HTTPException(status_code=404, detail="Catalog item not found")
    return {"success": True, "item": item, "price_note": PLACEHOLDER_NOTE}


@router.post("/api/catalog/suggest")
async def catalog_suggest(req: SuggestRequest, user: Dict = Depends(_user)):
    hints = _health_hints(str(user["id"])) if req.use_health_context else {}
    age = req.age if req.age is not None else hints.get("age")
    if age is not None and (age < 0 or age > 120):
        raise HTTPException(status_code=400, detail="Age is out of range")
    sex = req.sex or hints.get("sex")
    chosen, reasons = suggest_catalog(
        list_items(),
        age=age,
        sex=sex,
        goals=req.goals[:12],
        condition_names=hints.get("condition_names") or [],
    )
    return {
        "success": True,
        "items": chosen,
        "reasons": reasons,
        "price_note": PLACEHOLDER_NOTE,
        "disclaimer": "This is a menu suggestion, not a medical recommendation.",
    }


def _stripe_enabled() -> bool:
    flag = os.environ.get("CATALOG_STRIPE_CHECKOUT", "auto").strip().lower()
    if flag in ("0", "false", "off", "demo"):
        return False
    return bool(os.environ.get("STRIPE_SECRET_KEY"))


def _catalog_return_origin() -> str:
    """Public site origin for Stripe return URLs. Never invent localhost."""
    raw = (os.environ.get("WEB_URL") or os.environ.get("STRIPE_SUCCESS_URL") or "").strip()
    parsed = urlparse(raw)
    if parsed.scheme in ("http", "https") and parsed.netloc:
        return f"{parsed.scheme}://{parsed.netloc}"
    raise HTTPException(
        status_code=503,
        detail="Set WEB_URL or STRIPE_SUCCESS_URL to the public site before starting Stripe checkout.",
    )


def _owned_order(order_id: str, user: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    if (user.get("role") or "").lower() == "admin":
        return get_order(order_id, user_id=None)
    return get_order(order_id, user_id=str(user["id"]))


def _session_matches_order(session: Dict[str, Any], order_id: str, total_cents: int) -> bool:
    return (
        session.get("payment_status") == "paid"
        and session.get("amount_total") == total_cents
        and session.get("client_reference_id") == order_id
        and session.get("metadata_order_id") == order_id
        and bool(session.get("id"))
    )


def _expire_checkout_session(session_id: str) -> None:
    stripe.api_key = os.environ["STRIPE_SECRET_KEY"]
    try:
        stripe.checkout.Session.expire(session_id)
    except Exception:
        return


def _retrieve_checkout_session(session_id: str) -> Dict[str, Any]:
    stripe.api_key = os.environ["STRIPE_SECRET_KEY"]
    session = stripe.checkout.Session.retrieve(session_id)
    metadata = session.get("metadata") or {}
    meta_order = metadata.get("order_id") if hasattr(metadata, "get") else None
    return {
        "id": session.get("id"),
        "payment_status": session.get("payment_status"),
        "amount_total": session.get("amount_total"),
        "client_reference_id": session.get("client_reference_id"),
        "metadata_order_id": meta_order,
    }


@router.post("/api/catalog/checkout")
async def catalog_checkout(req: CheckoutRequest, user: Dict = Depends(_user)):
    if not req.item_ids:
        raise HTTPException(status_code=400, detail="Choose at least one lab or scan")
    seen = []
    for item_id in req.item_ids:
        if item_id not in seen:
            seen.append(item_id)
    if len(seen) > _MAX_CHECKOUT_ITEMS:
        raise HTTPException(status_code=400, detail="Choose at most 20 labs or scans in one order.")
    chosen = []
    for item_id in seen:
        item = get_item(item_id)
        if not item or not item["available"]:
            raise HTTPException(status_code=400, detail="One of the selected items is not available")
        chosen.append(item)
    note = (req.suggestion_note or "").strip()[:500] or None
    stripe_on = _stripe_enabled()
    if stripe_on:
        under_minimum = [item["name"] for item in chosen if int(item["price_cents"]) < _STRIPE_MIN_CENTS]
        if under_minimum:
            names = ", ".join(under_minimum[:5])
            raise HTTPException(
                status_code=400,
                detail=f"Stripe checkout needs each item to be at least $0.50. Update the placeholder price for {names}.",
            )
    if not stripe_on:
        order = create_order(str(user["id"]), chosen, suggestion_note=note, status="ordered")
        return {
            "success": True,
            "demo": True,
            "checkout_url": None,
            "order": order,
            "price_note": PLACEHOLDER_NOTE,
            "message": "Order saved. Stripe is not enabled, so this checkout did not charge a card. Prices are placeholders.",
        }
    origin = _catalog_return_origin()
    order = create_order(str(user["id"]), chosen, suggestion_note=note, status="pending_payment")
    try:
        stripe.api_key = os.environ["STRIPE_SECRET_KEY"]
        session = stripe.checkout.Session.create(
            mode="payment",
            line_items=[
                {
                    "quantity": 1,
                    "price_data": {
                        "currency": "usd",
                        "unit_amount": int(item["price_cents"]),
                        "product_data": {
                            "name": item["name"],
                            "description": PLACEHOLDER_NOTE,
                        },
                    },
                }
                for item in chosen
            ],
            success_url=f"{origin}/shop?checkout=success&order_id={order['id']}&session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{origin}/shop?checkout=cancel&order_id={order['id']}",
            client_reference_id=order["id"],
            metadata={"order_id": order["id"]},
        )
    except HTTPException:
        delete_order(order["id"])
        raise
    except Exception:
        delete_order(order["id"])
        raise HTTPException(status_code=502, detail="Stripe checkout could not be started.")
    attach_stripe_session(order["id"], session.id)
    order = get_order(order["id"], user_id=None)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    return {
        "success": True,
        "demo": False,
        "checkout_url": session.url,
        "order": order,
        "price_note": PLACEHOLDER_NOTE,
    }


@router.get("/api/catalog/orders")
async def catalog_orders(user: Dict = Depends(_user)):
    if (user.get("role") or "").lower() == "admin":
        orders = list_orders(None)
    else:
        orders = list_orders(str(user["id"]))
    return {"success": True, "orders": orders, "statuses": list(ORDER_STATUSES), "price_note": PLACEHOLDER_NOTE}


@router.patch("/api/catalog/orders/{order_id}")
async def catalog_order_status(order_id: str, req: OrderStatusRequest, user: Dict = Depends(_user)):
    _require_admin(user)
    if req.status not in ORDER_STATUSES:
        raise HTTPException(status_code=400, detail="Unknown order status")
    try:
        updated = set_order_status(order_id, req.status)
    except ValueError:
        raise HTTPException(status_code=400, detail="That status change is not allowed.")
    if not updated:
        raise HTTPException(status_code=404, detail="Order not found")
    return {"success": True, "order": updated}


@router.post("/api/catalog/orders/{order_id}/confirm")
async def catalog_confirm_payment(order_id: str, req: ConfirmPaymentRequest, user: Dict = Depends(_user)):
    order = _owned_order(order_id, user)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order["status"] in ("ordered", "scheduled", "collected", "results_ready"):
        return {"success": True, "paid": True, "order": order}
    if order["status"] not in ("pending_payment", "cancelled"):
        raise HTTPException(status_code=409, detail="This order is not awaiting payment.")
    session_id = req.session_id.strip()
    if not session_id or session_id != order.get("stripe_session_id"):
        raise HTTPException(status_code=400, detail="Checkout session does not match this order.")
    try:
        session = _retrieve_checkout_session(session_id)
    except Exception:
        raise HTTPException(status_code=502, detail="Stripe payment could not be confirmed.")
    if not (_session_matches_order(session, order_id, order["total_cents"]) and session.get("id") == session_id):
        raise HTTPException(status_code=409, detail="Payment is not complete.")
    updated = mark_order_paid(order_id)
    if not updated or updated["status"] not in ("ordered", "scheduled", "collected", "results_ready"):
        raise HTTPException(status_code=409, detail="Payment is not complete.")
    return {"success": True, "paid": True, "order": updated}


def _promote_if_paid(order: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    session_id = order.get("stripe_session_id")
    if not session_id:
        return None
    session = _retrieve_checkout_session(session_id)
    if not _session_matches_order(session, order["id"], order["total_cents"]):
        return None
    return mark_order_paid(order["id"])


@router.post("/api/catalog/orders/{order_id}/cancel")
async def catalog_cancel_payment(order_id: str, user: Dict = Depends(_user)):
    order = _owned_order(order_id, user)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order["status"] in ("ordered", "scheduled", "collected", "results_ready"):
        return {"success": True, "order": order, "cancelled": False}
    if order["status"] == "cancelled":
        return {"success": True, "order": order, "cancelled": True}
    if order.get("stripe_session_id"):
        try:
            paid = _promote_if_paid(order)
        except Exception:
            raise HTTPException(status_code=502, detail="Stripe payment could not be checked.")
        if paid and paid["status"] in ("ordered", "scheduled", "collected", "results_ready"):
            return {"success": True, "order": paid, "cancelled": False}
        _expire_checkout_session(order["stripe_session_id"])
        try:
            paid = _promote_if_paid(order)
        except Exception:
            raise HTTPException(status_code=502, detail="Stripe payment could not be checked.")
        if paid and paid["status"] in ("ordered", "scheduled", "collected", "results_ready"):
            return {"success": True, "order": paid, "cancelled": False}
    updated = cancel_pending_order(order_id)
    if not updated:
        raise HTTPException(status_code=404, detail="Order not found")
    return {"success": True, "order": updated, "cancelled": updated["status"] == "cancelled"}


@router.patch("/api/catalog/items/{item_id}")
async def catalog_update_item(item_id: str, req: ItemUpdateRequest, user: Dict = Depends(_user)):
    _require_admin(user)
    if req.price_cents is not None and (req.price_cents < 0 or req.price_cents > 5_000_000):
        raise HTTPException(status_code=400, detail="Price is out of range")
    fields = {key: value for key, value in req.model_dump().items() if value is not None}
    for key in ("name", "description", "what_it_checks", "prep_notes", "turnaround", "category"):
        if key in fields:
            fields[key] = str(fields[key]).strip()[:2000]
            if not fields[key]:
                raise HTTPException(status_code=400, detail=f"{key} cannot be empty")
    updated = update_item(item_id, fields)
    if not updated:
        raise HTTPException(status_code=404, detail="Catalog item not found")
    updated["price_note"] = PLACEHOLDER_NOTE
    return {"success": True, "item": updated, "price_note": PLACEHOLDER_NOTE}


@router.post("/api/labs/results/upload")
async def upload_lab_results(
    request: Request,
    file: UploadFile = File(...),
    user: Dict = Depends(_user),
):
    name = (file.filename or "").lower()
    if not name.endswith((".csv", ".txt")):
        raise HTTPException(status_code=400, detail="Upload a .csv or .txt file with name,value,unit on each line.")
    raw = await file.read()
    if len(raw) > 200_000:
        raise HTTPException(status_code=413, detail="Lab file is too large.")
    text = raw.decode("utf-8", errors="replace")
    biomarkers = []
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.lower().startswith("name,"):
            continue
        parts = [part.strip() for part in stripped.split(",")]
        if len(parts) < 2 or not parts[0] or not parts[1]:
            continue
        biomarkers.append(
            {
                "name": parts[0][:80],
                "value": parts[1][:40],
                "unit": parts[2][:20] if len(parts) > 2 else None,
                "status": "entered",
            }
        )
        if len(biomarkers) >= 40:
            break
    if not biomarkers:
        raise HTTPException(status_code=400, detail="No rows found. Use name,value,unit on each line.")
    created = create_lab_result(
        user_id=str(user["id"]),
        panel_name=(file.filename or "Uploaded labs")[:120],
        status="ready",
        collected_at=None,
        reviewed_at=None,
        clinician_name=None,
        summary_note="Entered by the member from a file. Educational tracking only.",
        biomarkers=biomarkers,
    )
    _audit(request, user, "create", "lab_results", created["id"])
    return {
        "success": True,
        "result": {"id": created["id"], "panel_name": created["panel_name"], "biomarker_count": len(biomarkers)},
        "disclaimer": "Entered results are for educational tracking and clinician review. MedAI does not diagnose.",
    }
