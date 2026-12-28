"""Public Stripe Checkout and webhook routes for async Rx visits."""
from typing import Optional

from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel, field_validator
from slowapi import Limiter
from slowapi.util import get_remote_address

from async_rx_payments import (
    create_checkout_session,
    session_status,
    verify_and_process_webhook,
)

router = APIRouter(prefix="/api", tags=["async-rx-payments"])
limiter = Limiter(key_func=get_remote_address)


class CheckoutRequest(BaseModel):
    intake_id: str
    lookup_token: str
    product_type: Optional[str] = None

    @field_validator("intake_id", "lookup_token")
    @classmethod
    def require_value(cls, value: str) -> str:
        cleaned = (value or "").strip()
        if not cleaned:
            raise ValueError("required")
        return cleaned

    @field_validator("product_type")
    @classmethod
    def validate_product_type(cls, value: Optional[str]) -> Optional[str]:
        if value is None or str(value).strip() == "":
            return None
        cleaned = str(value).strip().lower()
        if cleaned not in {"visit", "refill", "bundle"}:
            raise ValueError("product_type must be visit, refill, or bundle")
        return cleaned


@router.post("/payments/checkout")
@limiter.limit("10/minute")
async def create_async_rx_checkout(request: Request, req: CheckoutRequest):
    """Create a Stripe Checkout Session for a submitted async Rx intake."""
    result = create_checkout_session(req.intake_id, req.lookup_token, req.product_type)
    if result.get("error") == "not_found":
        raise HTTPException(status_code=404, detail=result.get("message") or "Intake not found.")
    if result.get("error") == "stripe_unconfigured":
        raise HTTPException(status_code=503, detail=result.get("message") or "Card payment is not configured.")
    if result.get("error") == "payment_processing":
        raise HTTPException(
            status_code=409,
            detail=result.get("message") or "A previous payment is still processing.",
        )
    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("message") or "Checkout could not be started.")
    return result


@router.get("/payments/session/{session_id}")
@limiter.limit("30/minute")
async def get_checkout_session_status(
    request: Request,
    session_id: str,
    x_async_rx_lookup_token: Optional[str] = Header(None, alias="X-Async-Rx-Lookup-Token"),
):
    """Return local payment status for a Checkout Session after redirect."""
    result = session_status(session_id, x_async_rx_lookup_token)
    if not result.get("success"):
        raise HTTPException(status_code=404, detail=result.get("message") or "Checkout session not found.")
    return result


@router.post("/stripe/webhook")
async def stripe_webhook(request: Request):
    """Verify the Stripe signature against the raw body and persist payment status."""
    payload = await request.body()
    signature = request.headers.get("stripe-signature")
    result = verify_and_process_webhook(payload, signature)
    status_code = int(result.get("status_code") or 400)
    if status_code != 200:
        raise HTTPException(status_code=status_code, detail=result.get("error") or "Webhook rejected.")
    return {
        "success": True,
        "duplicate": bool(result.get("duplicate")),
        "ignored": bool(result.get("ignored")),
    }
