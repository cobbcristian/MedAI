"""CMS Marketplace API (HealthCare.gov) — optional; enabled when CMS_MARKETPLACE_API_KEY is set.

Free key: https://developer.cms.gov/marketplace-api/key-request.html. Without a key every
function returns None and callers fall back to the ingested issuer formulary files.
"""
from __future__ import annotations

import os
from datetime import date
from typing import Any, Dict, List, Optional

from .fetch import UpstreamError, get_json

BASE = "https://marketplace.api.healthcare.gov/api/v1"


def api_key() -> Optional[str]:
    k = (os.environ.get("CMS_MARKETPLACE_API_KEY") or "").strip()
    return k or None


def enabled() -> bool:
    return api_key() is not None


async def drugs_covered(rxcuis: List[str], plan_ids: List[str], year: Optional[int] = None) -> Optional[List[Dict[str, Any]]]:
    key = api_key()
    if not key or not rxcuis or not plan_ids:
        return None
    try:
        data = await get_json(f"{BASE}/drugs/covered", params={
            "apikey": key, "year": year or date.today().year,
            "drugs": ",".join(rxcuis[:10]), "planids": ",".join(p[:14] for p in plan_ids[:10])}, ttl=86400)
    except UpstreamError:
        return None
    return (data or {}).get("coverage") or []


async def drug_autocomplete(q: str) -> Optional[List[Dict[str, Any]]]:
    key = api_key()
    if not key or not q:
        return None
    try:
        data = await get_json(f"{BASE}/drugs/autocomplete", params={"apikey": key, "q": q}, ttl=7 * 86400)
    except UpstreamError:
        return None
    return data if isinstance(data, list) else None
