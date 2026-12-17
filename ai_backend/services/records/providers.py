"""Provider list for Connect accounts.

Quest and Labcorp patient results go through Junction (formerly Vital). Junction
is the aggregator with a documented Quest and Labcorp lab API and a sandbox
host. Epic MyChart and Greenway Patient Portal / SmartHub use SMART on FHIR
patient-standalone. Hume body composition lands in Apple Health (HealthKit),
not a separate OAuth. Function Health has no patient results API.
"""
from __future__ import annotations

import os
from typing import Any, Dict, List, Optional

PROVIDERS: List[Dict[str, Any]] = [
    {
        "id": "apple_health",
        "name": "Apple Health",
        "kind": "device",
        "description": (
            "Activity, heart, blood, body measurements, sleep, audio exposure, mobility, "
            "workouts, mindfulness, and Apple Health Records on this iPhone. "
            "Hume scale weight, body fat, and lean mass sync here when Hume writes to Apple Health."
        ),
    },
    {
        "id": "hume",
        "name": "Hume",
        "kind": "device",
        "aggregator": "apple_health",
        "description": (
            "Hume Pod / scale body composition (weight, body fat %, lean mass, BMI). "
            "Connect Apple Health and allow Body Mass, Body Fat Percentage, and Lean Body Mass."
        ),
    },
    {
        "id": "quest",
        "name": "Quest Diagnostics",
        "kind": "lab",
        "aggregator": "junction",
        "description": "Quest patient results through the Junction lab API.",
    },
    {
        "id": "labcorp",
        "name": "Labcorp",
        "kind": "lab",
        "aggregator": "junction",
        "description": "Labcorp patient results through the Junction lab API.",
    },
    {
        "id": "greenway",
        "name": "Greenway Health",
        "kind": "health_system",
        "aggregator": "smart",
        "description": (
            "Greenway Intergy / Prime Suite patient records via SMART on FHIR "
            "(Greenway Patient Portal or SmartHub login)."
        ),
    },
    {
        "id": "function_health",
        "name": "Function Health",
        "kind": "lab",
        "aggregator": None,
        "description": "Function Health does not publish a patient results API. Share those labs from Apple Health, or export them from Function.",
    },
    {
        "id": "epic",
        "name": "Epic MyChart",
        "kind": "health_system",
        "aggregator": "smart",
        "description": "Health system records (MyChart) via SMART on FHIR patient-standalone. The default target is Epic's public sandbox.",
    },
]


def junction_settings() -> Dict[str, Any]:
    key = (os.environ.get("JUNCTION_API_KEY") or os.environ.get("VITAL_API_KEY") or "").strip()
    environment = (os.environ.get("JUNCTION_ENV") or "sandbox").strip().lower()
    if environment not in ("sandbox", "production"):
        environment = "sandbox"
    default_base = "https://api.sandbox.tryvital.io" if environment == "sandbox" else "https://api.tryvital.io"
    base = (os.environ.get("JUNCTION_API_BASE") or default_base).strip().rstrip("/") or default_base
    redirect = (os.environ.get("JUNCTION_REDIRECT_URI") or "medai://records/callback").strip()
    return {
        "api_key": key,
        "env": environment,
        "base": base,
        "redirect_uri": redirect,
        "configured": bool(key),
        "sandbox": environment == "sandbox",
    }


def epic_settings() -> Dict[str, Any]:
    client_id = (os.environ.get("EPIC_CLIENT_ID") or "").strip()
    base = (
        os.environ.get("EPIC_FHIR_BASE_URL") or "https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4"
    ).strip().rstrip("/")
    authorize = (
        os.environ.get("EPIC_AUTHORIZE_URL") or "https://fhir.epic.com/interconnect-fhir-oauth/oauth2/authorize"
    ).strip()
    token = (os.environ.get("EPIC_TOKEN_URL") or "https://fhir.epic.com/interconnect-fhir-oauth/oauth2/token").strip()
    redirect = (os.environ.get("EPIC_REDIRECT_URI") or "medai://records/callback").strip()
    revoke = (os.environ.get("EPIC_REVOCATION_URL") or "").strip()
    return {
        "provider_id": "epic",
        "display_name": "Epic MyChart",
        "client_id": client_id,
        "client_secret": (os.environ.get("EPIC_CLIENT_SECRET") or "").strip(),
        "base": base,
        "authorize_url": authorize,
        "token_url": token,
        "revoke_url": revoke,
        "redirect_uri": redirect,
        "configured": bool(client_id),
        "credential_hint": "EPIC_CLIENT_ID from an open.epic app with patient-standalone launch",
        "scopes": " ".join(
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
        ),
    }


