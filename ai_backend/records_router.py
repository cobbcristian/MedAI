"""Connect accounts: Apple Health (device), Junction labs, and Epic SMART on FHIR."""
from __future__ import annotations

import json
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel

from services.health_dashboard import group_health_context
from services.records.junction import client_user_id_for, ensure_user, fetch_results, link_url, sandbox_rows
from services.records.providers import (
    epic_settings,
    junction_settings,
    list_public_providers,
    provider_by_id,
    public_provider,
)
from services.records.smart import authorize_url, exchange_code, fetch_records, new_pkce

router = APIRouter()


class CompleteConnectionRequest(BaseModel):
    code: Optional[str] = None
    state: Optional[str] = None


async def current_user(authorization: Optional[str] = Header(None)) -> Dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    try:
        from auth import get_user_by_token

        result = get_user_by_token(authorization.replace("Bearer ", "").strip())
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid token")
    if not result:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    return result["user"]


def _audit(request: Request, user: Dict, action: str, provider: str) -> None:
    try:
        entry = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "user_id": user.get("id", "unknown"),
            "action": action,
            "resource_type": "records_connection",
            "resource_id": provider,
            "ip_address": request.client.host if request.client else "unknown",
            "success": True,
        }
        with open(os.environ.get("AUDIT_LOG_PATH", "audit_logs.jsonl"), "a", encoding="utf-8") as handle:
            handle.write(json.dumps(entry) + "\n")
    except Exception:
        pass


def _require_provider(provider_id: str) -> Dict[str, Any]:
    provider = provider_by_id(provider_id)
    if not provider:
        raise HTTPException(status_code=404, detail="Unknown account provider.")
    return provider


def _needs(provider: str, message: str, status: str = "needs_credentials") -> Dict[str, Any]:
    return {
        "success": True,
        "provider": provider,
        "configured": False,
        "status": status,
        "message": message,
        "observations": [],
    }


@router.get("/api/connections")
async def list_connections(request: Request, user: Dict = Depends(current_user)):
    from consumer_store import list_connected_accounts

    _audit(request, user, "list", "connections")
    accounts = {row["provider"]: row for row in list_connected_accounts(str(user["id"]))}
    providers = []
    for provider in list_public_providers():
        providers.append({**provider, "connection": accounts.get(provider["id"])})
    return {"success": True, "providers": providers}


@router.get("/api/labs/observations")
async def lab_observations(request: Request, user: Dict = Depends(current_user)):
    from consumer_store import list_lab_observations

    _audit(request, user, "read", "lab_observations")
    rows = list_lab_observations(str(user["id"]))
    return {
        "success": True,
        "observations": rows,
        "disclaimer": "Educational lab values only. Confirm results with the ordering clinician.",
    }


@router.get("/api/wearables/health-dashboard")
async def health_dashboard(request: Request, user: Dict = Depends(current_user)):
    from consumer_store import get_health_context

    _audit(request, user, "read", "health_dashboard")
    raw = get_health_context(str(user["id"]))
    context = None
    if raw:
        try:
            parsed = json.loads(raw)
            context = parsed if isinstance(parsed, dict) else None
        except json.JSONDecodeError:
            context = None
    return {"success": True, "dashboard": group_health_context(context)}


@router.post("/api/connections/{provider_id}/start")
async def start_connection(provider_id: str, request: Request, user: Dict = Depends(current_user)):
    provider = _require_provider(provider_id)
    _audit(request, user, "start", provider_id)
    if provider_id == "apple_health":
        return {
            "success": True,
            "provider": provider_id,
            "configured": True,
            "status": "device",
            "message": "Apple Health connects on this iPhone. MedAI reads it only after you allow access.",
        }
    if provider_id == "function_health":
        return _needs(
            provider_id,
            "Function Health has no patient results API. Share labs from Apple Health or export them from Function.",
            "unavailable",
        )
    if provider.get("aggregator") == "smart":
        settings = epic_settings()
        if not settings["configured"]:
            return _needs(
                provider_id,
                "Epic SMART on FHIR needs EPIC_CLIENT_ID from an open.epic app with patient-standalone launch.",
            )
        from consumer_store import save_oauth_state

        verifier, challenge = new_pkce()
        state = secrets.token_urlsafe(24)
        save_oauth_state(state, str(user["id"]), provider_id, verifier)
        return {
            "success": True,
            "provider": provider_id,
            "configured": True,
            "credentials_present": True,
            "status": "authorization_required",
            "authorize_url": authorize_url(state, challenge),
            "redirect_uri": settings["redirect_uri"],
            "state": state,
        }
    settings = junction_settings()
    if not settings["configured"] and settings["sandbox"]:
        return {
            "success": True,
            "provider": provider_id,
            "configured": True,
            "credentials_present": False,
            "status": "sandbox_ready",
            "mode": "sandbox",
            "message": "No Junction API key is set. You can load labeled sandbox sample results, or add JUNCTION_API_KEY.",
        }
    if not settings["configured"]:
        return _needs(
            provider_id,
            "Quest and Labcorp results need JUNCTION_API_KEY. Set JUNCTION_ENV=sandbox to load labeled samples without a key.",
        )
    created = _junction_vital_user(str(user["id"]), provider_id)
    if not created.get("ok"):
        return {
            "success": True,
            "provider": provider_id,
            "configured": True,
            "status": created.get("status") or "error",
            "message": created.get("message") or "Junction could not start a connection.",
        }
    from consumer_store import upsert_connected_account

    upsert_connected_account(
        str(user["id"]),
        provider_id,
        "pending",
        "live" if not settings["sandbox"] else "sandbox",
        created["user_id"],
        {"aggregator": "junction"},
    )
    linked = link_url(created["user_id"], provider_id)
    return {
        "success": True,
        "provider": provider_id,
        "configured": True,
        "credentials_present": True,
        "status": "authorization_required" if linked.get("link_url") else "connected",
        "link_url": linked.get("link_url"),
        "message": linked.get("message"),
        "mode": "sandbox" if settings["sandbox"] else "live",
    }


