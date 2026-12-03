"""Transactional outreach email via Resend (https://resend.com). Keys stay server-side only."""
import os
from typing import Any, Dict, Optional

import httpx


async def send_resend_email(
    to_email: str,
    subject: str,
    text: str,
    html: Optional[str] = None,
) -> Dict[str, Any]:
    api_key = os.getenv("RESEND_API_KEY", "").strip()
    from_email = os.getenv("OUTREACH_FROM_EMAIL", "").strip()
    if not api_key or not from_email:
        raise ValueError("Set RESEND_API_KEY and OUTREACH_FROM_EMAIL on the server.")

    dry = os.getenv("OUTREACH_DRY_RUN", "").lower() in ("1", "true", "yes")
    if dry:
        return {"id": None, "dry_run": True, "message": "OUTREACH_DRY_RUN: not sent"}

    payload: Dict[str, Any] = {
        "from": from_email,
        "to": [to_email],
        "subject": subject[:998],
        "text": text,
    }
    if html:
        payload["html"] = html

    async with httpx.AsyncClient() as client:
        r = await client.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json=payload,
            timeout=45.0,
        )
        if r.status_code >= 400:
            detail = r.text[:500]
            raise ValueError(f"Resend error {r.status_code}: {detail}")
        data = r.json()
        return {"id": data.get("id"), "dry_run": False}
