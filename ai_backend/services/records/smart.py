"""SMART on FHIR patient-standalone launch.

The default endpoints are Epic's public sandbox. A non-confidential client uses
PKCE. Without EPIC_CLIENT_ID the connect call reports that credentials are
missing and does not raise.
"""
from __future__ import annotations

import base64
import hashlib
import secrets
from typing import Any, Dict, List, Tuple
from urllib.parse import urlencode

from services.records.http_json import request_json
from services.records.normalize import fhir_display_names, normalize_fhir_payload
from services.records.providers import epic_settings

SCOPES = " ".join(
    [
        "openid",
        "fhirUser",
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


def exchange_code(code: str, verifier: str) -> Tuple[int, Any]:
    settings = epic_settings()
    form = {
        "grant_type": "authorization_code",
        "code": code,
        "redirect_uri": settings["redirect_uri"],
        "client_id": settings["client_id"],
        "code_verifier": verifier,
    }
    if settings["client_secret"]:
        form["client_secret"] = settings["client_secret"]
    return request_json("POST", settings["token_url"], form=form)


def _bundle(url: str, token: str) -> Any:
    status, payload = request_json("GET", url, headers={"Authorization": f"Bearer {token}"})
    if status != 200:
        return {"resourceType": "Bundle", "entry": []}
    return payload


def fetch_records(access_token: str, patient_id: str) -> Dict[str, Any]:
    settings = epic_settings()
    base = settings["base"]
    patient = str(patient_id).strip()
    labs = _bundle(
        f"{base}/Observation?patient={patient}&category=laboratory&_count=50",
        access_token,
    )
    vitals = _bundle(
        f"{base}/Observation?patient={patient}&category=vital-signs&_count=20",
        access_token,
    )
    observations = normalize_fhir_payload(labs, "epic") + normalize_fhir_payload(vitals, "epic")
    summary = {
        "conditions": fhir_display_names(_bundle(f"{base}/Condition?patient={patient}&_count=20", access_token), ("code",)),
        "medications": fhir_display_names(
            _bundle(f"{base}/MedicationRequest?patient={patient}&_count=20", access_token),
            ("medicationCodeableConcept",),
        ),
        "allergies": fhir_display_names(
            _bundle(f"{base}/AllergyIntolerance?patient={patient}&_count=20", access_token),
            ("code",),
        ),
        "immunizations": fhir_display_names(
            _bundle(f"{base}/Immunization?patient={patient}&_count=20", access_token),
            ("vaccineCode",),
        ),
    }
    deduped: List[Dict[str, Any]] = []
    seen = set()
    for row in observations:
        key = (row.get("loinc"), row.get("name"), row.get("observed_at"), row.get("value"))
        if key in seen:
            continue
        seen.add(key)
        deduped.append(row)
    return {"observations": deduped[:200], "clinical_summary": summary}
