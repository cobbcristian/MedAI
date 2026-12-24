"""FastAPI router for async Rx intake and referral endpoints.

Public endpoints with rate limiting, designed to NOT trigger 401 redirects on the frontend.
"""
import logging
import os

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, field_validator
from typing import Any, Dict, List, Optional

from async_rx_store import (
    ASYNC_RX_PRICING,
    CASH_PHARMACIES,
    REFERRAL_DISCOUNT_CENTS,
    calculate_visit_price,
    get_intake_by_token,
    get_or_create_referral_code,
    get_pricing_catalog,
    init_async_rx_schema,
    submit_intake,
    validate_referral_code,
)

logger = logging.getLogger("medai")

router = APIRouter(prefix="/api", tags=["async-rx"])

from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)


class IntakeSubmitRequest(BaseModel):
    email: str
    phone: Optional[str] = None
    state: str
    category: str
    medication_category: Optional[str] = None
    pharmacy_preference: Optional[str] = None
    selected_pharmacy: Optional[str] = None
    florida_resident_confirmed: bool
    consent_given: bool
    medical_answers: Optional[Dict[str, Any]] = None
    referral_code: Optional[str] = None

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        v = (v or "").strip().lower()
        if not v or "@" not in v or len(v) < 5:
            raise ValueError("valid email required")
        return v

    @field_validator("state")
    @classmethod
    def validate_state(cls, v: str) -> str:
        v = (v or "").strip().upper()
        if len(v) != 2:
            raise ValueError("state must be 2-letter code")
        return v

    @field_validator("category")
    @classmethod
    def validate_category(cls, v: str) -> str:
        v = (v or "").strip().lower()
        if v not in ASYNC_RX_PRICING:
            raise ValueError(f"category must be one of: {', '.join(ASYNC_RX_PRICING.keys())}")
        return v


@router.get("/pricing")
@limiter.limit("60/minute")
async def get_pricing(request: Request):
    """Public pricing catalog for async Rx visits."""
    return get_pricing_catalog()


@router.get("/referrals/validate/{code}")
@limiter.limit("30/minute")
async def validate_referral(
    request: Request,
    code: str,
    email: Optional[str] = Query(None),
):
    """Validate a referral code. Returns {valid: bool, ...}. Never errors on invalid codes.

    Pass email to preview self-referral, reuse, and first-visit eligibility.
    """
    result = validate_referral_code(code, email)
    return result


@router.post("/intake/submit")
@limiter.limit("10/minute")
async def intake_submit(request: Request, req: IntakeSubmitRequest):
    """Submit an async Rx intake form.
    
    Server-side validation:
    - Computes price from category (ignores any client-supplied price)
    - Validates Florida residency
    - Validates consent
    - Applies referral discount (blocking self-referral and repeat use)
    - Generates unique referral code for the patient
    """
    result = submit_intake(
        email=req.email,
        phone=req.phone,
        state=req.state,
        category=req.category,
        medication_category=req.medication_category,
        pharmacy_preference=req.pharmacy_preference,
        selected_pharmacy=req.selected_pharmacy,
        florida_resident_confirmed=req.florida_resident_confirmed,
        consent_given=req.consent_given,
        medical_answers=req.medical_answers,
        referral_code=req.referral_code,
    )
    
    if not result.get("success"):
        raise HTTPException(
            status_code=400,
            detail=result.get("message") or result.get("error", "Submission failed"),
        )

    result["email_sent"] = await _send_intake_confirmation_email(req.email, result)
    return result


async def _send_intake_confirmation_email(email: str, result: Dict[str, Any]) -> bool:
    if not (os.environ.get("RESEND_API_KEY") and os.environ.get("OUTREACH_FROM_EMAIL")):
        return False
    try:
        from services.outreach_email import send_resend_email
        amount = (result.get("final_price_cents") or 0) / 100
        sent = await send_resend_email(
            email,
            "MedAI async Rx request received",
            (
                f"Your {result.get('category_name') or 'async Rx'} request is pending clinician review. "
                f"Payment of ${amount:.2f} will be collected upon review approval."
            ),
        )
        return not bool((sent or {}).get("dry_run"))
    except Exception:
        logger.exception("Async Rx confirmation email send failed")
        return False


@router.get("/intake/confirm/{lookup_token}")
@limiter.limit("30/minute")
async def get_intake_confirmation(request: Request, lookup_token: str):
    """Get intake confirmation by lookup token (limited PII exposure)."""
    result = get_intake_by_token(lookup_token)
    if not result:
        raise HTTPException(status_code=404, detail="Intake not found or token expired")
    return result


@router.get("/pharmacies")
@limiter.limit("60/minute")
async def get_pharmacies(request: Request):
    """Get list of supported cash pharmacies."""
    return {"pharmacies": CASH_PHARMACIES}
