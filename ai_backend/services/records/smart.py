"""SMART on FHIR patient-standalone launch.

The default endpoints are Epic's public sandbox. A non-confidential client uses
PKCE. Without EPIC_CLIENT_ID the connect call reports that credentials are
missing and does not raise.
"""
from __future__ import annotations

import base64
import hashlib
import secrets
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlencode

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


def _token_form(extra: Dict[str, str]) -> Dict[str, str]:
    settings = epic_settings()
    form = {"client_id": settings["client_id"], **extra}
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


def refresh_access_token(refresh_token: str) -> Tuple[int, Any]:
    settings = epic_settings()
    return request_json(
        "POST",
        settings["token_url"],
        form=_token_form({"grant_type": "refresh_token", "refresh_token": refresh_token}),
    )


def revoke_epic_grant(detail: Dict[str, Any]) -> None:
    """Best-effort RFC 7009 revocation. Never raises and never logs the token."""
    settings = epic_settings()
    refresh = str((detail or {}).get("refresh_token") or "")
    access = str((detail or {}).get("access_token") or "")
    for token, hint in ((refresh, "refresh_token"), (access, "access_token")):
        if not token:
            continue
        try:
            request_json(
                "POST",
                settings["revoke_url"],
                form=_token_form({"token": token, "token_type_hint": hint}),
            )
        except Exception:
            continue


def revoke_user_epic_grants(user_id: str) -> None:
    try:
        from consumer_store import get_connected_account

        account = get_connected_account(user_id, "epic")
    except Exception:
        return
    if not account:
        return
    revoke_epic_grant(account.get("detail") or {})


class _FhirSession:
    """One FHIR read session. A single 401 refreshes the token once, then retries."""

    def __init__(self, access_token: str, refresh_token: Optional[str] = None):
        self.access_token = access_token
        self.refresh_token = refresh_token or ""
        self.tried_refresh = False

    def get(self, url: str) -> Tuple[int, Any]:
        status, payload = request_json("GET", url, headers={"Authorization": f"Bearer {self.access_token}"})
        if status != 401 or not self.refresh_token or self.tried_refresh:
            return status, payload
        self.tried_refresh = True
        code, body = refresh_access_token(self.refresh_token)
        if code != 200 or not isinstance(body, dict) or not body.get("access_token"):
            return status, payload
        self.access_token = str(body["access_token"])
        if body.get("refresh_token"):
            self.refresh_token = str(body["refresh_token"])
        return request_json("GET", url, headers={"Authorization": f"Bearer {self.access_token}"})


def fetch_records(
    access_token: str,
    patient_id: str,
    refresh_token: Optional[str] = None,
) -> Dict[str, Any]:
    """Read labs and clinical names.

    A non-200 from the lab or vital query is a failure. Callers must keep the
    previously stored rows in that case. An HTTP 200 with an empty bundle is a
    real empty chart and is safe to store.
    """
    settings = epic_settings()
    base = settings["base"]
    patient = str(patient_id).strip()
    session = _FhirSession(access_token, refresh_token)
    lab_status, labs = session.get(f"{base}/Observation?patient={patient}&category=laboratory&_count=50")
    vital_status, vitals = session.get(f"{base}/Observation?patient={patient}&category=vital-signs&_count=20")
    token_fields = {"access_token": session.access_token, "refresh_token": session.refresh_token}
    if lab_status != 200 and vital_status != 200:
        return {
            "ok": False,
            "message": "Epic did not return records. Stored results were left unchanged.",
            "clinical_summary": {},
            **token_fields,
        }
    observations: List[Dict[str, Any]] = []
    if lab_status == 200:
        observations.extend(normalize_fhir_payload(labs, "epic"))
    if vital_status == 200:
        observations.extend(normalize_fhir_payload(vitals, "epic"))
    summary: Dict[str, List[str]] = {}
    for key, path, code_keys in (
        ("conditions", "Condition", ("code",)),
        ("medications", "MedicationRequest", ("medicationCodeableConcept",)),
        ("allergies", "AllergyIntolerance", ("code",)),
        ("immunizations", "Immunization", ("vaccineCode",)),
    ):
        status, payload = session.get(f"{base}/{path}?patient={patient}&_count=20")
        if status == 200:
            summary[key] = fhir_display_names(payload, code_keys)
    deduped: List[Dict[str, Any]] = []
    seen = set()
    for row in observations:
        key = (row.get("loinc"), row.get("name"), row.get("observed_at"), row.get("value"))
        if key in seen:
            continue
        seen.add(key)
        deduped.append(row)
    return {
        "ok": True,
        "observations": deduped[:200],
        "clinical_summary": summary,
        "message": None,
        **token_fields,
    }