def _junction_vital_user(user_id: str, provider_id: str) -> Dict[str, Any]:
    """Reuse a linked Junction user. A new scoped user is only created when none is stored.

    Accounts connected before the per-lab user id still hold the Vital user that
    has their orders. Resolving user_id:quest for those rows creates an empty
    user, and a successful empty fetch would delete the labs already stored.
    """
    from consumer_store import get_connected_account

    account = get_connected_account(user_id, provider_id)
    stored = str((account or {}).get("external_id") or "").strip()
    if stored:
        return {"ok": True, "user_id": stored}
    return ensure_user(client_user_id_for(user_id, provider_id))


def _state_is_fresh(created_at: str) -> bool:
    try:
        created = datetime.fromisoformat(created_at)
    except ValueError:
        return False
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) - created < timedelta(minutes=20)


@router.post("/api/connections/{provider_id}/complete")
async def complete_connection(
    provider_id: str,
    request: Request,
    body: CompleteConnectionRequest,
    user: Dict = Depends(current_user),
):
    provider = _require_provider(provider_id)
    _audit(request, user, "complete", provider_id)
    if provider.get("aggregator") != "smart":
        return {
            "success": True,
            "provider": provider_id,
            "status": "ignored",
            "message": "This provider finishes in the sync step.",
        }
    if not body.code or not body.state:
        raise HTTPException(status_code=400, detail="Authorization code and state are required.")
    from consumer_store import get_connected_account, pop_oauth_state, replace_lab_observations, upsert_connected_account

    saved = pop_oauth_state(body.state)
    if not saved or saved["user_id"] != str(user["id"]) or saved["provider"] != provider_id:
        raise HTTPException(status_code=400, detail="Authorization state is invalid. Start the connection again.")
    if not _state_is_fresh(saved["created_at"]):
        raise HTTPException(status_code=400, detail="Authorization state expired. Start the connection again.")
    status, token_payload = exchange_code(body.code, saved["verifier"])
    if status != 200 or not isinstance(token_payload, dict) or not token_payload.get("access_token"):
        message = "Epic did not return an access token."
        if isinstance(token_payload, dict) and token_payload.get("message"):
            message = str(token_payload["message"])[:300]
        return {"success": True, "provider": provider_id, "status": "error", "message": message}
    patient_id = str(token_payload.get("patient") or "")
    if not patient_id:
        return {
            "success": True,
            "provider": provider_id,
            "status": "error",
            "message": "Epic did not include a patient id. Confirm the app uses patient-standalone launch.",
        }
    fetched = fetch_records(
        token_payload["access_token"],
        patient_id,
        token_payload.get("refresh_token"),
    )
    existing = get_connected_account(str(user["id"]), provider_id)
    previous = (existing or {}).get("detail") if isinstance((existing or {}).get("detail"), dict) else {}
    previous_summary = previous.get("clinical_summary") if isinstance(previous.get("clinical_summary"), dict) else {}
    summary = dict(previous_summary)
    if fetched.get("ok"):
        summary.update(fetched.get("clinical_summary") or {})
    detail = {
        "clinical_summary": summary,
        "access_token": fetched.get("access_token") or token_payload.get("access_token"),
        "refresh_token": fetched.get("refresh_token") or token_payload.get("refresh_token"),
    }
    observations = []
    stored = 0
    if fetched.get("ok"):
        for row in fetched.get("observations") or []:
            item = dict(row)
            item["provider"] = provider_id
            observations.append(item)
        stored = replace_lab_observations(str(user["id"]), provider_id, observations)
    account = upsert_connected_account(
        str(user["id"]),
        provider_id,
        "connected",
        "live",
        patient_id,
        detail,
    )
    read_ok = bool(fetched.get("ok"))
    return {
        "success": True,
        "provider": provider_id,
        "status": "connected" if read_ok else "error",
        "message": None if read_ok else (
            fetched.get("message") or "Epic did not return records. Stored results were left unchanged."
        ),
        "observation_count": stored,
        "connection": account,
    }


