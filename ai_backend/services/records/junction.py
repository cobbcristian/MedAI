"""Junction (Vital) lab client for Quest and Labcorp.

Sandbox mode is the default. With no API key, sync returns labeled sample
observations and never calls the network. With a key, results are read from
the Junction lab order API. Failures become a message and an empty list.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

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
        f"{settings['base']}/v2/user/resolve/{client_user_id}",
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


def link_url(vital_user_id: str) -> Dict[str, Any]:
    settings = junction_settings()
    status, payload = request_json(
        "POST",
        f"{settings['base']}/v2/link/token",
        headers=_headers(settings["api_key"]),
        body={"user_id": vital_user_id, "redirect_url": settings["redirect_uri"]},
    )
    if status not in (200, 201) or not isinstance(payload, dict):
        message = payload.get("message") if isinstance(payload, dict) else "Junction link is unavailable."
        return {"ok": False, "message": str(message)[:300]}
    url = payload.get("link_web_url") or payload.get("link_url")
    return {"ok": True, "link_url": url, "link_token": payload.get("link_token")}


def fetch_results(vital_user_id: str) -> Dict[str, Any]:
    settings = junction_settings()
    headers = _headers(settings["api_key"])
    status, payload = request_json(
        "GET",
        f"{settings['base']}/v3/order?user_id={vital_user_id}",
        headers=headers,
    )
    if status == 0:
        return {"ok": False, "observations": [], "message": "Junction could not be reached."}
    if status != 200:
        message = payload.get("message") if isinstance(payload, dict) else "Junction returned no lab orders."
        return {"ok": False, "observations": [], "message": str(message)[:300]}
    observations = normalize_junction_payload(payload, "junction")
    orders = []
    if isinstance(payload, dict):
        orders = payload.get("orders") or payload.get("data") or []
    if isinstance(payload, list):
        orders = payload
    if isinstance(orders, list):
        for order in orders[:15]:
            if not isinstance(order, dict) or not order.get("id"):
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
