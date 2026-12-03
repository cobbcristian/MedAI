"""Provider list for Connect accounts.

Quest and Labcorp patient results go through Junction (formerly Vital). Junction
is the aggregator with a documented Quest and Labcorp lab API and a sandbox
host. Epic MyChart health systems use SMART on FHIR patient-standalone against
Epic's public sandbox until a health-system FHIR base is configured. Function
Health has no patient results API.
"""
from __future__ import annotations

import os
from typing import Any, Dict, List, Optional

PROVIDERS: List[Dict[str, Any]] = [
    {
        "id": "apple_health",
        "name": "Apple Health",
        "kind": "device",
        "description": "Activity, heart, blood, body measurements, sleep, audio exposure, mobility, workouts, mindfulness, and Apple Health Records on this iPhone.",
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
    revoke = (os.environ.get("EPIC_REVOKE_URL") or "").strip()
    if not revoke:
        revoke = token[: -len("token")] + "revoke" if token.endswith("/token") else token.rstrip("/") + "/revoke"
    redirect = (os.environ.get("EPIC_REDIRECT_URI") or "medai://records/callback").strip()
    return {
        "client_id": client_id,
        "client_secret": (os.environ.get("EPIC_CLIENT_SECRET") or "").strip(),
        "base": base,
        "authorize_url": authorize,
        "token_url": token,
        "revoke_url": revoke,
        "redirect_uri": redirect,
        "configured": bool(client_id),
    }


def provider_by_id(provider_id: str) -> Optional[Dict[str, Any]]:
    for provider in PROVIDERS:
        if provider["id"] == provider_id:
            return provider
    return None


def public_provider(provider: Dict[str, Any]) -> Dict[str, Any]:
    settings = junction_settings()
    epic = epic_settings()
    aggregator = provider.get("aggregator")
    if provider["id"] == "apple_health":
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
        mode = "live" if epic["configured"] else "needs_credentials"
        credentials_present = epic["configured"]
        configured = epic["configured"]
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
