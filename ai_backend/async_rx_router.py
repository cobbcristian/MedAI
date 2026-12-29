"""FastAPI router for async Rx intake and referral endpoints.

Public endpoints with rate limiting, designed to NOT trigger 401 redirects on the frontend.
"""
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field, field_validator
from typing import Any, Dict, Optional

from async_rx_store import (
    ASYNC_RX_PRICING,
    CASH_PHARMACIES,
    CLINICIAN_STATUSES,
    get_intake_by_token,
    get_pricing_catalog,
    lookup_token_is_well_formed,
    submit_intake,
    update_clinician_status,
    validate_referral_code,
)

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

    Pass email to preview whether the discount can apply. Eligibility failures
    return a generic not_eligible reason so the public endpoint is not a
    patient-existence oracle.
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

    # Confirmation mail is not sent yet. Returning immediately keeps a slow
    # mail client from timing out the browser after the intake is already saved.
    result["email_sent"] = False
    return result


@router.get("/intake/confirm/{lookup_token}")
@limiter.limit("30/minute")
async def get_intake_confirmation(request: Request, lookup_token: str):
    """Get intake confirmation by lookup token (limited PII exposure)."""
    if not lookup_token_is_well_formed(lookup_token):
        raise HTTPException(status_code=404, detail="Intake not found or token expired")
    result = get_intake_by_token(lookup_token)
    if not result:
        raise HTTPException(status_code=404, detail="Intake not found or token expired")
    return result


async def _require_admin(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    try:
        from auth import get_user_by_token

        result = get_user_by_token(authorization.replace("Bearer ", "").strip())
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid token")
    if not result:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    user = result["user"]
    if (user.get("role") or "").lower() != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return user


class ClinicianStatusUpdate(BaseModel):
    clinician_status: str = Field(..., min_length=3, max_length=32)

    @field_validator("clinician_status")
    @classmethod
    def validate_status(cls, value: str) -> str:
        status = (value or "").strip().lower()
        if status not in CLINICIAN_STATUSES:
            raise ValueError(f"clinician_status must be one of: {', '.join(CLINICIAN_STATUSES)}")
        return status


@router.patch("/intake/admin/{intake_id}/clinician-status")
@limiter.limit("30/minute")
async def admin_update_clinician_status(
    request: Request,
    intake_id: str,
    body: ClinicianStatusUpdate,
    _admin: Dict[str, Any] = Depends(_require_admin),
):
    """Admin-only clinician decision. Patients cannot mark a visit prescribed."""
    if not intake_id or len(intake_id) > 64:
        raise HTTPException(status_code=404, detail="Intake not found")
    updated = update_clinician_status(intake_id, body.clinician_status)
    if not updated:
        raise HTTPException(status_code=404, detail="Intake not found")
    return updated


@router.get("/pharmacies")
@limiter.limit("60/minute")
async def get_pharmacies(request: Request):
    """Get list of supported cash pharmacies."""
    return {"pharmacies": CASH_PHARMACIES}
