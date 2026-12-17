"""Cash price sources: Mark Cuban Cost Plus Drugs public API + CMS NADAC benchmark.

Prices are estimates; Cost Plus' canonical price is at the returned ``url``.
"""
from __future__ import annotations

import os
from datetime import date
from typing import Any, Dict, List, Optional

from .fetch import UpstreamError, get_json

COSTPLUS_URL = "https://api.costplusdrugs.com/pricelist/search"
MEDICAID_API = "https://data.medicaid.gov/api/1"
NADAC_FALLBACK_IDS = {2026: "fbb83258-11c7-47f5-8b18-5f8e79f7e704", 2025: "f38d0706-1239-442c-a3cc-40ef1b686ac0"}


def _f(v) -> Optional[float]:
    try:
        return round(float(str(v).replace("$", "").replace(",", "")), 2)
    except Exception:
        return None


def _norm_strength(s: str) -> str:
    return (s or "").lower().replace(" ", "")


async def costplus(term: str, quantity: int = 30, rxcuis: Optional[List[str]] = None,
                   strength: Optional[str] = None) -> List[Dict[str, Any]]:
    """Cost Plus mail-order prices for a drug name; filtered to matching RxCUIs / strength when given."""
    try:
        data = await get_json(COSTPLUS_URL, params={"term": term, "units": int(quantity)}, ttl=12 * 3600)
    except UpstreamError:
        return []
    if not isinstance(data, list):
        return []
    want = {str(r) for r in (rxcuis or [])}
    sn = _norm_strength(strength or "").replace("unt", "unit")
    out = []
    for item in data:
        ch = item.get("cpd_channel") or {}
        rq = ch.get("requested_quantity_pricing") or {}
        row = {
            "source": "Mark Cuban Cost Plus Drugs",
            "channel": "mail_order",
            "medication_name": item.get("medication_name"),
            "brand_name": item.get("brand_name"),
            "brand_generic": item.get("brand_generic"),
            "strength": item.get("strength"),
            "form": item.get("form"),
            "unit": item.get("unit"),
            "rxcui": str(item.get("rxnorm_id") or "") or None,
            "quantity": rq.get("units") or quantity,
            "drug_price": _f(rq.get("price")),
            "price_with_dispensing_fee": _f(rq.get("price_total_to_patient_without_shipping")),
            "price_total_with_shipping": _f(rq.get("price_w_shipping_dispensing")),
            "in_stock": ch.get("in_stock"),
            "insurance_eligible": ch.get("insurance_eligible"),
            "url": item.get("url"),
        }
        out.append(row)
    if want:
        hit = [r for r in out if r["rxcui"] in want]
        if hit:
            return hit
    if sn:
        hit = [r for r in out if _norm_strength(r["strength"] or "").replace("unt", "unit") == sn.replace("mg", "mg")]
        if hit:
            return hit
    return out


async def nadac_dataset_id(year: Optional[int] = None) -> Optional[str]:
    env = os.environ.get("NADAC_DATASET_ID")
    if env:
        return env.strip()
    year = year or date.today().year
    try:
        data = await get_json(f"{MEDICAID_API}/search", params={"fulltext": f"NADAC {year}", "page-size": 20}, ttl=7 * 86400)
        res = (data or {}).get("results") or {}
        for v in (res.values() if isinstance(res, dict) else res):
            if (v.get("title") or "").strip() == f"NADAC (National Average Drug Acquisition Cost) {year}":
                return v.get("identifier")
    except UpstreamError:
        pass
    return NADAC_FALLBACK_IDS.get(year) or NADAC_FALLBACK_IDS[max(NADAC_FALLBACK_IDS)]


async def nadac(ndcs: List[str], quantity: int = 30) -> Optional[Dict[str, Any]]:
    """Latest NADAC per-unit cost across the given NDCs (pharmacy acquisition cost benchmark)."""
    ndcs = [n.replace("-", "") for n in (ndcs or []) if n][:40]
    if not ndcs:
        return None
    ds = await nadac_dataset_id()
    if not ds:
        return None
    params: Dict[str, Any] = {
        "conditions[0][property]": "ndc",
        "conditions[0][operator]": "in",
        "limit": 50,
        "sorts[0][property]": "effective_date",
        "sorts[0][order]": "desc",
    }
    for i, n in enumerate(ndcs):
        params[f"conditions[0][value][{i}]"] = n
    try:
        data = await get_json(f"{MEDICAID_API}/datastore/query/{ds}/0", params=params, ttl=3 * 86400)
    except UpstreamError:
        return None
    rows = (data or {}).get("results") or []
    if not rows:
        return None
    latest = rows[0].get("effective_date")
    cur = [r for r in rows if r.get("effective_date") == latest]
    vals = sorted(float(r["nadac_per_unit"]) for r in cur if r.get("nadac_per_unit"))
    if not vals:
        return None
    unit = vals[len(vals) // 2]
    pricing_unit = (cur[0].get("pricing_unit") or "").upper()
    countable = pricing_unit == "EA"
    return {
        "source": "CMS NADAC (National Average Drug Acquisition Cost)",
        "description": cur[0].get("ndc_description"),
        "per_unit": unit,
        "pricing_unit": cur[0].get("pricing_unit"),
        "quantity": quantity,
        "acquisition_cost": round(unit * quantity, 2) if countable else None,
        "classification": {"G": "generic", "B": "brand"}.get(cur[0].get("classification_for_rate_setting"), cur[0].get("classification_for_rate_setting")),
        "effective_date": latest,
        "note": ("What pharmacies pay on average (no markup/dispensing fee). A fair cash price is usually this plus a $5-$15 fee."
                 if countable else f"Priced per {pricing_unit or 'unit'} (not per tablet); multiply by the package size."),
    }
