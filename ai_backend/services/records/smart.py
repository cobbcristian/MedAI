"""SMART on FHIR patient-standalone launch.

Epic defaults to the public sandbox. Greenway uses the Greenway Identity /
Patient Portal auth endpoints and a tenant FHIR base. Without the provider's
client id (and Greenway tenant/base), connect reports missing credentials.
"""
from __future__ import annotations

import base64
import hashlib
import re
import secrets
from typing import Any, Dict, List, Tuple
from urllib.parse import quote, urlencode

from services.records.http_json import request_json
from services.records.normalize import fhir_display_names, normalize_fhir_payload
from services.records.providers import smart_settings

_PATIENT_ID = re.compile(r"^[A-Za-z0-9._\-]{1,80}$")


def new_pkce() -> Tuple[str, str]:
    verifier = secrets.token_urlsafe(64)
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).decode("ascii").rstrip("=")
    return verifier, challenge


def authorize_url(state: str, challenge: str, provider_id: str = "epic") -> str:
    settings = smart_settings(provider_id)
    query = urlencode(
        {
            "response_type": "code",
            "client_id": settings["client_id"],
            "redirect_uri": settings["redirect_uri"],
            "scope": settings["scopes"],
            "aud": settings["base"],
            "state": state,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
        }
    )
    return f"{settings['authorize_url']}?{query}"


def _token_form(provider_id: str, grant: Dict[str, str]) -> Dict[str, str]:
    settings = smart_settings(provider_id)
    form = {"client_id": settings["client_id"], **grant}
    if settings["client_secret"]:
        form["client_secret"] = settings["client_secret"]
    return form


def exchange_code(code: str, verifier: str, provider_id: str = "epic") -> Tuple[int, Any]:
    settings = smart_settings(provider_id)
    return request_json(
        "POST",
        settings["token_url"],
        form=_token_form(
            provider_id,
            {
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": settings["redirect_uri"],
                "code_verifier": verifier,
            },
        ),
    )


def refresh_access_token(refresh_token: str, provider_id: str = "epic") -> Dict[str, Any]:
    settings = smart_settings(provider_id)
    status, payload = request_json(
        "POST",
        settings["token_url"],
        form=_token_form(provider_id, {"grant_type": "refresh_token", "refresh_token": refresh_token}),
    )
    if status != 200 or not isinstance(payload, dict) or not payload.get("access_token"):
        return {"ok": False, "status": status}
    return {
        "ok": True,
        "access_token": payload["access_token"],
        "refresh_token": payload.get("refresh_token") or refresh_token,
    }


def revoke_token(token: str, provider_id: str = "epic", token_type_hint: str = "refresh_token") -> bool:
    """Best-effort RFC 7009 revocation. A network failure does not raise."""
    settings = smart_settings(provider_id)
    explicit = (settings.get("revoke_url") or "").strip()
    revoke_url = explicit or settings["token_url"].rsplit("/", 1)[0] + "/revoke"
    status, _payload = request_json(
        "POST",
        revoke_url,
        form=_token_form(provider_id, {"token": token, "token_type_hint": token_type_hint}),
    )
    return status in (200, 204)


def _bundle(url: str, token: str) -> Tuple[int, Any]:
    return request_json("GET", url, headers={"Authorization": f"Bearer {token}"})


def _patient_or_error(patient_id: str, display_name: str) -> Tuple[str, Dict[str, Any]]:
    patient = str(patient_id).strip()
    if not _PATIENT_ID.fullmatch(patient):
        return "", {"ok": False, "status": 400, "message": f"{display_name} patient id is not valid."}
    return quote(patient, safe=""), {}


def fetch_records(access_token: str, patient_id: str, provider_id: str = "epic") -> Dict[str, Any]:
    settings = smart_settings(provider_id)
    display = settings.get("display_name") or provider_id
    base = settings["base"].rstrip("/")
    patient, error = _patient_or_error(patient_id, display)
    if error:
        return error
    reads = {
        "labs": f"{base}/Observation?patient={patient}&category=laboratory&_count=50",
        "vitals": f"{base}/Observation?patient={patient}&category=vital-signs&_count=20",
        "conditions": f"{base}/Condition?patient={patient}&_count=20",
        "medications": f"{base}/MedicationRequest?patient={patient}&_count=20",
        "allergies": f"{base}/AllergyIntolerance?patient={patient}&_count=20",
        "immunizations": f"{base}/Immunization?patient={patient}&_count=20",
    }
    bundles: Dict[str, Any] = {}
    for name, url in reads.items():
        status, payload = _bundle(url, access_token)
        if status != 200 or not isinstance(payload, dict):
            message = f"{display} records could not be read."
            if status in (0, 401, 403):
                message = f"{display} did not accept the saved connection. Reconnect and try again."
            return {"ok": False, "status": status, "message": message}
        bundles[name] = payload
    labs = bundles["labs"]
    vitals = bundles["vitals"]
    observations = normalize_fhir_payload(labs, provider_id) + normalize_fhir_payload(vitals, provider_id)
    summary = {
        "conditions": fhir_display_names(bundles["conditions"], ("code",)),
        "medications": fhir_display_names(bundles["medications"], ("medicationCodeableConcept",)),
        "allergies": fhir_display_names(bundles["allergies"], ("code",)),
        "immunizations": fhir_display_names(bundles["immunizations"], ("vaccineCode",)),
    }
    deduped: List[Dict[str, Any]] = []
    seen = set()
    for row in observations:
        key = (row.get("loinc"), row.get("name"), row.get("observed_at"), row.get("value"))
        if key in seen:
            continue
        seen.add(key)
        deduped.append(row)
    return {"ok": True, "observations": deduped[:200], "clinical_summary": summary}
