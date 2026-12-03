"""Member catalog, checkout, and admin edits for labs and scans."""
from __future__ import annotations

import json
import os
from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Header, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field

from auth import get_user_by_token
from catalog_store import (
    ORDER_STATUSES,
    PLACEHOLDER_NOTE,
    attach_stripe_session,
    create_order,
    delete_order,
    get_item,
    get_order,
    list_items,
    list_orders,
    set_order_status,
    update_item,
)
from services.catalog_suggest import suggest_catalog

router = APIRouter(tags=["catalog"])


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
    from consumer_store import get_health_context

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


@router.post("/api/catalog/checkout")
async def catalog_checkout(req: CheckoutRequest, user: Dict = Depends(_user)):
    if not req.item_ids:
        raise HTTPException(status_code=400, detail="Choose at least one lab or scan")
    seen = []
    for item_id in req.item_ids[:20]:
        if item_id not in seen:
            seen.append(item_id)
    chosen = []
    for item_id in seen:
        item = get_item(item_id)
        if not item or not item["available"]:
            raise HTTPException(status_code=400, detail="One of the selected items is not available")
        chosen.append(item)
    note = (req.suggestion_note or "").strip()[:500] or None
    order = create_order(str(user["id"]), chosen, suggestion_note=note)
    if not _stripe_enabled():
        return {
            "success": True,
            "demo": True,
            "checkout_url": None,
            "order": order,
            "price_note": PLACEHOLDER_NOTE,
            "message": "Order saved. Stripe is not enabled, so this checkout did not charge a card. Prices are placeholders.",
        }
    try:
        import stripe

        stripe.api_key = os.environ["STRIPE_SECRET_KEY"]
        web = os.environ.get("WEB_URL", "http://localhost:3000").rstrip("/")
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
            success_url=f"{web}/shop?checkout=success&order_id={order['id']}",
            cancel_url=f"{web}/shop?checkout=cancel&order_id={order['id']}",
            client_reference_id=order["id"],
            metadata={"order_id": order["id"]},
        )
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
    updated = set_order_status(order_id, req.status)
    if not updated:
        raise HTTPException(status_code=404, detail="Order not found")
    return {"success": True, "order": updated}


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
    from consumer_store import create_lab_result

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
