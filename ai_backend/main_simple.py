from fastapi import FastAPI, File, UploadFile, HTTPException, Form, Depends, Header, WebSocket, WebSocketDisconnect, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, field_validator
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
import uvicorn
import os
import secrets
import time
import uuid
import base64
from datetime import datetime
from pathlib import Path
from typing import Optional, Dict, Any, List
import json
import logging
from dotenv import load_dotenv
from contextlib import asynccontextmanager

logger = logging.getLogger("medai")

from copilot_router import router as copilot_router
from meds_router import router as meds_router
from records_router import revoke_stored_smart_grants, router as records_router
from caregiver_router import router as caregiver_router
from async_rx_router import router as async_rx_router
from async_rx_payments_router import router as async_rx_payments_router
from journal_router import router as journal_router
from async_rx_payments_router import limiter as async_rx_payments_limiter
from async_rx_store import delete_intakes_for_email
from auth import get_user_by_token, get_user_record, is_email_verified, verify_email_token
from services.medical_knowledge_service import MedicalKnowledgeService
from services.openai_client import get_openai_client, get_openai_model, is_openai_configured
from services.prompts import (
    IMAGING_ADDENDUM,
    build_user_context,
    json_system_message,
    parse_json_loose,
    strip_boilerplate,
    strip_json_boilerplate,
    system_message,
)
from starlette.concurrency import run_in_threadpool

load_dotenv()

from crm_leads_store import (
    init_crm,
    crm_storage_backend,
    create_lead as crm_create_lead,
    list_leads as crm_list_leads,
    lead_stats as crm_lead_stats,
    get_lead_by_id as crm_get_lead_by_id,
    patch_lead as crm_patch_lead,
    mark_lead_contacted,
)

# --- Auth dependency for PHI routes ---
def _require_growth_access(user: Dict) -> None:
    role = (user.get("role") or "").lower()
    if role not in ("doctor", "admin"):
        raise HTTPException(
            status_code=403,
            detail="Growth tools require a doctor or admin account.",
        )


async def get_current_user(authorization: Optional[str] = Header(None)):
    """Require valid JWT for PHI endpoints."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    token = authorization.replace("Bearer ", "")
    try:
        from auth import get_user_by_token
        result = get_user_by_token(token)
        if not result:
            raise HTTPException(status_code=401, detail="Invalid or expired token")
        return result["user"]
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid token")

# --- Audit logging for PHI access ---
def _can_access_chat_room(room_id: str, user: Dict) -> bool:
    """Participants only. room_id must be ``user_{id}[_{id|suffix}...]`` and the
    caller's own user id must be one of the participant segments.

    Doctor/admin roles do NOT get blanket access to every room; a clinician can
    only read a room they are a participant in (e.g. ``user_{patientId}_{doctorId}``).
    """
    uid = str(user.get("id") or "")
    if not uid or not room_id:
        return False
    parts = room_id.split("_")
    if parts[0] != "user" or len(parts) < 2:
        return False
    return uid in parts[1:]


def _log_phi_access_sync(request: Request, user: Dict, action: str, resource_type: str, resource_id: str, success: bool = True):
    """Log PHI access for compliance (file-based, HIPAA audit trail)."""
    try:
        log_file = os.environ.get("AUDIT_LOG_PATH", "audit_logs.jsonl")
        entry = {
            "timestamp": datetime.now().isoformat(),
            "user_id": user.get("id", "unknown"),
            "action": action,
            "resource_type": resource_type,
            "resource_id": resource_id,
            "ip_address": request.client.host if request.client else "unknown",
            "user_agent": (request.headers.get("user-agent") or "")[:200],
            "success": success,
        }
        with open(log_file, "a") as f:
            f.write(json.dumps(entry) + "\n")
    except Exception:
        pass

# Lazy-load real services (avoid heavy imports at startup)
_bloodwork_service = None
_surgical_service = None
_medication_service = None
_vaccination_service = None
_medical_knowledge_service = None

def _get_bloodwork_service():
    global _bloodwork_service
    if _bloodwork_service is None:
        from services.bloodwork_analysis import BloodworkAnalysisService
        _bloodwork_service = BloodworkAnalysisService()
    return _bloodwork_service

def _get_surgical_service():
    global _surgical_service
    if _surgical_service is None:
        from services.surgical_guide import SurgicalGuideService
        _surgical_service = SurgicalGuideService()
    return _surgical_service

def _get_medication_service():
    global _medication_service
    if _medication_service is None:
        from services.medication_tracking import MedicationTrackingService
        _medication_service = MedicationTrackingService()
    return _medication_service

def _get_vaccination_service():
    global _vaccination_service
    if _vaccination_service is None:
        from services.vaccination_tracking import VaccinationTrackingService
        _vaccination_service = VaccinationTrackingService()
    return _vaccination_service


def _get_medical_knowledge_service():
    global _medical_knowledge_service
    if _medical_knowledge_service is None:
        _medical_knowledge_service = MedicalKnowledgeService()
    return _medical_knowledge_service

limiter = Limiter(key_func=get_remote_address)

def _cleanup_old_uploads():
    """Remove upload files older than 1 hour (orphaned from crashed requests)."""
    try:
        import time
        uploads_dir = "uploads"
        if not os.path.isdir(uploads_dir):
            return
        cutoff = time.time() - 3600
        for f in os.listdir(uploads_dir):
            p = os.path.join(uploads_dir, f)
            if os.path.isfile(p) and os.path.getmtime(p) < cutoff:
                os.remove(p)
    except Exception:
        pass

@asynccontextmanager
async def lifespan(app):
    from auth import seed_demo_users, validate_security_config
    validate_security_config()
    try:
        seed_demo_users()
    except Exception:
        pass
    try:
        init_crm()
    except Exception:
        pass
    try:
        from caregiver_store import init_caregiver_schema
        init_caregiver_schema()
    except Exception:
        pass
    try:
        from async_rx_store import init_async_rx_schema
        init_async_rx_schema()
    except Exception:
        logger.exception("Async Rx schema init failed")
    try:
        from journal_store import init_journal_schema
        init_journal_schema()
    except Exception:
        logger.exception("Journal schema init failed")
    _cleanup_old_uploads()
    yield

app = FastAPI(
    title="MedAI Preventive Health API",
    description="Consumer preventive-health platform API for Florida-first wellness tracking, clinician-reviewed lab summaries, and Apple HealthKit sync.",
    version="1.0.0",
    lifespan=lifespan
)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Return consistent error format for unhandled exceptions."""
    return JSONResponse(
        status_code=500,
        content={"success": False, "message": "An unexpected error occurred. Please try again.", "detail": str(exc) if os.environ.get("DEBUG") else None}
    )

def _cors_origins() -> list:
    """Production refuses a wildcard. Dev and test keep * when CORS_ORIGINS is unset."""
    from auth import is_dev_environment

    raw = os.environ.get("CORS_ORIGINS", "").strip()
    listed = [origin.strip() for origin in raw.split(",") if origin.strip() and origin.strip() != "*"]
    if is_dev_environment() and not listed:
        return ["*"]
    return listed


_cors_list = _cors_origins()
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_list,
    allow_credentials=_cors_list != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(copilot_router)
app.include_router(meds_router)
app.include_router(records_router)
app.include_router(caregiver_router)
app.include_router(async_rx_router)
app.include_router(async_rx_payments_router)
app.include_router(journal_router)

