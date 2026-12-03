"""Expo push notification delivery for MedAI lab result alerts (non-PHI payloads only)."""
from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

import httpx

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


def is_valid_expo_push_token(token: str) -> bool:
    t = (token or "").strip()
    return t.startswith("ExponentPushToken[") or t.startswith("ExpoPushToken[")


async def send_lab_ready_push(
    tokens: List[Dict[str, Any]],
    panel_name: str = "Preventive Lab Summary",
    panel_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Send a privacy-safe push notification via Expo Push API.

    Never includes diagnostic values or PHI in the notification payload.
    """
    eligible = [
        t["expo_push_token"]
        for t in tokens
        if t.get("lab_alerts_enabled", True) and is_valid_expo_push_token(t.get("expo_push_token", ""))
    ]
    if not eligible:
        return {
            "attempted": 0,
            "sent": 0,
            "tickets": [],
            "skipped_reason": "No active Expo push tokens eligible for lab notifications.",
        }

    messages = [
        {
            "to": tok,
            "sound": "default",
            "title": "MedAI Lab Update",
            "body": f"Your {panel_name} summary is ready to view in your Health Hub.",
            "data": {
                "type": "lab_result_ready",
                "panelId": panel_id or "",
                "screen": "Labs",
            },
        }
        for tok in eligible
    ]

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                EXPO_PUSH_URL,
                json=messages,
                headers={"Accept": "application/json", "Content-Type": "application/json"},
            )
            payload = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {}
            tickets = payload.get("data", []) if isinstance(payload, dict) else []
            return {
                "attempted": len(eligible),
                "sent": len(eligible) if resp.is_success else 0,
                "status_code": resp.status_code,
                "tickets": tickets,
            }
    except Exception as exc:
        logger.warning("Expo push delivery skipped/failed: %s", exc)
        return {
            "attempted": len(eligible),
            "sent": 0,
            "tickets": [],
            "error": str(exc),
        }
