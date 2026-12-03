"""SMART on FHIR patient-standalone launch.

The default endpoints are Epic's public sandbox. A non-confidential client uses
PKCE. Without EPIC_CLIENT_ID the connect call reports that credentials are
missing and does not raise.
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
from services.records.providers import epic_settings

SCOPES = " ".join(
    [
        "openid",
        "fhirUser",
        "offline_access",
        "patient/Patient.read",
        "patient/Observation.read",
        "patient/Condition.read",
        "patient/MedicationRequest.read",
        "patient/Immunization.read",
        "patient/AllergyIntolerance.read",
    ]
)

_PATIENT_ID = re.compile(r"^[A-Za-z0-9._\-]{1,80}$")


def new_pkce() -> Tuple[str, str]:
    verifier = secrets.token_urlsafe(64)
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).decode("ascii").rstrip("=")
    return verifier, challenge


def authorize_url(state: str, challenge: str) -> str:
    settings = epic_settings()
    query = urlencode(
        {
            "response_type": "code",
            "client_id": settings["client_id"],
            "redirect_uri": settings["redirect_uri"],
            "scope": SCOPES,
            "aud": settings["base"],
            "state": state,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
        }
    )
    return f"{settings['authorize_url']}?{query}"


def _token_form(grant: Dict[str, str]) -> Dict[str, str]:
    settings = epic_settings()
    form = {"client_id": settings["client_id"], **grant}
    if settings["client_secret"]:
        form["client_secret"] = settings["client_secret"]
    return form


def exchange_code(code: str, verifier: str) -> Tuple[int, Any]:
    settings = epic_settings()
    return request_json(
        "POST",
        settings["token_url"],
        form=_token_form(
            {
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": settings["redirect_uri"],
                "code_verifier": verifier,
            }
        ),
    )


def refresh_access_token(refresh_token: str) -> Dict[str, Any]:
    settings = epic_settings()
    status, payload = request_json(
        "POST",
        settings["token_url"],
        form=_token_form({"grant_type": "refresh_token", "refresh_token": refresh_token}),
    )
    if status != 200 or not isinstance(payload, dict) or not payload.get("access_token"):
        return {"ok": False, "status": status}
    return {
        "ok": True,
        "access_token": payload["access_token"],
        "refresh_token": payload.get("refresh_token") or refresh_token,
    }


def revoke_token(token: str) -> bool:
    """Best-effort RFC 7009 revocation. A network failure does not raise."""
    settings = epic_settings()
    explicit = (settings.get("revoke_url") or "").strip()
    revoke_url = explicit or settings["token_url"].rsplit("/", 1)[0] + "/revoke"
    status, _payload = request_json(
        "POST",
        revoke_url,
        form=_token_form({"token": token, "token_type_hint": "refresh_token"}),
    )
    return status in (200, 204)


def _bundle(url: str, token: str) -> Tuple[int, Any]:
    return request_json("GET", url, headers={"Authorization": f"Bearer {token}"})


def _patient_or_error(patient_id: str) -> Tuple[str, Dict[str, Any]]:
    patient = str(patient_id).strip()
    if not _PATIENT_ID.fullmatch(patient):
        return "", {"ok": False, "status": 400, "message": "Epic patient id is not valid."}
    return quote(patient, safe=""), {}


def fetch_records(access_token: str, patient_id: str) -> Dict[str, Any]:
    settings = epic_settings()
    base = settings["base"].rstrip("/")
    patient, error = _patient_or_error(patient_id)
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
            message = "Epic records could not be read."
            if status in (0, 401, 403):
                message = "Epic did not accept the saved connection. Reconnect MyChart."
            return {"ok": False, "status": status, "message": message}
        bundles[name] = payload
    labs = bundles["labs"]
    vitals = bundles["vitals"]
    observations = normalize_fhir_payload(labs, "epic") + normalize_fhir_payload(vitals, "epic")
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