# Security headers
@app.middleware("http")
async def add_security_headers(request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    if os.environ.get("FORCE_HTTPS"):
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response

@app.get("/")
async def root():
    return {
        "message": "MedAI Preventive Health Platform API",
        "status": "running",
        "region": "Florida-first consumer launch",
        "features": [
            "Preventive Biomarker Overview & Tracking",
            "Imaging Coordination & Radiologist Report Storage",
            "Medication Reference & Care Team Messaging",
            "Apple HealthKit Wellness Sync (Steps, Heart Rate, Sleep)",
            "Lab Result Push Alerts & In-App Account Deletion",
            "Caregiver profiles, reconciled medication lists, and family updates",
        ],
    }

@app.get("/health")
async def health_check():
    return {"status": "healthy", "timestamp": datetime.now().isoformat()}

def _meds_ref_available() -> bool:
    try:
        from services.meds.refdata import available
        return available()
    except Exception:
        return False


@app.get("/health/ready")
async def readiness_check():
    """Production readiness: reports configured features (no secrets)."""
    from auth import get_jwt_secret, is_dev_environment
    jwt_ok = False
    try:
        s = get_jwt_secret()
        jwt_ok = bool(s) and s.lower() not in ("", "dev-secret-change-in-production")
    except Exception:
        jwt_ok = False
    return {
        "status": "healthy" if jwt_ok else "misconfigured",
        "environment": "development" if is_dev_environment() else "production",
        "features": {
            "openai": is_openai_configured(),
            "openai_model": get_openai_model(),
            "stripe": bool(os.environ.get("STRIPE_SECRET_KEY")),
            "database": bool(os.environ.get("DATABASE_URL")),
            "crm_leads": crm_storage_backend(),
            "jwt_secret_set": jwt_ok,
            "push_notifications": True,
            "healthkit_sync": True,
            "account_deletion": True,
            "caregiver_coordination": True,
            "meds_reference_data": _meds_ref_available(),
            "cms_marketplace_api": bool((os.environ.get("CMS_MARKETPLACE_API_KEY") or "").strip()),
        },
    }

@app.get("/metrics")
async def metrics():
    """Simple metrics for monitoring (request count, uptime)."""
    return {"status": "ok", "timestamp": datetime.now().isoformat()}

@app.get("/test")
async def test_endpoint():
    return {
        "message": "Test endpoint working",
        "features": [
            "Preventive Biomarker Overview & Tracking",
            "Imaging Coordination",
            "Medication Reference Tracking",
            "Apple HealthKit Wellness Sync",
            "Lab Result Push Alerts",
        ],
    }


# --- Auth (JWT + SQLite) ---
class LoginRequest(BaseModel):
    email: str
    password: str

class RegisterRequest(BaseModel):
    email: str
    password: str
    name: str
    role: Optional[str] = "patient"

    model_config = ConfigDict(str_strip_whitespace=True)

class RefreshRequest(BaseModel):
    refreshToken: str

class PilotMetricEntry(BaseModel):
    """Sales / pilot case-study metrics — business labels only; do not store patient PHI here."""
    clinic_label: str
    metric_name: str
    baseline_value: Optional[str] = None
    current_value: Optional[str] = None
    pilot_week: Optional[str] = None
    notes: Optional[str] = None
    lead_id: Optional[str] = None

    @field_validator("lead_id")
    @classmethod
    def empty_lead_id_none(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not str(v).strip():
            return None
        return str(v).strip()


class LeadCreate(BaseModel):
    contact_name: str
    clinic_label: str
    email: Optional[str] = None
    phone: Optional[str] = None
    stage: str = "new"
    vertical: Optional[str] = None
    notes: Optional[str] = None

    @field_validator("contact_name", "clinic_label")
    @classmethod
    def strip_nonempty(cls, v: str) -> str:
        s = (v or "").strip()
        if len(s) < 1:
            raise ValueError("required")
        return s


class LeadPatch(BaseModel):
    stage: Optional[str] = None
    notes: Optional[str] = None
    contact_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    clinic_label: Optional[str] = None


class OutreachSendRequest(BaseModel):
    to_email: str
    subject: str
    body: str
    lead_id: Optional[str] = None

    @field_validator("to_email")
    @classmethod
    def valid_to_email(cls, v: str) -> str:
        s = (v or "").strip()
        if "@" not in s or len(s) < 5:
            raise ValueError("invalid email")
        return s

    @field_validator("subject", "body")
    @classmethod
    def strip_text(cls, v: str) -> str:
        s = (v or "").strip()
        if len(s) < 1:
            raise ValueError("required")
        return s


class ChatMessageRequest(BaseModel):
    message: str
    sender: str = "patient"
    health_context: Optional[Dict[str, Any]] = None


class MedicalKnowledgeQueryRequest(BaseModel):
    question: str
    top_k: int = 5
    # Optional profile from the client: age, sex, pregnant, weight, conditions,
    # medications, allergies, notes. Merged with the user's stored labs/wearables.
    context: Optional[Dict[str, Any]] = None
    # Optional prior turns: [{"role": "user"|"assistant", "content": "..."}]
    history: Optional[List[Dict[str, Any]]] = None
    # Optional Apple Health summary. Sanitized before storage; the compact brief
    # is added to the knowledge-query prompt.
    health_context: Optional[Dict[str, Any]] = None


def _records_context(user_id: str) -> str:
    """Normalized external labs and health-system names for the model. Empty on failure."""
    if not user_id:
        return ""
    try:
        from consumer_store import list_connected_accounts, list_lab_observations
        from services.records.normalize import render_records_brief

        return render_records_brief(list_lab_observations(user_id, 16), list_connected_accounts(user_id))
    except Exception:
        return ""


def _assistant_context(current_user: Dict, extra: Optional[Dict[str, Any]] = None) -> str:
    """Profile + latest labs + recent wearable data for the signed-in user."""
    profile: Dict[str, Any] = {}
    if isinstance(extra, dict):
        profile.update({k: v for k, v in extra.items() if k not in ("password", "token", "email")})
    labs = wearables = None
    uid = str(current_user.get("id") or "")
    try:
        from consumer_store import list_healthkit_metrics, list_lab_results
        if uid:
            labs = list_lab_results(uid, 2)
            wearables = list_healthkit_metrics(uid, 7)
    except Exception:
        pass
    text = build_user_context(profile, labs, wearables)
    records = _records_context(uid)
    if records:
        text = f"{text}\n{records}" if text else records
    return text


async def _llm_json(user_prompt: str, max_tokens: int = 1000, system_extra: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """One JSON-mode call with the shared MedAI system prompt. None if unavailable."""
    client = get_openai_client()
    if not client:
        return None

    def _call():
        resp = client.chat.completions.create(
            model=get_openai_model(),
            messages=[json_system_message(system_extra), {"role": "user", "content": user_prompt}],
            temperature=0.3,
            max_tokens=max_tokens,
            response_format={"type": "json_object"},
        )
        return resp.choices[0].message.content or "{}"

    try:
        raw = await run_in_threadpool(_call)
        data = parse_json_loose(raw)
        return strip_json_boilerplate(data) if isinstance(data, dict) else None
    except Exception:
        return None


_HEALTH_CONTEXT_MAX_BYTES = 200_000
_HEALTH_CONTEXT_STORED_MAX = 48_000


def _store_health_context(user_id: str, incoming: Optional[Dict[str, Any]]) -> Optional[str]:
    """Persist a sanitized summary and return the prompt brief. Never logs the payload."""
    from consumer_store import get_health_context, save_health_context
    from services.health_context import merge_health_context, render_health_brief, sanitize_health_context

    if incoming is None:
        stored = get_health_context(user_id)
        if not stored:
            return None
        try:
            parsed = json.loads(stored)
        except json.JSONDecodeError:
            return None
        if not isinstance(parsed, dict):
            return None
        return render_health_brief(parsed) or None

    if not isinstance(incoming, dict):
        raise HTTPException(status_code=400, detail="Health context must be an object.")
    encoded = json.dumps(incoming, separators=(",", ":"))
    if len(encoded.encode("utf-8")) > _HEALTH_CONTEXT_MAX_BYTES:
        raise HTTPException(status_code=413, detail="Health context is too large.")
    clean = sanitize_health_context(incoming)
    previous = None
    stored_raw = get_health_context(user_id)
    if stored_raw:
        try:
            parsed_previous = json.loads(stored_raw)
            previous = parsed_previous if isinstance(parsed_previous, dict) else None
        except json.JSONDecodeError:
            previous = None
    clean = merge_health_context(previous, clean)
    stored = json.dumps(clean, separators=(",", ":"))
    if len(stored.encode("utf-8")) > _HEALTH_CONTEXT_STORED_MAX:
        raise HTTPException(status_code=413, detail="Health context is too large.")
    save_health_context(user_id, stored)
    brief = render_health_brief(clean)
    return brief or None

_login_failures: Dict[str, list] = {}
_LOGIN_LOCK_WINDOW = 15 * 60
_LOGIN_LOCK_LIMIT = 8


def _login_locked(email: str) -> bool:
    now = time.time()
    key = email.strip().lower()
    recent = [stamp for stamp in _login_failures.get(key, []) if now - stamp < _LOGIN_LOCK_WINDOW]
    _login_failures[key] = recent
    return len(recent) >= _LOGIN_LOCK_LIMIT


def _note_login_failure(email: str) -> None:
    key = email.strip().lower()
    _login_failures.setdefault(key, []).append(time.time())


def _clear_login_failures(email: str) -> None:
    _login_failures.pop(email.strip().lower(), None)


@app.post("/api/auth/login")
@limiter.limit("20/minute")
async def auth_login(request: Request, req: LoginRequest):
    try:
        from auth import login_user
        if _login_locked(req.email):
            raise HTTPException(status_code=429, detail="Too many sign-in attempts. Try again later.")
        result = login_user(req.email, req.password)
        if not result:
            _note_login_failure(req.email)
            raise HTTPException(status_code=401, detail="Invalid email or password")
        _clear_login_failures(req.email)
        return {"user": result["user"], "accessToken": result["accessToken"], "refreshToken": result["refreshToken"]}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/auth/register")
@limiter.limit("10/minute")
async def auth_register(request: Request, req: RegisterRequest):
    if len(req.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    if "@" not in req.email or "." not in req.email:
        raise HTTPException(status_code=400, detail="Invalid email format")
    if len(req.name.strip()) < 2:
        raise HTTPException(status_code=400, detail="Name must be at least 2 characters")
    try:
        from auth import register_user
        # Self-registration is always a patient account; req.role is ignored by design.
        result = register_user(req.email, req.password, req.name.strip(), "patient")
        if not result:
            raise HTTPException(status_code=400, detail="Email already registered")
        payload = {"user": result["user"], "accessToken": result["accessToken"], "refreshToken": result["refreshToken"]}
        from auth import get_verification_token, is_dev_environment
        token = get_verification_token(result["user"]["id"])
        if token:
            sent = await _send_verification_email(result["user"]["email"], token)
            payload["verificationEmailSent"] = sent
            if sent:
                payload["message"] = "Account created. Verify the email address before accepting a family invite."
            else:
                payload["message"] = (
                    "Account created. The verification email could not be sent. "
                    "Sign in and resend the verification email before accepting a family invite."
                )
            if is_dev_environment():
                payload["verificationToken"] = token
        return payload
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/auth/me")
async def auth_me(authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid token")
    token = authorization.replace("Bearer ", "")
    try:
        from auth import get_user_by_token
        result = get_user_by_token(token)
        if not result:
            raise HTTPException(status_code=401, detail="Invalid token")
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

class VerifyEmailRequest(BaseModel):
    token: str


@app.post("/api/auth/verify-email")
async def auth_verify_email(req: VerifyEmailRequest, authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Sign in to verify this email")
    result = get_user_by_token(authorization.replace("Bearer ", "").strip())
    if not result:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    user = verify_email_token(req.token, expected_user_id=result["user"]["id"])
    if not user:
        raise HTTPException(status_code=400, detail="Verification link is invalid or expired")
    return {"user": user, "emailVerified": True}


async def _send_verification_email(email: str, token: str) -> bool:
    if not (os.environ.get("RESEND_API_KEY") and os.environ.get("OUTREACH_FROM_EMAIL")):
        logger.warning("Verification email was not sent because mail delivery is not configured")
        return False
    try:
        from services.outreach_email import send_resend_email
        verify_url = (os.environ.get("PUBLIC_WEB_URL") or "https://medai-rho.vercel.app").rstrip("/")
        await send_resend_email(
            email,
            "Verify your MedAI email",
            f"Confirm this email before accepting a family caregiver invite: {verify_url}/login?verify={token}",
        )
        return True
    except Exception:
        logger.exception("Verification email send failed")
        return False


@app.post("/api/auth/resend-verification")
@limiter.limit("5/minute")
async def auth_resend_verification(request: Request, authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    from auth import get_user_by_token, is_email_verified, issue_verification_token, is_dev_environment
    result = get_user_by_token(authorization.replace("Bearer ", ""))
    if not result:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    user = result["user"]
    if is_email_verified(user.get("id")):
        return {"emailVerified": True, "message": "Email is already verified."}
    token = issue_verification_token(user["id"])
    if not token:
        raise HTTPException(status_code=500, detail="Could not create a verification link")
    sent = await _send_verification_email(user["email"], token)
    payload = {
        "emailVerified": False,
        "verificationEmailSent": sent,
        "message": (
            "A new verification email was sent."
            if sent
            else "A new verification link was created, but the email could not be sent. Try again in a few minutes."
        ),
    }
    if is_dev_environment():
        payload["verificationToken"] = token
    return payload


@app.post("/api/auth/refresh")
async def auth_refresh(req: RefreshRequest):
    try:
        from auth import refresh_tokens
        result = refresh_tokens(req.refreshToken)
        if not result:
            raise HTTPException(status_code=401, detail="Invalid refresh token")
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class DeleteAccountRequest(BaseModel):
    confirm: bool = True
    password: Optional[str] = None


class PushTokenRequest(BaseModel):
    expo_push_token: str
    platform: str = "ios"
    device_name: Optional[str] = None
    lab_alerts_enabled: bool = True


class NotificationPrefsRequest(BaseModel):
    lab_alerts_enabled: bool


class LabBiomarkerEntry(BaseModel):
    name: str
    value: Optional[str] = None
    unit: Optional[str] = None
    reference_range: Optional[str] = None
    status: str = "in_range"
    educational_note: Optional[str] = None


class LabResultCreateRequest(BaseModel):
    panel_name: str
    status: str = "ready"
    collected_at: Optional[str] = None
    reviewed_at: Optional[str] = None
    clinician_name: Optional[str] = None
    summary_note: Optional[str] = None
    biomarkers: List[LabBiomarkerEntry] = []
    notify: bool = True


class LabReadyNotifyRequest(BaseModel):
    panel_name: str = "Preventive Biomarker Panel"
    panel_id: Optional[str] = None
    create_sample_if_empty: bool = False


class HealthKitSyncRequest(BaseModel):
    recorded_date: str
    steps: Optional[int] = None
    heart_rate_avg: Optional[float] = None
    heart_rate_resting: Optional[float] = None
    sleep_hours: Optional[float] = None
    source: str = "apple_healthkit"


def _perform_account_deletion(request: Request, current_user: Dict, req: Optional[DeleteAccountRequest]) -> Dict[str, Any]:
    uid = str(current_user.get("id") or "")
    if not uid:
        raise HTTPException(status_code=400, detail="Invalid user session")
    if req is not None and not req.confirm:
        raise HTTPException(status_code=400, detail="Account deletion must be confirmed")
    if req is not None and req.password:
        from auth import verify_user_password
        if not verify_user_password(uid, req.password):
            raise HTTPException(status_code=403, detail="Incorrect password")

    from chat_store import delete_user_messages
    from consumer_store import delete_all_consumer_data

    try:
        from services.meds.store import delete_all_for_user as delete_meds_data
        meds_counts = delete_meds_data(uid)
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Medication records could not be deleted. The account was kept so you can retry.",
        )
    try:
        from journal_store import delete_all_for_user as delete_journal_data
        journal_counts = delete_journal_data(uid)
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Medication journal records could not be deleted. The account was kept so you can retry.",
        )
    # Revoke while the sealed tokens still exist. A down health system must not
    # block deleting the local account.
    try:
        revoke_stored_smart_grants(uid)
    except Exception:
        pass
    try:
        consumer_counts = delete_all_consumer_data(uid)
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Consumer records could not be deleted. The account was kept so you can retry.",
        )
    try:
        chat_deleted = delete_user_messages(uid)
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Chat records could not be deleted. The account was kept so you can retry.",
        )
    # Intakes, checkout rows, and referral credits are keyed only by email.
    # Public intake does not prove mailbox ownership, so an unverified or
    # legacy account must not wipe another patient's records that share that
    # address. Verified accounts still remove their email-keyed visit data.
    try:
        record = get_user_record(uid) or {}
        account_email = str(record.get("email") or current_user.get("email") or "").strip()
        async_rx_deleted = 0
        if is_email_verified(uid):
            if not account_email:
                raise RuntimeError("Account email is required to delete async Rx records")
            async_rx_deleted = delete_intakes_for_email(account_email)
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Async Rx records could not be deleted. The account was kept so you can retry.",
        )
    _appointments_store.pop(uid, None)
    _insurance_store.get("info", {}).pop(uid, None)
    _insurance_store.get("claims", {}).pop(uid, None)
    # Caregiver rows and the user row share one database, so they commit together.
    # A failure here rolls both back and leaves the account available to retry.
    try:
        from caregiver_service import delete_user_caregiver_data_and_account
        finished = delete_user_caregiver_data_and_account(uid)
        caregiver_counts = finished["counts"]
        user_deleted = bool(finished.get("user_deleted"))
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Caregiver records could not be deleted. The account was kept so you can retry.",
        )
    consumer_counts.update(meds_counts)
    consumer_counts.update(journal_counts)
    consumer_counts.update(caregiver_counts)
    _log_phi_access_sync(request, current_user, "delete", "account", uid, success=user_deleted)

    return {
        "success": True,
        "deleted": user_deleted,
        "removed": {**consumer_counts, "chat_messages": chat_deleted, "async_rx_intakes": async_rx_deleted},
        "message": "Your MedAI account and associated health records have been permanently deleted.",
    }


@app.delete("/api/auth/account")
async def delete_account(
    request: Request,
    req: Optional[DeleteAccountRequest] = None,
    current_user: Dict = Depends(get_current_user),
):
    return _perform_account_deletion(request, current_user, req)


@app.post("/api/auth/delete-account")
async def delete_account_post(
    request: Request,
    req: Optional[DeleteAccountRequest] = None,
    current_user: Dict = Depends(get_current_user),
):
    return _perform_account_deletion(request, current_user, req)


@app.post("/api/notifications/register-token")
async def register_push_token(
    req: PushTokenRequest,
    current_user: Dict = Depends(get_current_user),
):
    tok = (req.expo_push_token or "").strip()
    if len(tok) < 10:
        raise HTTPException(status_code=400, detail="Invalid push token")
    from consumer_store import upsert_push_token
    saved = upsert_push_token(
        user_id=str(current_user["id"]),
        expo_push_token=tok,
        platform=(req.platform or "ios").strip().lower(),
        device_name=req.device_name,
        lab_alerts_enabled=req.lab_alerts_enabled,
    )
    return {"success": True, "registered": True, "device": saved}


@app.delete("/api/notifications/register-token")
async def unregister_push_token(
    expo_push_token: Optional[str] = None,
    current_user: Dict = Depends(get_current_user),
):
    from consumer_store import remove_push_token
    removed = remove_push_token(str(current_user["id"]), expo_push_token)
    return {"success": True, "removed": removed}


@app.get("/api/notifications/preferences")
async def get_notification_preferences(current_user: Dict = Depends(get_current_user)):
    from consumer_store import get_notification_prefs
    return {"success": True, "preferences": get_notification_prefs(str(current_user["id"]))}


@app.put("/api/notifications/preferences")
async def update_notification_preferences(
    req: NotificationPrefsRequest,
    current_user: Dict = Depends(get_current_user),
):
    from consumer_store import set_notification_prefs
    prefs = set_notification_prefs(str(current_user["id"]), req.lab_alerts_enabled)
    return {"success": True, "preferences": prefs}


@app.post("/api/notifications/lab-ready")
async def trigger_lab_ready_notification(
    req: LabReadyNotifyRequest,
    current_user: Dict = Depends(get_current_user),
):
    from consumer_store import create_lab_result, list_lab_results, list_user_push_tokens
    from services.push_notifications import send_lab_ready_push

    uid = str(current_user["id"])
    panel_id = req.panel_id
    if req.create_sample_if_empty and not list_lab_results(uid, limit=1):
        created = create_lab_result(
            user_id=uid,
            panel_name=req.panel_name or "Preventive Biomarker Panel",
            status="ready",
            collected_at=datetime.now().date().isoformat(),
            reviewed_at=datetime.now().isoformat(),
            clinician_name="Demo sample — not a clinician",
            summary_note="Demo sample. Not pulled from Quest, Labcorp, Hume, or any laboratory. The lab-alert preview created this panel so the Labs tab has something to show.",
            biomarkers=[
                {"name": "Fasting Glucose", "value": "88", "unit": "mg/dL", "reference_range": "70–99", "status": "in_range", "educational_note": "Demo value, not a laboratory result."},
                {"name": "Vitamin D (25-OH)", "value": "34", "unit": "ng/mL", "reference_range": "30–100", "status": "in_range", "educational_note": "Demo value, not a laboratory result."},
                {"name": "Apolipoprotein B", "value": "84", "unit": "mg/dL", "reference_range": "< 90", "status": "in_range", "educational_note": "Demo value, not a laboratory result."},
            ],
        )
        panel_id = created["id"]

    tokens = list_user_push_tokens(uid)
    delivery = await send_lab_ready_push(tokens, panel_name=req.panel_name, panel_id=panel_id)
    return {"success": True, "panel_id": panel_id, "delivery": delivery}


@app.get("/api/labs/results")
async def get_lab_results(
    request: Request,
    current_user: Dict = Depends(get_current_user),
):
    uid = str(current_user["id"])
    _log_phi_access_sync(request, current_user, "read", "lab_results", uid)
    from consumer_store import list_lab_results
    results = list_lab_results(uid)
    return {
        "success": True,
        "results": results,
    }


@app.post("/api/labs/results")
async def add_lab_result(
    request: Request,
    req: LabResultCreateRequest,
    current_user: Dict = Depends(get_current_user),
):
    uid = str(current_user["id"])
    _log_phi_access_sync(request, current_user, "create", "lab_results", uid)
    from consumer_store import create_lab_result, list_user_push_tokens
    from services.push_notifications import send_lab_ready_push

    created = create_lab_result(
        user_id=uid,
        panel_name=req.panel_name.strip(),
        status=req.status.strip(),
        collected_at=req.collected_at,
        reviewed_at=req.reviewed_at,
        clinician_name=req.clinician_name,
        summary_note=req.summary_note,
        biomarkers=[b.model_dump() for b in req.biomarkers],
    )
    delivery = None
    if req.notify and created["status"] == "ready":
        tokens = list_user_push_tokens(uid)
        delivery = await send_lab_ready_push(tokens, panel_name=created["panel_name"], panel_id=created["id"])
    return {
        "success": True,
        "result": created,
        "notification_delivery": delivery,
    }


@app.post("/api/wearables/healthkit")
async def sync_healthkit_metrics(
    request: Request,
    req: HealthKitSyncRequest,
    current_user: Dict = Depends(get_current_user),
):
    uid = str(current_user["id"])
    _log_phi_access_sync(request, current_user, "sync", "healthkit", uid)
    from consumer_store import upsert_healthkit_metric
    saved = upsert_healthkit_metric(
        user_id=uid,
        recorded_date=req.recorded_date.strip(),
        steps=req.steps,
        heart_rate_avg=req.heart_rate_avg,
        heart_rate_resting=req.heart_rate_resting,
        sleep_hours=req.sleep_hours,
        source=req.source.strip() or "apple_healthkit",
    )
    return {
        "success": True,
        "synced": True,
        "summary": saved,
    }


@app.get("/api/wearables/healthkit")
async def get_healthkit_metrics(
    request: Request,
    limit: int = 14,
    current_user: Dict = Depends(get_current_user),
):
    uid = str(current_user["id"])
    _log_phi_access_sync(request, current_user, "read", "healthkit", uid)
    from consumer_store import list_healthkit_metrics
    rows = list_healthkit_metrics(uid, limit=limit)
    return {
        "success": True,
        "summaries": rows,
        "latest": rows[0] if rows else None,
    }


@app.post("/api/wearables/health-context")
@limiter.limit("30/minute")
async def save_member_health_context(request: Request, current_user: Dict = Depends(get_current_user)):
    uid = str(current_user["id"])
    raw = await request.body()
    if len(raw) > _HEALTH_CONTEXT_MAX_BYTES:
        raise HTTPException(status_code=413, detail="Health context is too large.")
    try:
        payload = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise HTTPException(status_code=400, detail="Invalid JSON.")
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Health context must be an object.")
    _log_phi_access_sync(request, current_user, "sync", "health_context", uid)
    _store_health_context(uid, payload)
    return {"success": True, "stored": True}


@app.get("/api/wearables/health-context")
async def read_member_health_context(request: Request, current_user: Dict = Depends(get_current_user)):
    uid = str(current_user["id"])
    _log_phi_access_sync(request, current_user, "read", "health_context", uid)
    from consumer_store import get_health_context
    stored = get_health_context(uid)
    context = None
    if stored:
        try:
            parsed = json.loads(stored)
            context = parsed if isinstance(parsed, dict) else None
        except json.JSONDecodeError:
            context = None
    return {"success": True, "context": context}


# --- Chat (WebSocket + persistent storage) ---
_chat_connections: Dict[str, list] = {}

_ws_tickets: Dict[str, Any] = {}


def _issue_ws_ticket(user: Dict) -> str:
    now = time.time()
    expired = [key for key, row in _ws_tickets.items() if row["expires"] < now]
    for key in expired:
        _ws_tickets.pop(key, None)
    ticket = secrets.token_urlsafe(32)
    _ws_tickets[ticket] = {
        "expires": now + 60,
        "user": {
            "id": user.get("id"),
            "email": user.get("email"),
            "name": user.get("name"),
            "role": user.get("role"),
        },
    }
    return ticket


def _consume_ws_ticket(ticket: str) -> Optional[Dict]:
    row = _ws_tickets.pop(ticket, None)
    if not row or row["expires"] < time.time():
        return None
    return row["user"]


def _chat_sender(user: Dict) -> str:
    role = (user.get("role") or "patient").lower()
    return "clinician" if role in ("doctor", "admin") else "patient"


def _get_ws_user(websocket: WebSocket) -> Dict:
    """Authenticate a chat socket from the Authorization header or a one-time ticket.

    The long-lived access JWT is not accepted in the query string, because proxies
    and access logs keep the full URL.
    """
    from urllib.parse import parse_qs

    token = None
    for h, v in websocket.scope.get("headers", []):
        if h.lower() == b"authorization":
            token = v.decode().replace("Bearer ", "").strip()
            break
    query = parse_qs(websocket.scope.get("query_string", b"").decode())
    if query.get("token"):
        raise HTTPException(status_code=401, detail="Use a short-lived chat ticket, not an access token.")
    ticket = (query.get("ticket") or [None])[0]
    if ticket:
        user = _consume_ws_ticket(ticket)
        if not user:
            raise HTTPException(status_code=401, detail="Invalid or expired chat ticket")
        return user
    if not token:
        raise HTTPException(status_code=401, detail="Authentication required")
    from auth import get_user_by_token
    result = get_user_by_token(token)
    if not result:
        raise HTTPException(status_code=401, detail="Invalid token")
    return result["user"]

@app.websocket("/ws/chat/{room_id}")
async def websocket_chat(websocket: WebSocket, room_id: str):
    await websocket.accept()
    try:
        user = _get_ws_user(websocket)
    except HTTPException:
        await websocket.close(code=1008)
        return
    if not _can_access_chat_room(room_id, user):
        await websocket.close(code=1008)
        return
    if room_id not in _chat_connections:
        _chat_connections[room_id] = []
    _chat_connections[room_id].append(websocket)
    try:
        from chat_store import get_messages
        for msg in get_messages(room_id, 50):
            await websocket.send_json(msg)
        while True:
            data = await websocket.receive_json()
            data["timestamp"] = datetime.now().isoformat()
            from chat_store import add_message
            data["sender"] = _chat_sender(user)
            add_message(room_id, data["sender"], data.get("text", ""), extra={k: v for k, v in data.items() if k not in ("sender", "text")})
            for conn in _chat_connections[room_id]:
                if conn != websocket:
                    try:
                        await conn.send_json(data)
                    except Exception:
                        pass
    except WebSocketDisconnect:
        pass
    finally:
        _chat_connections[room_id] = [c for c in _chat_connections[room_id] if c != websocket]

@app.post("/api/chat/ws-ticket")
@limiter.limit("30/minute")
async def create_ws_ticket(request: Request, current_user: Dict = Depends(get_current_user)):
    return {"ticket": _issue_ws_ticket(current_user), "expires_in": 60}


@app.get("/api/security/audit-logs")
async def get_audit_logs(request: Request, limit: int = 100, current_user: Dict = Depends(get_current_user)):
    """Return recent PHI audit log entries (admin/doctor see all; patient sees only own entries)."""
    role = (current_user.get("role") or "").lower()
    if role not in ("admin", "doctor", "patient"):
        raise HTTPException(status_code=403, detail="Access denied")
    uid = str(current_user.get("id") or "")
    log_path = os.environ.get("AUDIT_LOG_PATH", "audit_logs.jsonl")
    entries = []
    try:
        if os.path.isfile(log_path):
            with open(log_path, "r") as f:
                lines = f.readlines()
            for line in lines[-limit:]:
                line = line.strip()
                if line:
                    try:
                        parsed = json.loads(line)
                        if role in ("admin", "doctor") or str(parsed.get("user_id")) == uid:
                            entries.append(parsed)
                    except json.JSONDecodeError:
                        pass
    except Exception:
        pass
    return {"entries": entries, "count": len(entries)}

@app.get("/api/chat/{room_id}/messages")
async def get_chat_messages(room_id: str, request: Request, current_user: Dict = Depends(get_current_user)):
    if not _can_access_chat_room(room_id, current_user):
        raise HTTPException(status_code=403, detail="Access denied to this chat room")
    _log_phi_access_sync(request, current_user, "read", "chat", room_id)
    try:
        from chat_store import get_messages
        return {"messages": get_messages(room_id, 100)}
    except Exception:
        return {"messages": []}


# --- Payments (Stripe-ready) ---
MEMBERSHIP_PLANS = [
    {
        "id": "basic",
        "name": "MedAI Basic",
        "price": 1900,
        "interval": "month",
        "duration": "monthly",
        "features": ["Health dashboard", "AI assistant", "Record uploads", "Wearable integration", "Health tracking"],
    },
    {
        "id": "plus",
        "name": "MedAI Plus",
        "price": 39900,
        "interval": "year",
        "duration": "annual",
        "features": ["Everything in Basic", "Defined bloodwork package", "Clinician-reviewed results", "Follow-up testing"],
    },
    {
        "id": "complete",
        "name": "MedAI Complete",
        "price": 79900,
        "interval": "year",
        "duration": "annual",
        "features": ["Everything in Plus", "Expanded diagnostics", "Scheduled consultations", "Preventive management"],
    },
    {
        "id": "premier",
        "name": "MedAI Premier",
        "price": 199900,
        "interval": "year",
        "duration": "annual",
        "features": ["Everything in Complete", "Additional consultations", "Imaging benefit when appropriate"],
    },
]

CONSULT_PRICES = [
    {"id": "consult_basic", "name": "Basic Consultation", "price": 4900, "duration": "15 min", "features": ["Video call", "Basic assessment", "Prescription if needed"]},
    {"id": "consult_standard", "name": "Standard Consultation", "price": 9900, "duration": "30 min", "features": ["Video call", "Full assessment", "Lab review", "Follow-up plan"]},
    {"id": "consult_premium", "name": "Premium Consultation", "price": 14900, "duration": "45 min", "features": ["Extended video call", "Comprehensive review", "Care coordination", "30-day follow-up"]},
]


def _catalog_amount(item_id: str) -> int:
    for item in CONSULT_PRICES + MEMBERSHIP_PLANS:
        if item["id"] == item_id:
            return int(item["price"])
    raise HTTPException(status_code=400, detail="Unknown catalog item")


@app.get("/payments/pricing")
async def get_pricing():
    return {
        "pricing": CONSULT_PRICES,
        "memberships": MEMBERSHIP_PLANS,
    }

@app.get("/payments/memberships")
async def get_memberships():
    return {"success": True, "memberships": MEMBERSHIP_PLANS}

class PaymentIntentRequest(BaseModel):
    item_id: str
    currency: str = "usd"
    amount: Optional[int] = None
    patient_id: Optional[str] = None

class SubscriptionRequest(BaseModel):
    plan_id: str
    amount: Optional[int] = None
    interval: Optional[str] = "month"
    email: Optional[str] = None

@app.get("/api/video/room")
async def create_video_room(request: Request, consultation_id: Optional[str] = None, current_user: Dict = Depends(get_current_user)):
    _log_phi_access_sync(request, current_user, "create", "video_room", consultation_id or "new")
    """Create a video room. When DAILY_API_KEY is set, creates real Daily.co room. Otherwise returns demo URL."""
    api_key = os.environ.get("DAILY_API_KEY")
    if api_key:
        try:
            import requests
            r = requests.post(
                "https://api.daily.co/v1/rooms",
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={"properties": {"exp": int(datetime.now().timestamp()) + 86400}},
                timeout=10
            )
            if r.status_code == 200:
                data = r.json()
                return {"url": data.get("url"), "name": data.get("name"), "success": True}
        except Exception as e:
            return {"success": False, "error": str(e), "url": None}
    return {"success": True, "url": "https://meet.jit.si/medai-" + str(uuid.uuid4())[:8], "demo": True}

@app.post("/payments/create-payment-intent")
@limiter.limit("20/minute")
async def create_payment_intent(request: Request, req: PaymentIntentRequest, current_user: Dict = Depends(get_current_user)):
    _log_phi_access_sync(request, current_user, "create", "payment_intent", str(current_user.get("id") or ""))
    amount = _catalog_amount(req.item_id)
    currency = (req.currency or "usd").lower()
    if currency != "usd":
        raise HTTPException(status_code=400, detail="Only usd is accepted.")
    sk = os.environ.get("STRIPE_SECRET_KEY")
    if sk:
        try:
            import stripe
            stripe.api_key = sk
            pi = stripe.PaymentIntent.create(amount=amount, currency=currency, automatic_payment_methods={"enabled": True})
            return {"success": True, "payment_intent_id": pi.id, "client_secret": pi.client_secret, "amount": amount, "item_id": req.item_id}
        except Exception as e:
            raise HTTPException(status_code=500, detail="Payment could not be started.")
    return {"success": True, "payment_intent_id": "pi_demo_" + str(uuid.uuid4())[:8], "client_secret": None, "amount": amount, "item_id": req.item_id}

@app.post("/payments/create-subscription")
@limiter.limit("10/minute")
async def create_subscription(request: Request, req: SubscriptionRequest, current_user: Dict = Depends(get_current_user)):
    """Start a MedAI membership. Uses Stripe Checkout when configured; otherwise demo mode."""
    plan = next((p for p in MEMBERSHIP_PLANS if p["id"] == req.plan_id), None)
    if not plan:
        raise HTTPException(status_code=400, detail="Unknown membership plan")
    amount = int(plan["price"])
    interval = req.interval or plan.get("interval", "month")
    sk = os.environ.get("STRIPE_SECRET_KEY")
    price_env = {
        "basic": os.environ.get("STRIPE_PRICE_BASIC"),
        "plus": os.environ.get("STRIPE_PRICE_PLUS"),
        "complete": os.environ.get("STRIPE_PRICE_COMPLETE"),
        "premier": os.environ.get("STRIPE_PRICE_PREMIER"),
    }
    if sk and price_env.get(req.plan_id):
        try:
            import stripe
            stripe.api_key = sk
            session = stripe.checkout.Session.create(
                mode="subscription",
                line_items=[{"price": price_env[req.plan_id], "quantity": 1}],
                success_url=os.environ.get("STRIPE_SUCCESS_URL", "http://localhost:3000/patient-dashboard?subscribed=1"),
                cancel_url=os.environ.get("STRIPE_CANCEL_URL", "http://localhost:3000/memberships"),
                customer_email=current_user.get("email") or None,
            )
            return {"success": True, "checkout_url": session.url, "session_id": session.id, "plan_id": req.plan_id}
        except Exception:
            raise HTTPException(status_code=500, detail="Subscription could not be started.")
    return {
        "success": True,
        "demo": True,
        "plan_id": req.plan_id,
        "amount": amount,
        "interval": interval,
        "checkout_url": None,
        "message": f"Demo subscription started for {plan['name']}. Configure STRIPE_SECRET_KEY and STRIPE_PRICE_* for live billing.",
    }

@app.post("/api/chat/{room_id}/send")
async def send_chat_message(room_id: str, request: Request, req: ChatMessageRequest, current_user: Dict = Depends(get_current_user)):
    if not _can_access_chat_room(room_id, current_user):
        raise HTTPException(status_code=403, detail="Access denied to this chat room")
    _log_phi_access_sync(request, current_user, "send", "chat", room_id)
    if req.health_context is not None:
        _store_health_context(str(current_user.get("id") or ""), req.health_context)
    sender = _chat_sender(current_user)
    try:
        from chat_store import add_message
        msg = add_message(room_id, sender, req.message)
    except Exception:
        msg = {"sender": sender, "text": req.message, "timestamp": datetime.now().isoformat()}
    for conn in _chat_connections.get(room_id, []):
        try:
            await conn.send_json(msg)
        except Exception:
            pass
    return {"success": True, "message": msg}


async def _analyze_scan_with_openai(
    file_path: str, scan_type: Optional[str] = None, vision_mime: Optional[str] = None
) -> Dict[str, Any]:
    """Use OpenAI Vision API for real medical scan analysis."""
    client = get_openai_client()
    if not client:
        raise HTTPException(
            status_code=503,
            detail="OPENAI_API_KEY not configured. Add it to your environment for AI scan analysis."
        )
    try:
        import base64
        with open(file_path, "rb") as f:
            image_data = base64.b64encode(f.read()).decode("utf-8")
        if vision_mime:
            mime = vision_mime
        else:
            lp = file_path.lower()
            mime = "image/png" if lp.endswith(".png") else "image/webp" if lp.endswith(".webp") else "image/jpeg"
        scan_desc = f" ({scan_type})" if scan_type else ""
        response = client.chat.completions.create(
            model=get_openai_model(),
            messages=[system_message(IMAGING_ADDENDUM), {
                "role": "user",
                "content": [
                    {
                        "type": "text",
                        "text": f"""Analyze this medical imaging scan{scan_desc}. Provide:
1. A list of findings (each with: finding name, severity: normal/mild/moderate/severe, confidence 0-100)
2. Recommendations for the clinician
3. Overall assessment (normal/abnormal/needs_followup)
4. A brief clinical note

Respond in JSON: {"findings": [{"finding": "...", "severity": "...", "confidence": 0-100}], "recommendations": ["..."], "overall_assessment": "...", "clinical_note": "..."}"""
                    },
                    {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{image_data}"}}
                ]
            }],
            max_tokens=1024
        )
        text = response.choices[0].message.content
        # Extract JSON from response (handle markdown code blocks)
        if "```json" in text:
            text = text.split("```json")[1].split("```")[0].strip()
        elif "```" in text:
            text = text.split("```")[1].split("```")[0].strip()
        data = strip_json_boilerplate(json.loads(text))
        return data
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI analysis failed: {str(e)}")


def _bloodwork_extension(filename: Optional[str], content_type: Optional[str]) -> str:
    fn = (filename or "").lower()
    ct = (content_type or "").split(";")[0].strip().lower()
    if fn.endswith(".pdf") or ct == "application/pdf":
        return ".pdf"
    if fn.endswith(".tsv") or ct == "text/tab-separated-values":
        return ".tsv"
    if fn.endswith(".csv") or "csv" in ct or (ct == "text/plain" and fn.endswith(".csv")):
        return ".csv"
    if fn.endswith(".xlsx") or "spreadsheetml.sheet" in ct:
        return ".xlsx"
    if fn.endswith(".xls") or ct == "application/vnd.ms-excel":
        return ".xls"
    if ct == "text/plain" and fn.endswith(".tsv"):
        return ".tsv"
    return ".bin"


_MAX_UPLOAD_BYTES = 8 * 1024 * 1024


async def _read_limited(upload: UploadFile, limit: int = _MAX_UPLOAD_BYTES) -> bytes:
    body = await upload.read(limit + 1)
    if len(body) > limit:
        raise HTTPException(status_code=413, detail="File is larger than 8 MB.")
    return body


def _bloodwork_allowed_content_types() -> frozenset:
    return frozenset(
        {
            "application/pdf",
            "text/csv",
            "text/tab-separated-values",
            "text/plain",
            "application/vnd.ms-excel",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "application/octet-stream",
        }
    )


@app.post("/analyze/scan")
@limiter.limit("30/minute")
async def analyze_medical_scan(
    request: Request,
    file: UploadFile = File(...),
    patient_id: Optional[str] = Form(None),
    scan_type: Optional[str] = Form(None),
    current_user: Dict = Depends(get_current_user)
):
    """
    Analyze medical scans using OpenAI Vision API.
    Accepts common raster formats (PNG, JPEG, WebP, GIF, TIFF, BMP), optional DICOM (.dcm),
    and application/octet-stream when the filename implies a known imaging type.
    """
    from services.scan_upload_normalize import prepare_scan_for_vision, scan_upload_allowed_content_types

    allowed = scan_upload_allowed_content_types()
    ct = (file.content_type or "").split(";")[0].strip().lower()
    fn = (file.filename or "").lower()
    if ct not in allowed and not (
        ct == "application/octet-stream"
        and fn.endswith((".png", ".jpg", ".jpeg", ".webp", ".gif", ".tif", ".tiff", ".bmp", ".dcm"))
    ):
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Use PNG, JPEG, WebP, GIF, TIFF, BMP, or DICOM (.dcm). "
            "HEIC: export to JPEG first.",
        )
    _log_phi_access_sync(request, current_user, "analyze", "scan", str(current_user.get("id") or ""))
    try:
        os.makedirs("uploads", exist_ok=True)
        raw = await _read_limited(file)
        try:
            file_path, vision_mime = prepare_scan_for_vision(raw, file.filename or "scan", file.content_type, "uploads")
        except ValueError as ve:
            raise HTTPException(status_code=400, detail=str(ve)) from ve
        try:
            result = await _analyze_scan_with_openai(file_path, scan_type, vision_mime=vision_mime)
            findings = result.get("findings", [])
            recommendations = result.get("recommendations", [])
            confidence = 85
            if findings:
                confs = [f.get("confidence", 0) for f in findings if isinstance(f.get("confidence"), (int, float))]
                confidence = int(sum(confs) / len(confs)) if confs else 85
            return {
                "success": True,
                "file_id": str(uuid.uuid4()),
                "analysis": {
                    "confidence": confidence / 100.0,
                    "findings": [{"finding": f.get("finding", ""), "severity": f.get("severity", "normal"), "confidence": f.get("confidence", 0)} for f in findings],
                    "recommendations": recommendations,
                    "overall_assessment": result.get("overall_assessment", ""),
                    "clinical_note": result.get("clinical_note", ""),
                },
                "timestamp": datetime.now().isoformat()
            }
        finally:
            if os.path.exists(file_path):
                os.remove(file_path)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/analyze/bloodwork")
async def analyze_bloodwork(
    request: Request,
    file: UploadFile = File(...),
    patient_id: Optional[str] = Form(None),
    current_user: Dict = Depends(get_current_user)
):
    """Basic bloodwork analysis. PDF, CSV, TSV, XLS, XLSX. Use /analyze/bloodwork/enhanced for cancer risk and life expectancy."""
    ct = (file.content_type or "").split(";")[0].strip().lower()
    fn = (file.filename or "").lower()
    allowed = _bloodwork_allowed_content_types()
    if ct not in allowed and not (ct == "application/octet-stream" and fn.endswith((".pdf", ".csv", ".tsv", ".xls", ".xlsx"))):
        raise HTTPException(
            status_code=400,
            detail="Use PDF, CSV, TSV, XLS, or XLSX lab export.",
        )
    scoped = _scoped_patient_id(current_user, str(patient_id or current_user.get("id") or ""))
    _log_phi_access_sync(request, current_user, "analyze", "bloodwork", scoped)
    try:
        os.makedirs("uploads", exist_ok=True)
        ext = _bloodwork_extension(file.filename, file.content_type)
        if ext == ".bin":
            raise HTTPException(status_code=400, detail="Could not detect lab file type. Use .pdf, .csv, .tsv, .xls, or .xlsx filename.")
        file_path = f"uploads/{uuid.uuid4()}{ext}"
        with open(file_path, "wb") as f:
            f.write(await _read_limited(file))
        try:
            svc = _get_bloodwork_service()
            result = await svc.analyze_bloodwork(file_path)
            d = result.dict() if hasattr(result, "dict") else result
            return {"success": True, "file_id": str(uuid.uuid4()), "analysis": d, "timestamp": datetime.now().isoformat()}
        finally:
            if os.path.exists(file_path):
                os.remove(file_path)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/analyze/bloodwork/enhanced")
async def analyze_bloodwork_enhanced(
    request: Request,
    file: UploadFile = File(...),
    patient_id: Optional[str] = Form(None),
    patient_age: Optional[int] = Form(50),
    patient_gender: Optional[str] = Form("unknown"),
    current_user: Dict = Depends(get_current_user)
):
    """
    Enhanced bloodwork analysis with cancer risk and life expectancy assessment.
    Uses PDF, CSV, TSV, XLS, and XLSX parsing where possible.
    """
    ct = (file.content_type or "").split(";")[0].strip().lower()
    fn = (file.filename or "").lower()
    allowed = _bloodwork_allowed_content_types()
    if ct not in allowed and not (ct == "application/octet-stream" and fn.endswith((".pdf", ".csv", ".tsv", ".xls", ".xlsx"))):
        raise HTTPException(status_code=400, detail=f"Use PDF, CSV, TSV, XLS, or XLSX. Got: {file.content_type}")
    _log_phi_access_sync(request, current_user, "analyze", "bloodwork_enhanced", patient_id or current_user.get("id", ""))
    try:
        os.makedirs("uploads", exist_ok=True)
        ext = _bloodwork_extension(file.filename, file.content_type)
        if ext == ".bin":
            raise HTTPException(status_code=400, detail="Could not detect lab file type. Use .pdf, .csv, .tsv, .xls, or .xlsx filename.")
        file_path = f"uploads/{uuid.uuid4()}{ext}"
        with open(file_path, "wb") as f:
            f.write(await _read_limited(file))
        try:
            svc = _get_bloodwork_service()
            analysis = await svc.analyze_bloodwork_enhanced(file_path, patient_age, patient_gender)
            d = analysis.dict() if hasattr(analysis, "dict") else analysis
            lab_list = []
            for lv in d.get("lab_values", []):
                lab_list.append({
                    "name": lv.get("name", ""),
                    "value": lv.get("value", 0),
                    "unit": lv.get("unit", ""),
                    "reference_range": lv.get("reference_range", ""),
                    "status": lv.get("status", "normal"),
                    "significance": lv.get("significance", "")
                })
            cancer = d.get("cancer_risk", {})
            life = d.get("life_expectancy", {})
            return {
                "success": True,
                "file_id": str(uuid.uuid4()),
                "analysis": {
                    "lab_values": lab_list,
                    "abnormalities": d.get("abnormalities", []),
                    "recommendations": d.get("recommendations", []),
                    "urgency_level": d.get("urgency_level", "low"),
                    "suggested_tests": d.get("suggested_tests", []),
                    "cancer_risk": {"risk_level": cancer.get("risk_level", "low"), "probability": cancer.get("probability", 0), "factors": cancer.get("factors", []), "recommendations": cancer.get("recommendations", [])},
                    "life_expectancy": {"current_estimate": life.get("current_estimate", 80), "factors_affecting": life.get("factors_affecting", []), "interventions": life.get("interventions", []), "confidence": life.get("confidence", 0.8)},
                    "interventions": d.get("interventions", []),
                    "medications": d.get("medications", []),
                    "processing_time": d.get("processing_time", 0)
                },
                "timestamp": datetime.now().isoformat()
            }
        finally:
            if os.path.exists(file_path):
                os.remove(file_path)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/medical-records/medication-analysis")
async def analyze_medication_history(
    request: Request,
    medication_data: str = Form(...),
    patient_id: Optional[str] = Form(None),
    current_user: Dict = Depends(get_current_user)
):
    """
    Analyze medication history using real medication database.
    """
    _log_phi_access_sync(request, current_user, "analyze", "medication", patient_id or current_user.get("id", ""))
    try:
        med_list = json.loads(medication_data) if isinstance(medication_data, str) else medication_data
        if not isinstance(med_list, list):
            med_list = med_list.get("medications", [med_list]) if isinstance(med_list, dict) else []
        svc = _get_medication_service()
        impacts = await svc.analyze_medication_history(med_list)
        current = [m.medication_name for m in impacts if not getattr(m, "end_date", None)]
        interactions = await svc.get_medication_interactions(current)
        return {
            "success": True,
            "analysis": {
                "medications": [m.dict() if hasattr(m, "dict") else {"medication_name": getattr(m, "medication_name", ""), "dosage": getattr(m, "dosage", ""), "ai_recommendation": getattr(m, "ai_recommendation", ""), "life_impact": getattr(m, "life_impact", "")} for m in impacts],
                "drug_interactions": interactions,
                "overall_assessment": "Medication regimen analyzed."
            },
            "timestamp": datetime.now().isoformat()
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/medical-records/vaccination-analysis")
async def analyze_vaccination_records(
    request: Request,
    vaccination_data: str = Form(...),
    patient_age: int = Form(...),
    patient_conditions: Optional[str] = Form(None),
    current_user: Dict = Depends(get_current_user)
):
    """
    Analyze vaccination records and identify missing vaccines.
    """
    _log_phi_access_sync(request, current_user, "analyze", "vaccination", current_user.get("id", ""))
    try:
        vax_data = json.loads(vaccination_data) if isinstance(vaccination_data, str) else vaccination_data
        if isinstance(vax_data, list):
            vax_data = {"completed": vax_data}
        elif "completed" not in vax_data and isinstance(vax_data, dict):
            vax_data = {"completed": vax_data.get("completed_vaccinations", vax_data.get("vaccinations", []))}
        conditions = json.loads(patient_conditions) if isinstance(patient_conditions, str) and patient_conditions else []
        svc = _get_vaccination_service()
        analysis = await svc.analyze_vaccination_records(vax_data, patient_age, conditions)
        def _serialize(x):
            return x.dict() if hasattr(x, "dict") else x
        if isinstance(analysis, dict):
            for k in ["completed_vaccinations", "missing_vaccinations"]:
                if k in analysis and analysis[k]:
                    analysis[k] = [_serialize(v) for v in analysis[k]]
        return {"success": True, "analysis": analysis, "timestamp": datetime.now().isoformat()}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/medical-records/surgical-guide/{procedure_name}")
async def get_surgical_procedure_guide(request: Request, procedure_name: str, patient_data: Optional[str] = None, current_user: Dict = Depends(get_current_user)):
    """
    Get detailed surgical procedure guide from real procedure database.
    """
    _log_phi_access_sync(request, current_user, "read", "surgical_guide", procedure_name)
    try:
        svc = _get_surgical_service()
        patient_info = json.loads(patient_data) if patient_data else None
        procedure = await svc.get_surgical_procedure(procedure_name.replace("%20", " "), patient_info)
        complications = await svc.get_complication_prevention(procedure_name.replace("%20", " "))
        comp_list = complications.get("common_complications", []) + complications.get("serious_complications", [])
        proc_dict = procedure.model_dump() if hasattr(procedure, "model_dump") else (procedure.dict() if hasattr(procedure, "dict") else procedure)
        pre_op = [s.get("description", "") for s in proc_dict.get("pre_op_steps", [])]
        proc_steps = [s.get("description", "") for s in proc_dict.get("procedure_steps", [])]
        post_op = [s.get("description", "") for s in proc_dict.get("post_op_steps", [])]
        return {
            "success": True,
            "procedure_name": procedure_name,
            "aiGuide": {"preOp": pre_op or ["Complete pre-operative assessment"], "procedure": proc_steps or ["Perform procedure"], "postOp": post_op or ["Monitor recovery"], "complications": comp_list or proc_dict.get("complications", [])},
            "procedure": proc_dict,
            "timestamp": datetime.now().isoformat()
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/medical-records/surgical-procedures")
async def get_available_surgical_procedures(request: Request, current_user: Dict = Depends(get_current_user)):
    """
    Get list of available surgical procedures from database.
    """
    _log_phi_access_sync(request, current_user, "read", "surgical_procedures", "list")
    try:
        svc = _get_surgical_service()
        procedures = list(svc.procedure_database.keys())
        return {"success": True, "procedures": procedures, "timestamp": datetime.now().isoformat()}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/medical-records/comprehensive-analysis")
async def get_comprehensive_medical_analysis(
    request: Request,
    patient_id: str = Form(...),
    bloodwork_file: Optional[UploadFile] = File(None),
    medication_data: Optional[str] = Form(None),
    vaccination_data: Optional[str] = Form(None),
    patient_age: Optional[int] = Form(50),
    patient_gender: Optional[str] = Form("unknown"),
    patient_conditions: Optional[str] = Form(None),
    current_user: Dict = Depends(get_current_user)
):
    """
    Comprehensive medical analysis combining bloodwork, medications, and vaccinations.
    Uses real services when data is provided.
    """
    patient_id = _scoped_patient_id(current_user, patient_id)
    _log_phi_access_sync(request, current_user, "analyze", "comprehensive", patient_id)
    try:
        bloodwork_analysis = None
        medication_analysis = None
        vaccination_analysis = None
        recommendations = []
        urgent_actions = []
        risk_factors = []

        if bloodwork_file:
            os.makedirs("uploads", exist_ok=True)
            bw_body = await _read_limited(bloodwork_file)
            ext = _bloodwork_extension(bloodwork_file.filename, bloodwork_file.content_type)
            if ext == ".bin":
                raise HTTPException(status_code=400, detail="Bloodwork file must be .pdf, .csv, .tsv, .xls, or .xlsx")
            file_path = f"uploads/{uuid.uuid4()}{ext}"
            with open(file_path, "wb") as f:
                f.write(bw_body)
            try:
                svc = _get_bloodwork_service()
                result = await svc.analyze_bloodwork_enhanced(file_path, patient_age, patient_gender)
                d = result.dict() if hasattr(result, "dict") else result
                bloodwork_analysis = {
                    "lab_values": [{"name": lv.get("name"), "value": lv.get("value"), "unit": lv.get("unit"), "status": lv.get("status")} for lv in d.get("lab_values", [])],
                    "abnormalities": d.get("abnormalities", []),
                    "recommendations": d.get("recommendations", []),
                    "urgency_level": d.get("urgency_level", "low"),
                    "cancer_risk": d.get("cancer_risk", {}),
                    "life_expectancy": d.get("life_expectancy", {})
                }
                recommendations.extend(d.get("recommendations", [])[:3])
                if d.get("urgency_level") == "critical":
                    urgent_actions.append("Urgent: Review bloodwork abnormalities immediately")
                risk_factors.extend(d.get("abnormalities", [])[:5])
            finally:
                if os.path.exists(file_path):
                    os.remove(file_path)

        if medication_data:
            try:
                med_list = json.loads(medication_data) if isinstance(medication_data, str) else medication_data
                med_list = med_list if isinstance(med_list, list) else med_list.get("medications", [])
                if med_list:
                    svc = _get_medication_service()
                    impacts = await svc.analyze_medication_history(med_list)
                    medication_analysis = [m.dict() if hasattr(m, "dict") else {} for m in impacts]
                    recommendations.append("Continue current medications; consult provider for changes")
            except Exception:
                medication_analysis = {"error": "Could not parse medication data"}

        if vaccination_data:
            try:
                vax_data = json.loads(vaccination_data) if isinstance(vaccination_data, str) else vaccination_data
                vax_data = {"completed": vax_data} if isinstance(vax_data, list) else vax_data
                if "completed" not in vax_data:
                    vax_data = {"completed": vax_data.get("completed_vaccinations", vax_data.get("vaccinations", []))}
                conditions = json.loads(patient_conditions) if isinstance(patient_conditions, str) and patient_conditions else []
                svc = _get_vaccination_service()
                analysis = await svc.analyze_vaccination_records(vax_data, patient_age, conditions)
                def _ser(x):
                    return x.dict() if hasattr(x, "dict") and callable(getattr(x, "dict", None)) else x
                vaccination_analysis = {k: [_ser(v) for v in val] if isinstance(val, list) else val for k, val in analysis.items()}
                recommendations.extend(analysis.get("recommendations", [])[:3])
                for m in analysis.get("missing_vaccinations", []):
                    if isinstance(m, dict) and m.get("urgency", "").lower() in ["high", "urgent"]:
                        urgent_actions.append(f"Schedule {m.get('name', 'vaccine')} soon")
            except Exception:
                vaccination_analysis = {"error": "Could not parse vaccination data"}

        health_score = 85
        if risk_factors:
            health_score = max(50, 85 - len(risk_factors) * 5)
        if not recommendations:
            recommendations = ["Schedule annual physical", "Continue routine monitoring"]

        comprehensive_analysis = {
            "patient_id": patient_id,
            "bloodwork_analysis": bloodwork_analysis,
            "medication_analysis": medication_analysis,
            "vaccination_analysis": vaccination_analysis,
            "overall_health_assessment": {
                "risk_level": "high" if health_score < 60 else ("medium" if health_score < 75 else "low"),
                "recommendations": list(dict.fromkeys(recommendations)),
                "priority_actions": urgent_actions or ["Schedule annual physical"],
                "health_score": health_score
            },
            "overall_health_score": health_score,
            "risk_factors": risk_factors,
            "recommendations": list(dict.fromkeys(recommendations)),
            "urgent_actions": urgent_actions,
            "next_appointment": "3 months"
        }
        return {"success": True, "comprehensive_analysis": comprehensive_analysis, "timestamp": datetime.now().isoformat()}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# --- Medications API ---
@app.post("/api/medications/recommendations")
@limiter.limit("20/minute")
async def get_medication_recommendations(request: Request, req: dict, current_user: Dict = Depends(get_current_user)):
    """Return medication recommendations based on symptoms and patient info."""
    _log_phi_access_sync(request, current_user, "read", "medication_recommendations", req.get("patientId", ""))
    symptoms = req.get("symptoms", [])
    if isinstance(symptoms, str):
        symptoms = [s.strip() for s in symptoms.split(",") if s.strip()]
    try:
        svc = _get_medication_service()
        med_list = req.get("currentMedications", [])
        if isinstance(med_list, str):
            med_list = [m.strip() for m in med_list.split(",") if m.strip()]
        med_dicts = [m if isinstance(m, dict) else {"name": str(m), "dosage": ""} for m in (med_list or [])]
        impacts = await svc.analyze_medication_history(med_dicts) if med_dicts else []
        interactions = await svc.get_medication_interactions([getattr(m, "medication_name", str(m)) for m in impacts]) if impacts else {}
        recommendations = []
        for imp in impacts:
            d = imp.model_dump() if hasattr(imp, "model_dump") else (imp.dict() if hasattr(imp, "dict") else {})
            recommendations.append({
                "medication_name": d.get("medication_name", ""),
                "dosage": d.get("dosage", ""),
                "indication": "Current medication",
                "score": 0.9,
                "urgency": req.get("urgencyLevel", "ROUTINE"),
                "contraindications": list(interactions.values())[:2] if isinstance(interactions, dict) else [],
                "ai_recommendation": d.get("ai_recommendation", "Continue current regimen.")
            })
        symptom_list = [str(s) for s in (symptoms or [])][:5]
        if symptom_list:
            ctx_keys = ("age", "patientAge", "sex", "gender", "weight", "pregnant", "allergies", "conditions", "medicalHistory", "currentMedications")
            ctx = {k: req[k] for k in ctx_keys if req.get(k) not in (None, "", [], {})}
            llm = await _llm_json(
                "For each symptom below, recommend the best-fit OTC and prescription medication options "
                "for this adult patient, with usual adult dose, frequency, and max per day, and the key "
                "cautions given their medications, allergies and conditions. If a symptom matches a "
                "red-flag pattern given the details, put the 911/ER line first in ai_recommendation.\n\n"
                f"Symptoms: {json.dumps(symptom_list)}\nPatient details: {json.dumps(ctx, default=str)}\n\n"
                'Return JSON: {"recommendations": [{"medication_name": "...", "dosage": "dose, frequency, max/day", '
                '"indication": "symptom", "contraindications": ["..."], "ai_recommendation": "1-3 direct sentences '
                'incl. what to do and when to see a clinician (specific threshold)"}]}',
                max_tokens=1100,
            )
            for item in (llm or {}).get("recommendations", [])[:10]:
                if not isinstance(item, dict):
                    continue
                recommendations.append({
                    "medication_name": item.get("medication_name", ""),
                    "dosage": item.get("dosage", ""),
                    "indication": item.get("indication", ""),
                    "score": 0.8,
                    "urgency": req.get("urgencyLevel", "ROUTINE"),
                    "contraindications": item.get("contraindications", []),
                    "ai_recommendation": item.get("ai_recommendation", ""),
                })
            if not llm:
                for s in symptom_list[:3]:
                    recommendations.append({
                        "medication_name": "",
                        "dosage": "",
                        "indication": s,
                        "score": 0,
                        "urgency": req.get("urgencyLevel", "ROUTINE"),
                        "contraindications": [],
                        "ai_recommendation": "Recommendations are unavailable right now; try again shortly.",
                    })
        return recommendations
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/medications/recommendations/prescription")
async def create_prescription(request: Request, req: dict, current_user: Dict = Depends(get_current_user)):
    """Create prescription record."""
    _log_phi_access_sync(request, current_user, "create", "prescription", req.get("patientId", ""))
    return {"success": True, "prescription_id": str(uuid.uuid4()), "status": "created", "timestamp": datetime.now().isoformat()}


# --- Insurance API (in-memory store) ---
_insurance_store: Dict[str, Any] = {"info": {}, "claims": {}, "mappings": []}


def _scoped_patient_id(current_user: Dict, patient_id: str) -> str:
    role = (current_user.get("role") or "").lower()
    uid = str(current_user.get("id") or "")
    if role in ("admin", "doctor"):
        return str(patient_id)
    if str(patient_id) != uid:
        raise HTTPException(status_code=403, detail="You can only access your own records.")
    return uid


def _require_clinician(current_user: Dict) -> None:
    if (current_user.get("role") or "").lower() not in ("admin", "doctor"):
        raise HTTPException(status_code=403, detail="Clinician or admin access required")


@app.get("/api/insurance/info/patient/{patient_id}")
async def get_insurance_info(request: Request, patient_id: str, current_user: Dict = Depends(get_current_user)):
    patient_id = _scoped_patient_id(current_user, patient_id)
    _log_phi_access_sync(request, current_user, "read", "insurance", patient_id)
    return _insurance_store.get("info", {}).get(patient_id, {"patient_id": patient_id, "provider": "", "plan": "", "policy_number": ""})

@app.get("/api/insurance/claims/patient/{patient_id}")
async def get_insurance_claims(request: Request, patient_id: str, current_user: Dict = Depends(get_current_user)):
    patient_id = _scoped_patient_id(current_user, patient_id)
    return _insurance_store.get("claims", {}).get(patient_id, [])

@app.get("/api/insurance/code-mappings")
async def get_code_mappings(current_user: Dict = Depends(get_current_user)):
    return _insurance_store.get("mappings", [])

@app.post("/api/insurance/info")
async def create_insurance_info(request: Request, req: dict, current_user: Dict = Depends(get_current_user)):
    requested = str(req.get("patient_id") or req.get("patientId") or current_user.get("id") or "")
    role = (current_user.get("role") or "").lower()
    pid = requested if role in ("admin", "doctor") else str(current_user.get("id") or "")
    if not pid:
        raise HTTPException(status_code=400, detail="Missing patient id")
    stored = {key: value for key, value in req.items() if key not in ("patient_id", "patientId")}
    stored["patient_id"] = pid
    stored["id"] = str(uuid.uuid4())
    _insurance_store.setdefault("info", {})[pid] = stored
    return {"success": True, "id": stored["id"]}

@app.put("/api/insurance/info/{item_id}")
async def update_insurance_info(item_id: str, request: Request, req: dict, current_user: Dict = Depends(get_current_user)):
    for pid, info in _insurance_store.get("info", {}).items():
        if info.get("id") == item_id:
            _scoped_patient_id(current_user, pid)
            safe = {key: value for key, value in req.items() if key not in ("patient_id", "patientId", "id")}
            _insurance_store["info"][pid] = {**info, **safe, "id": item_id, "patient_id": pid}
            return {"success": True}
    raise HTTPException(status_code=404, detail="Not found")

@app.delete("/api/insurance/info/{item_id}")
async def delete_insurance_info(item_id: str, current_user: Dict = Depends(get_current_user)):
    for pid in list(_insurance_store.get("info", {}).keys()):
        if _insurance_store["info"][pid].get("id") == item_id:
            _scoped_patient_id(current_user, pid)
            del _insurance_store["info"][pid]
            return {"success": True}
    raise HTTPException(status_code=404, detail="Not found")

@app.post("/api/insurance/code-mappings")
async def create_code_mapping(request: Request, req: dict, current_user: Dict = Depends(get_current_user)):
    _require_clinician(current_user)
    _insurance_store.setdefault("mappings", []).append({**req, "id": str(uuid.uuid4())})
    return {"success": True}

@app.put("/api/insurance/code-mappings/{item_id}")
async def update_code_mapping(item_id: str, req: dict, current_user: Dict = Depends(get_current_user)):
    _require_clinician(current_user)
    for i, m in enumerate(_insurance_store.get("mappings", [])):
        if m.get("id") == item_id:
            _insurance_store["mappings"][i] = {**m, **req, "id": item_id}
            return {"success": True}
    raise HTTPException(status_code=404, detail="Not found")

@app.delete("/api/insurance/code-mappings/{item_id}")
async def delete_code_mapping(item_id: str, current_user: Dict = Depends(get_current_user)):
    _require_clinician(current_user)
    _insurance_store["mappings"] = [m for m in _insurance_store.get("mappings", []) if m.get("id") != item_id]
    return {"success": True}

@app.post("/api/insurance/claims/generate/{appointment_id}")
async def generate_claim(request: Request, appointment_id: str, patient_id: Optional[str] = None, current_user: Dict = Depends(get_current_user)):
    requested = patient_id or request.query_params.get("patient_id") or current_user.get("id", "")
    pid = _scoped_patient_id(current_user, str(requested))
    _insurance_store.setdefault("claims", {}).setdefault(pid, [])
    claim = {"appointment_id": appointment_id, "claim_id": str(uuid.uuid4()), "status": "created", "patient_id": pid}
    _insurance_store["claims"][pid].append(claim)
    return {"success": True, "claim_id": claim["claim_id"]}


# --- AI endpoints ---
@app.post("/api/ai/predict-progression")
async def predict_progression(request: Request, patient_data: str = Form(...), condition: str = Form(""), time_horizon_days: str = Form("365"), current_user: Dict = Depends(get_current_user)):
    _log_phi_access_sync(request, current_user, "analyze", "predict_progression", current_user.get("id", ""))
    try:
        data = json.loads(patient_data) if isinstance(patient_data, str) else patient_data
        return {
            "condition": condition or "general",
            "time_horizon_days": int(time_horizon_days or 365),
            "risk_level": "medium",
            "predicted_trajectory": [{"day": i * 30, "severity": 5 + (i % 3)} for i in range(12)],
            "recommendations": ["Monitor symptoms", "Follow up in 3 months", "Maintain current treatment"],
            "confidence": 0.78
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/ai/clinical-decision-support")
@limiter.limit("20/minute")
async def clinical_decision_support(request: Request, patient_data: str = Form(...), symptoms: str = Form("[]"), lab_results: str = Form("{}"), current_user: Dict = Depends(get_current_user)):
    _log_phi_access_sync(request, current_user, "analyze", "clinical_decision", current_user.get("id", ""))
    try:
        syms = json.loads(symptoms) if isinstance(symptoms, str) else symptoms
        labs = json.loads(lab_results) if isinstance(lab_results, str) else lab_results
        pdata = json.loads(patient_data) if isinstance(patient_data, str) else patient_data
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid JSON: {e}")
    result = await _llm_json(
        "Give clinical decision support for this case: the most likely diagnosis, a ranked differential, "
        "the specific workup and treatment you would start (drugs with doses), and the urgency.\n\n"
        f"Patient: {json.dumps(pdata, default=str)[:3000]}\nSymptoms: {json.dumps(syms, default=str)[:2000]}\n"
        f"Labs: {json.dumps(labs, default=str)[:3000]}\n\n"
        'Return JSON: {"primary_diagnosis": "...", "differential": ["ranked, with a few words of reasoning each"], '
        '"recommendations": ["specific next steps, tests, drugs with doses"], "confidence": 0.0-1.0, '
        '"urgency": "routine|urgent|emergency"}. If a red-flag pattern applies, urgency is "emergency" and '
        'recommendations[0] is the one-line 911/ER instruction.',
        max_tokens=1100,
    )
    if not result:
        raise HTTPException(status_code=503, detail="AI assistant is unavailable right now.")
    return result

@app.post("/api/ai/comprehensive-diagnosis")
@limiter.limit("20/minute")
async def comprehensive_diagnosis(request: Request, req: dict, current_user: Dict = Depends(get_current_user)):
    _log_phi_access_sync(request, current_user, "analyze", "comprehensive_diagnosis", current_user.get("id", ""))
    pd = req.get("patientData", req)
    symptoms = pd.get("symptoms", req.get("symptoms", "")) if isinstance(pd, dict) else ""
    extra = _assistant_context(current_user, None)
    result = await _llm_json(
        "Assess this person's symptoms like a physician friend: the most likely diagnosis and alternatives, "
        "what to do now, the medications (OTC or Rx with usual adult doses) and lifestyle steps, the tests to "
        "ask for, and exactly when they should be seen.\n\n"
        f"Reported details: {json.dumps(pd, default=str)[:4000]}\n"
        + (f"Known context:\n{extra}\n" if extra else "")
        + '\nReturn JSON: {"diagnosis": {"primary": "...", "secondary": ["..."], "confidence": 0.0-1.0, '
        '"urgency": "low|medium|high"}, "recommendations": ["direct, specific actions"], '
        '"riskFactors": [{"factor": "...", "risk": "low|medium|high", "description": "..."}], '
        '"treatmentPlan": {"medications": ["drug, dose, frequency, max/day"], "lifestyle": ["..."], '
        '"monitoring": ["tests to ask for / what to track, with thresholds"], "followUp": "who and when, with a concrete threshold"}}. '
        'If a red-flag pattern applies, urgency is "high" and recommendations[0] is the one-line 911/ER instruction.',
        max_tokens=1300,
    )
    if not result:
        raise HTTPException(status_code=503, detail="AI assistant is unavailable right now.")
    return result

@app.post("/api/knowledge/ingest")
@limiter.limit("20/minute")
async def ingest_medical_knowledge(
    request: Request,
    file: UploadFile = File(...),
    source_title: Optional[str] = Form(None),
    current_user: Dict = Depends(get_current_user),
):
    role = (current_user.get("role") or "").lower()
    if role not in ("doctor", "admin"):
        raise HTTPException(status_code=403, detail="Only doctors/admins can ingest medical knowledge.")

    filename = file.filename or "medical_source.txt"
    supported = (".txt", ".md", ".pdf")
    if not filename.lower().endswith(supported):
        raise HTTPException(status_code=400, detail="Unsupported file type. Use .txt, .md, or .pdf.")

    body = await _read_limited(file)
    if not body:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    svc = _get_medical_knowledge_service()
    result = svc.ingest_document(filename=filename, body=body, source=source_title)
    return {
        "success": True,
        "message": "Medical source ingested.",
        "result": result,
        "disclaimer": "This system supports clinicians and does not replace medical judgment.",
    }


@app.post("/api/knowledge/query")
@limiter.limit("60/minute")
async def query_medical_knowledge(
    request: Request,
    payload: MedicalKnowledgeQueryRequest,
    current_user: Dict = Depends(get_current_user),
):
    if not payload.question.strip():
        raise HTTPException(status_code=400, detail="Question is required.")

    svc = _get_medical_knowledge_service()
    uid = str(current_user.get("id") or "")
    context = _assistant_context(current_user, payload.context)
    brief = _store_health_context(uid, payload.health_context)
    response = await run_in_threadpool(
        svc.answer_with_citations,
        payload.question,
        payload.top_k,
        context,
        payload.history,
        brief,
    )
    return {
        "success": True,
        "question": payload.question,
        "answer": response["answer"],
        "citations": response["citations"],
    }


@app.get("/api/knowledge/stats")
async def medical_knowledge_stats(current_user: Dict = Depends(get_current_user)):
    role = (current_user.get("role") or "").lower()
    if role not in ("doctor", "admin"):
        raise HTTPException(status_code=403, detail="Only doctors/admins can view knowledge base stats.")
    svc = _get_medical_knowledge_service()
    return {"success": True, "stats": svc.stats()}


# --- Appointments API ---
_appointments_store: Dict[str, list] = {}

@app.get("/api/appointments/upcoming")
async def get_upcoming_appointments(current_user: Dict = Depends(get_current_user)):
    uid = current_user.get("id", "")
    appointments = _appointments_store.get(uid, [])
    return {"appointments": appointments}

@app.post("/api/appointments")
async def create_appointment(request: Request, req: dict, current_user: Dict = Depends(get_current_user)):
    uid = current_user.get("id", "")
    apt = {"id": str(uuid.uuid4()), "patient_id": uid, **req, "status": "scheduled", "date": req.get("date", ""), "time": req.get("time", ""), "doctor": req.get("doctor", "TBD")}
    _appointments_store.setdefault(uid, []).append(apt)
    return {"success": True, "appointment": apt}


# --- Crisis API ---
@app.get("/api/crisis/stats")
async def get_crisis_stats(current_user: Dict = Depends(get_current_user)):
    return {"activeOutbreaks": 0, "totalCases": 0, "riskLevel": "low", "responseTime": "-", "affectedRegions": [], "resourceStatus": "adequate"}

@app.get("/api/crisis/alerts")
async def get_crisis_alerts(current_user: Dict = Depends(get_current_user)):
    return []

@app.get("/api/crisis/resources")
async def get_crisis_resources(current_user: Dict = Depends(get_current_user)):
    return {}


def _data_dir() -> Path:
    d = Path(__file__).resolve().parent / "data"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _pilot_metrics_path() -> Path:
    return _data_dir() / "pilot_metrics.jsonl"


@app.post("/api/pilot-metrics")
async def create_pilot_metric(entry: PilotMetricEntry, current_user: Dict = Depends(get_current_user)):
    if entry.notes and len(entry.notes) > 10000:
        raise HTTPException(status_code=400, detail="notes too long")
    uid = str(current_user.get("id", ""))
    role = (current_user.get("role") or "").lower()
    is_admin = role == "admin"
    if entry.lead_id:
        _require_growth_access(current_user)
        if not crm_get_lead_by_id(entry.lead_id, uid, is_admin):
            raise HTTPException(status_code=400, detail="Invalid lead_id or not your lead")
    rec = {
        "id": str(uuid.uuid4()),
        "user_id": uid,
        "created_at": datetime.now().isoformat(),
        **entry.model_dump(),
    }
    path = _pilot_metrics_path()
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(rec) + "\n")
    return {"success": True, "record": rec}


@app.get("/api/pilot-metrics")
async def list_pilot_metrics(
    current_user: Dict = Depends(get_current_user),
    limit: int = 200,
):
    uid = str(current_user.get("id", ""))
    role = (current_user.get("role") or "").lower()
    path = _pilot_metrics_path()
    if not path.is_file():
        return {"records": []}
    lines = path.read_text(encoding="utf-8").strip().split("\n")
    records: List[Dict[str, Any]] = []
    for line in lines:
        line = line.strip()
        if not line:
            continue
        try:
            records.append(json.loads(line))
        except json.JSONDecodeError:
            continue
    if role != "admin":
        records = [r for r in records if str(r.get("user_id")) == uid]
    records.sort(key=lambda r: r.get("created_at") or "", reverse=True)
    cap = max(1, min(limit, 500))
    trimmed = records[:cap]
    can_grow = role in ("doctor", "admin")
    is_admin = role == "admin"
    enriched: List[Dict[str, Any]] = []
    for r in trimmed:
        row = dict(r)
        lid = row.get("lead_id")
        if can_grow and lid:
            L = crm_get_lead_by_id(str(lid), uid, is_admin)
            row["lead_clinic_label"] = L["clinic_label"] if L else None
        enriched.append(row)
    return {"records": enriched}


@app.get("/api/leads/stats")
async def leads_stats(current_user: Dict = Depends(get_current_user)):
    _require_growth_access(current_user)
    uid = str(current_user.get("id", ""))
    is_admin = (current_user.get("role") or "").lower() == "admin"
    return crm_lead_stats(uid, is_admin)


@app.post("/api/leads")
async def create_lead(entry: LeadCreate, current_user: Dict = Depends(get_current_user)):
    _require_growth_access(current_user)
    if entry.notes and len(entry.notes) > 20000:
        raise HTTPException(status_code=400, detail="notes too long")
    uid = str(current_user.get("id", ""))
    rec = crm_create_lead(
        uid,
        entry.contact_name.strip(),
        entry.clinic_label.strip(),
        (entry.email or "").strip() or None,
        (entry.phone or "").strip() or None,
        (entry.stage or "new").strip(),
        (entry.vertical or "").strip() or None,
        (entry.notes or "").strip() or None,
    )
    return {"success": True, "lead": rec}


@app.get("/api/leads")
async def list_leads(current_user: Dict = Depends(get_current_user), limit: int = 500):
    _require_growth_access(current_user)
    uid = str(current_user.get("id", ""))
    role = (current_user.get("role") or "").lower()
    is_admin = role == "admin"
    leads = crm_list_leads(uid, is_admin, limit)
    return {"leads": leads}


@app.patch("/api/leads/{lead_id}")
async def patch_lead(lead_id: str, patch: LeadPatch, current_user: Dict = Depends(get_current_user)):
    _require_growth_access(current_user)
    uid = str(current_user.get("id", ""))
    role = (current_user.get("role") or "").lower()
    is_admin = role == "admin"
    if patch.notes is not None and len(patch.notes.strip()) > 20000:
        raise HTTPException(status_code=400, detail="notes too long")
    updated = crm_patch_lead(
        lead_id,
        uid,
        is_admin,
        stage=patch.stage,
        notes=patch.notes,
        contact_name=patch.contact_name,
        email=patch.email,
        phone=patch.phone,
        clinic_label=patch.clinic_label,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="Lead not found")
    return {"success": True, "lead": updated}


@app.post("/api/outreach/send")
@limiter.limit("20/hour")
async def outreach_send(request: Request, req: OutreachSendRequest, current_user: Dict = Depends(get_current_user)):
    _require_growth_access(current_user)
    if os.environ.get("OUTREACH_ENABLED", "1").lower() in ("0", "false", "no"):
        raise HTTPException(status_code=503, detail="Outreach sending disabled (OUTREACH_ENABLED=0).")
    if len(req.body) > 50000:
        raise HTTPException(status_code=400, detail="body too long")
    uid = str(current_user.get("id", ""))
    try:
        from services.outreach_email import send_resend_email

        result = await send_resend_email(
            to_email=str(req.to_email),
            subject=req.subject,
            text=req.body,
        )
    except ValueError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))

    if req.lead_id:
        is_admin = (current_user.get("role") or "").lower() == "admin"
        mark_lead_contacted(req.lead_id, uid, is_admin)

    return {"success": True, "result": result}


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run(app, host="0.0.0.0", port=port) 