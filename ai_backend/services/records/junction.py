"""Junction (Vital) lab client for Quest and Labcorp.

Sandbox mode is the default. With no API key, sync returns labeled sample
observations and never calls the network. With a key, results are read from
the Junction lab order API. Failures become a message and an empty list.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional
from urllib.parse import quote

from services.records.http_json import request_json
from services.records.normalize import normalize_junction_payload
from services.records.providers import junction_settings

SANDBOX_OBSERVATIONS: List[Dict[str, Any]] = [
    {
        "loinc": "2345-7",
        "name": "Glucose",
        "value": "92",
        "unit": "mg/dL",
        "reference_range": "70-99",
        "observed_at": "2026-11-02",
        "status": "final",
    },
    {
        "loinc": "2085-9",
        "name": "HDL Cholesterol",
        "value": "58",
        "unit": "mg/dL",
        "reference_range": ">40",
        "observed_at": "2026-11-02",
        "status": "final",
    },
    {
        "loinc": "2093-3",
        "name": "Cholesterol",
        "value": "188",
        "unit": "mg/dL",
        "reference_range": "<200",
        "observed_at": "2026-11-02",
        "status": "final",
    },
    {
        "loinc": "4548-4",
        "name": "Hemoglobin A1c",
        "value": "5.4",
        "unit": "%",
        "reference_range": "<5.7",
        "observed_at": "2026-11-02",
        "status": "final",
    },
]


LAB_SLUGS = {
    "quest": "quest",
    "labcorp": "labcorp",
}


def client_user_id(user_id: str, provider_id: str) -> str:
    """Quest and Labcorp each get their own Junction user."""
    return f"{user_id}:{provider_id}"


def _lab_text(order: Dict[str, Any]) -> str:
    parts: List[str] = []

    def take(value: Any, keys: tuple) -> None:
        if not isinstance(value, dict):
            return
        for key in keys:
            item = value.get(key)
            if isinstance(item, str) and item.strip():
                parts.append(item.strip().lower())

    take(order, ("lab_slug", "provider_slug"))
    take(order.get("lab"), ("slug", "name"))
    lab_test = order.get("lab_test")
    if isinstance(lab_test, dict):
        take(lab_test.get("lab"), ("slug", "name"))
    return " ".join(parts)


def order_belongs_to(order: Dict[str, Any], provider_id: str) -> bool:
    """Keep untagged orders (this user's own Junction account). Drop the other lab."""
    text = _lab_text(order)
    if not text:
        return True
    wanted = LAB_SLUGS.get(provider_id, provider_id)
    if wanted in text:
        return True
    for other_id, slug in LAB_SLUGS.items():
        if other_id != provider_id and slug in text:
            return False
    return True


def _orders_of(payload: Any) -> List[Dict[str, Any]]:
    if isinstance(payload, list):
        return [item for item in payload if isinstance(item, dict)]
    if isinstance(payload, dict):
        rows = payload.get("orders") or payload.get("data") or []
        if isinstance(rows, list):
            return [item for item in rows if isinstance(item, dict)]
    return []


def _with_orders(payload: Any, orders: List[Dict[str, Any]]) -> Any:
    if isinstance(payload, list):
        return orders
    if isinstance(payload, dict):
        copied = dict(payload)
        if "orders" in copied or "data" not in copied:
            copied["orders"] = orders
        else:
            copied["data"] = orders
        return copied
    return payload


def sandbox_rows(provider: str) -> List[Dict[str, Any]]:
    rows = []
    for item in SANDBOX_OBSERVATIONS:
        row = dict(item)
        row["source"] = "junction_sandbox"
        row["sample"] = True
        row["provider"] = provider
        rows.append(row)
    return rows


def _headers(api_key: str) -> Dict[str, str]:
    return {"x-vital-api-key": api_key, "Accept": "application/json"}


def _find_user_id(payload: Any) -> Optional[str]:
    if isinstance(payload, dict):
        for key in ("user_id", "userId"):
            value = payload.get(key)
            if isinstance(value, str) and value:
                return value
        for value in payload.values():
            found = _find_user_id(value)
            if found:
                return found
    if isinstance(payload, list):
        for item in payload[:10]:
            found = _find_user_id(item)
            if found:
                return found
    return None


def ensure_user(client_user_id: str) -> Dict[str, Any]:
    settings = junction_settings()
    if not settings["configured"]:
        return {"ok": False, "status": "needs_credentials", "message": "JUNCTION_API_KEY is not set."}
    headers = _headers(settings["api_key"])
    status, payload = request_json(
        "GET",
        f"{settings['base']}/v2/user/resolve/{quote(client_user_id, safe='')}",
        headers=headers,
    )
    user_id = _find_user_id(payload) if status == 200 else None
    if not user_id:
        status, payload = request_json(
            "POST",
            f"{settings['base']}/v2/user",
            headers=headers,
            body={"client_user_id": client_user_id},
        )
        user_id = _find_user_id(payload) if status in (200, 201, 400) else None
    if not user_id:
        message = payload.get("message") if isinstance(payload, dict) else "Junction user could not be created."
        return {"ok": False, "status": "error", "message": str(message)[:300]}
    return {"ok": True, "user_id": user_id}


def link_url(vital_user_id: str, provider_id: str = "") -> Dict[str, Any]:
    settings = junction_settings()
    body: Dict[str, Any] = {"user_id": vital_user_id, "redirect_url": settings["redirect_uri"]}
    slug = LAB_SLUGS.get(provider_id)
    if slug:
        body["filter_on_providers"] = [slug]
    status, payload = request_json(
        "POST",
        f"{settings['base']}/v2/link/token",
        headers=_headers(settings["api_key"]),
        body=body,
    )
    if status not in (200, 201) or not isinstance(payload, dict):
        message = payload.get("message") if isinstance(payload, dict) else "Junction link is unavailable."
        return {"ok": False, "message": str(message)[:300]}
    url = payload.get("link_web_url") or payload.get("link_url")
    return {"ok": True, "link_url": url, "link_token": payload.get("link_token")}


def fetch_results(vital_user_id: str, provider_id: str = "") -> Dict[str, Any]:
    settings = junction_settings()
    headers = _headers(settings["api_key"])
    status, payload = request_json(
        "GET",
        f"{settings['base']}/v3/order?user_id={quote(vital_user_id, safe='')}",
        headers=headers,
    )
    if status == 0:
        return {"ok": False, "observations": [], "message": "Junction could not be reached."}
    if status != 200:
        message = payload.get("message") if isinstance(payload, dict) else "Junction returned no lab orders."
        return {"ok": False, "observations": [], "message": str(message)[:300]}
    orders = [order for order in _orders_of(payload) if order_belongs_to(order, provider_id)]
    observations = normalize_junction_payload(_with_orders(payload, orders), "junction")
    if orders:
        for order in orders[:15]:
            if not order.get("id"):
                continue
            result_status, result_payload = request_json(
                "GET",
                f"{settings['base']}/v3/order/{order['id']}/result",
                headers=headers,
            )
            if result_status == 200:
                observations.extend(normalize_junction_payload(result_payload, "junction"))
    deduped = []
    seen = set()
    for row in observations:
        key = (row.get("loinc"), row.get("name"), row.get("observed_at"), row.get("value"))
        if key in seen:
            continue
        seen.add(key)
        deduped.append(row)
    return {"ok": True, "observations": deduped[:200], "message": None}