@router.post("/api/connections/{provider_id}/sync")
async def sync_connection(provider_id: str, request: Request, user: Dict = Depends(current_user)):
    provider = _require_provider(provider_id)
    _audit(request, user, "sync", provider_id)
    user_id = str(user["id"])
    if provider_id in ("apple_health", "function_health"):
        status = "device" if provider_id == "apple_health" else "unavailable"
        return _needs(provider_id, public_provider(provider)["description"], status)

    from consumer_store import get_connected_account, list_lab_observations, replace_lab_observations, upsert_connected_account

    if provider.get("aggregator") == "smart":
        account = get_connected_account(user_id, provider_id)
        token = (account or {}).get("detail", {}).get("access_token") if account else None
        patient_id = (account or {}).get("external_id") if account else None
        if not token or not patient_id:
            return _needs(provider_id, "Connect Epic MyChart before syncing records.", "needs_connection")
        refresh = (account.get("detail") or {}).get("refresh_token")
        fetched = fetch_records(token, patient_id, refresh)
        detail = dict(account["detail"])
        if fetched.get("access_token"):
            detail["access_token"] = fetched["access_token"]
        if fetched.get("refresh_token"):
            detail["refresh_token"] = fetched["refresh_token"]
        if not fetched.get("ok"):
            upsert_connected_account(user_id, provider_id, account["status"], account["mode"], patient_id, detail)
            return {
                "success": True,
                "provider": provider_id,
                "status": "error",
                "message": fetched.get("message") or "Epic did not return records. Stored results were left unchanged.",
                "observations": list_lab_observations(user_id),
            }
        observations = [dict(row, provider=provider_id) for row in fetched.get("observations") or []]
        replace_lab_observations(user_id, provider_id, observations)
        previous = detail.get("clinical_summary") if isinstance(detail.get("clinical_summary"), dict) else {}
        merged = dict(previous)
        merged.update(fetched.get("clinical_summary") or {})
        detail["clinical_summary"] = merged
        upsert_connected_account(user_id, provider_id, "connected", account["mode"], patient_id, detail)
        return {
            "success": True,
            "provider": provider_id,
            "status": "connected",
            "observations": list_lab_observations(user_id),
        }

    settings = junction_settings()
    if not settings["configured"] and not settings["sandbox"]:
        return _needs(provider_id, "JUNCTION_API_KEY is not set and sandbox mode is off.")
    if not settings["configured"] and settings["sandbox"]:
        rows = sandbox_rows(provider_id)
        replace_lab_observations(user_id, provider_id, rows)
        upsert_connected_account(
            user_id,
            provider_id,
            "sandbox",
            "sandbox",
            None,
            {"sample": True, "aggregator": "junction"},
        )
        return {
            "success": True,
            "provider": provider_id,
            "status": "sandbox",
            "sample": True,
            "message": "Showing labeled Junction sandbox samples. These are not your lab results.",
            "observations": list_lab_observations(user_id),
        }

    created = _junction_vital_user(user_id, provider_id)
    if not created.get("ok"):
        return {
            "success": True,
            "provider": provider_id,
            "status": "error",
            "message": created.get("message") or "Junction could not be reached.",
            "observations": list_lab_observations(user_id),
        }
    fetched = fetch_results(created["user_id"], provider_id)
    if not fetched.get("ok"):
        return {
            "success": True,
            "provider": provider_id,
            "status": "error",
            "message": fetched.get("message") or "Junction did not return results.",
            "observations": list_lab_observations(user_id),
        }
    rows = []
    for row in fetched["observations"]:
        item = dict(row)
        item["provider"] = provider_id
        item["sample"] = False
        rows.append(item)
    replace_lab_observations(user_id, provider_id, rows)
    upsert_connected_account(
        user_id,
        provider_id,
        "connected",
        "sandbox" if settings["sandbox"] else "live",
        created["user_id"],
        {"aggregator": "junction"},
    )
    return {
        "success": True,
        "provider": provider_id,
        "status": "connected",
        "sample": False,
        "observations": list_lab_observations(user_id),
    }


@router.delete("/api/connections/{provider_id}")
async def disconnect(provider_id: str, request: Request, user: Dict = Depends(current_user)):
    _require_provider(provider_id)
    from consumer_store import delete_connected_account

    _audit(request, user, "disconnect", provider_id)
    if provider_id == "epic":
        from consumer_store import get_connected_account
        from services.records.smart import revoke_epic_grant

        account = get_connected_account(str(user["id"]), provider_id)
        if account:
            revoke_epic_grant(account.get("detail") or {})
    delete_connected_account(str(user["id"]), provider_id)
    return {"success": True, "provider": provider_id, "status": "disconnected"}
