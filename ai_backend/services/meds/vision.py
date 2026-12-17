"""gpt-4o-mini vision extraction for insurance cards and pharmacy receipts / EOBs.

Images are processed in memory only (never written to disk or logged).
"""
from __future__ import annotations

import base64
import io
import json
from typing import Any, Dict, List, Optional

from services.openai_client import get_async_openai_client, get_openai_model
from services.prompts import parse_json_loose

MAX_SIDE = 1600

CARD_PROMPT = """You read US health insurance / pharmacy benefit ID cards. Extract exactly what is printed.
Return JSON only with these keys (null when not printed; never guess):
{"payer_name": str, "plan_name": str, "plan_type": "medicare_pdp"|"medicare_ma"|"medicare_original"|"medicaid"|"aca"|"employer"|"tricare_va"|"unknown",
 "member_name": str, "member_id": str, "group_number": str, "rx_bin": str, "rx_pcn": str, "rx_group": str,
 "medicare_contract_plan": str (e.g. "H1234-567" or "S5884-123", printed on Medicare Advantage/Part D cards),
 "hios_plan_id": str (14 chars like 16842FL0070073, rarely printed), "state": str (2-letter if printed or obvious from payer),
 "pbm": str (e.g. "CVS Caremark", "Express Scripts", "Optum Rx" if printed), "effective_date": str,
 "copays_printed": {"generic": str, "brand": str, "specialty": str, "pcp": str, "specialist": str, "er": str},
 "customer_service_phone": str, "pharmacy_help_phone": str, "confidence": number 0-1}
Hints: Medicare plans show "MedicareRx" or a contract-plan code; "Marketplace"/"Exchange"/metal levels (Bronze/Silver/Gold) mean aca;
employer plans usually show an employer group number and a PBM. A red-white-blue Medicare card (MBI) is medicare_original."""

CLAIM_PROMPT = """You read US pharmacy receipts, prescription labels with price stickers, and insurance Explanation of Benefits (EOB) statements.
Extract every prescription fill. Return JSON only:
{"document_type": "pharmacy_receipt"|"eob"|"rx_label"|"other", "payer_name": str|null, "pharmacy_name": str|null,
 "claims": [{"drug_name": str, "strength": str|null, "ndc": str|null, "service_date": "YYYY-MM-DD"|null,
             "quantity": number|null, "days_supply": number|null, "pharmacy_name": str|null,
             "billed_amount": number|null, "plan_paid": number|null, "patient_paid": number|null,
             "copay": number|null, "savings_or_discount": number|null, "rx_number": str|null}],
 "confidence": number 0-1}
Use null for anything not printed. Amounts are plain numbers in USD. Do not include non-drug line items."""


class VisionUnavailable(Exception):
    pass


def _prep(image: bytes) -> tuple[str, str]:
    """Downscale/normalize to JPEG; returns (mime, base64)."""
    try:
        from PIL import Image, ImageOps
        im = Image.open(io.BytesIO(image))
        im = ImageOps.exif_transpose(im)
        if im.mode not in ("RGB", "L"):
            im = im.convert("RGB")
        im.thumbnail((MAX_SIDE, MAX_SIDE))
        buf = io.BytesIO()
        im.save(buf, format="JPEG", quality=85)
        return "image/jpeg", base64.b64encode(buf.getvalue()).decode()
    except Exception:
        mime = "application/pdf" if image[:4] == b"%PDF" else "image/jpeg"
        if mime == "application/pdf":
            raise ValueError("PDF upload not supported; send a photo or screenshot")
        return mime, base64.b64encode(image).decode()


async def _extract(prompt: str, images: List[bytes]) -> Dict[str, Any]:
    client = get_async_openai_client()
    if client is None:
        raise VisionUnavailable("OPENAI_API_KEY not configured")
    content: List[Dict[str, Any]] = [{"type": "text", "text": "Extract the fields. JSON only."}]
    for img in images[:3]:
        mime, b64 = _prep(img)
        content.append({"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}", "detail": "high"}})
    resp = await client.chat.completions.create(
        model=get_openai_model(),
        messages=[{"role": "system", "content": prompt}, {"role": "user", "content": content}],
        response_format={"type": "json_object"},
        temperature=0,
        max_tokens=1200,
    )
    text = resp.choices[0].message.content or "{}"
    try:
        data = json.loads(text)
    except Exception:
        data = parse_json_loose(text) or {}
    return data if isinstance(data, dict) else {}


def _clean(v: Any) -> Any:
    if isinstance(v, str):
        v = v.strip()
        return v or None
    return v


async def extract_insurance_card(images: List[bytes]) -> Dict[str, Any]:
    data = await _extract(CARD_PROMPT, images)
    keys = ["payer_name", "plan_name", "plan_type", "member_name", "member_id", "group_number", "rx_bin", "rx_pcn",
            "rx_group", "medicare_contract_plan", "hios_plan_id", "state", "pbm", "effective_date", "copays_printed",
            "customer_service_phone", "pharmacy_help_phone", "confidence"]
    out = {k: _clean(data.get(k)) for k in keys}
    if out.get("state"):
        out["state"] = str(out["state"]).upper()[:2]
    return out


def _num(v) -> Optional[float]:
    if v is None or v == "":
        return None
    try:
        return round(float(str(v).replace("$", "").replace(",", "")), 2)
    except Exception:
        return None


async def extract_claims(images: List[bytes]) -> Dict[str, Any]:
    data = await _extract(CLAIM_PROMPT, images)
    claims = []
    for c in data.get("claims") or []:
        if not isinstance(c, dict) or not _clean(c.get("drug_name")):
            continue
        patient = _num(c.get("patient_paid"))
        copay = _num(c.get("copay"))
        claims.append({
            "drug_name": _clean(c.get("drug_name")), "strength": _clean(c.get("strength")), "ndc": _clean(c.get("ndc")),
            "service_date": _clean(c.get("service_date")), "quantity": _num(c.get("quantity")),
            "days_supply": _num(c.get("days_supply")),
            "pharmacy_name": _clean(c.get("pharmacy_name")) or _clean(data.get("pharmacy_name")),
            "billed_amount": _num(c.get("billed_amount")), "plan_paid": _num(c.get("plan_paid")),
            "patient_paid": patient if patient is not None else copay, "copay": copay if copay is not None else patient,
            "savings_or_discount": _num(c.get("savings_or_discount")), "rx_number": _clean(c.get("rx_number")),
        })
    return {"document_type": _clean(data.get("document_type")), "payer_name": _clean(data.get("payer_name")),
            "claims": claims, "confidence": data.get("confidence")}