def greenway_settings() -> Dict[str, Any]:
    client_id = (os.environ.get("GREENWAY_CLIENT_ID") or "").strip()
    tenant = (os.environ.get("GREENWAY_TENANT_ID") or "").strip()
    default_base = (
        f"https://fhir-api.fhirprod.aws.greenwayhealth.com/fhir/R4/{tenant}" if tenant else ""
    )
    base = (os.environ.get("GREENWAY_FHIR_BASE_URL") or default_base).strip().rstrip("/")
    authorize = (
        os.environ.get("GREENWAY_AUTHORIZE_URL")
        or "https://auth-api.login.greenwayhealth.com/oauth2/auth-code"
    ).strip()
    token = (
        os.environ.get("GREENWAY_TOKEN_URL")
        or "https://auth-api.login.greenwayhealth.com/oauth2/as/token.oauth2"
    ).strip()
    redirect = (os.environ.get("GREENWAY_REDIRECT_URI") or "medai://records/callback").strip()
    revoke = (os.environ.get("GREENWAY_REVOCATION_URL") or "").strip()
    configured = bool(client_id and base)
    return {
        "provider_id": "greenway",
        "display_name": "Greenway Health",
        "client_id": client_id,
        "client_secret": (os.environ.get("GREENWAY_CLIENT_SECRET") or "").strip(),
        "base": base,
        "authorize_url": authorize,
        "token_url": token,
        "revoke_url": revoke,
        "redirect_uri": redirect,
        "tenant_id": tenant,
        "configured": configured,
        "credential_hint": (
            "GREENWAY_CLIENT_ID and GREENWAY_TENANT_ID (or GREENWAY_FHIR_BASE_URL) from the "
            "Greenway Developer Platform patient SMART app"
        ),
        "scopes": " ".join(
            [
                "launch/patient",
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
        ),
    }


def smart_settings(provider_id: str) -> Dict[str, Any]:
    if provider_id == "greenway":
        return greenway_settings()
    return epic_settings()


def provider_by_id(provider_id: str) -> Optional[Dict[str, Any]]:
    for provider in PROVIDERS:
        if provider["id"] == provider_id:
            return provider
    return None


def public_provider(provider: Dict[str, Any]) -> Dict[str, Any]:
    settings = junction_settings()
    aggregator = provider.get("aggregator")
    if provider["id"] == "apple_health" or aggregator == "apple_health":
        mode = "device"
        credentials_present = True
        configured = True
    elif provider["id"] == "function_health":
        mode = "unavailable"
        credentials_present = False
        configured = False
    elif aggregator == "junction":
        mode = "live" if settings["configured"] and not settings["sandbox"] else "sandbox"
        credentials_present = settings["configured"]
        configured = settings["configured"] or settings["sandbox"]
    elif aggregator == "smart":
        smart = smart_settings(provider["id"])
        mode = "live" if smart["configured"] else "needs_credentials"
        credentials_present = smart["configured"]
        configured = smart["configured"]
    else:
        mode = "unavailable"
        credentials_present = False
        configured = False
    return {
        "id": provider["id"],
        "name": provider["name"],
        "kind": provider["kind"],
        "description": provider["description"],
        "aggregator": aggregator,
        "mode": mode,
        "configured": configured,
        "credentials_present": credentials_present,
    }


def list_public_providers() -> List[Dict[str, Any]]:
    return [public_provider(provider) for provider in PROVIDERS]
