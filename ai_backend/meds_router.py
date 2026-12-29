"""/api/meds/* — insurance-aware medication finder.

Cash search and prices are public (rate-limited) so intake can show Cost Plus
estimates. Insurance cards, coverage answers, and claims require a JWT.
"""
from __future__ import annotations

import json
import os
import time
from collections import defaultdict, deque
from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Query, Request, UploadFile
from pydantic import BaseModel, Field
from slowapi import Limiter
from slowapi.util import get_remote_address

from services.meds import answer as answer_mod
from services.meds import marketplace, pricing, refdata, rxnorm, store, vision
from services.meds.fetch import UpstreamError
from services.openai_client import is_openai_configured

limiter = Limiter(key_func=get_remote_address)

MAX_IMAGE_BYTES = 8 * 1024 * 1024
VISION_LIMIT_PER_HOUR = int(os.environ.get("MEDS_VISION_LIMIT_PER_HOUR", "30"))
_vision_calls: Dict[str, deque] = defaultdict(deque)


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


async def optional_user(authorization: Optional[str] = Header(None)) -> Optional[Dict]:
    """Cash-price lookup is public. Ignore a missing or stale bearer token."""
    if not authorization or not authorization.startswith("Bearer "):
        return None
    try:
        from auth import get_user_by_token

        result = get_user_by_token(authorization.replace("Bearer ", "").strip())
    except Exception:
        return None
    if not result:
        return None
    return result["user"]


def _audit(request: Request, user: Dict, action: str, resource: str, rid: str = "") -> None:
    try:
        with open(os.environ.get("AUDIT_LOG_PATH", "audit_logs.jsonl"), "a") as f:
            f.write(json.dumps({"timestamp": datetime.now().isoformat(), "user_id": user.get("id", "unknown"),
                                "action": action, "resource_type": resource, "resource_id": rid,
                                "ip_address": request.client.host if request.client else "unknown",
                                "user_agent": (request.headers.get("user-agent") or "")[:200], "success": True}) + "\n")
    except Exception:
        pass


def _uid(user: Dict) -> str:
    uid = str(user.get("id") or "")
    if not uid:
        raise HTTPException(status_code=400, detail="Invalid user session")
    return uid


def _vision_quota(uid: str) -> None:
    q = _vision_calls[uid]
    now = time.time()
    while q and q[0] < now - 3600:
        q.popleft()
    if len(q) >= VISION_LIMIT_PER_HOUR:
        raise HTTPException(status_code=429, detail="Too many scans this hour; try again later.")
    q.append(now)


async def _read_images(files: List[Optional[UploadFile]]) -> List[bytes]:
    out = []
    for f in files:
        if f is None:
            continue
        data = await f.read(MAX_IMAGE_BYTES + 1)
        if not data:
            continue
        if len(data) > MAX_IMAGE_BYTES:
            raise HTTPException(status_code=413, detail="Image too large (max 8 MB)")
        out.append(data)
    if not out:
        raise HTTPException(status_code=400, detail="Upload at least one image")
    return out


router = APIRouter(prefix="/api/meds", tags=["meds"])


@router.get("/status")
async def meds_status(user: Dict = Depends(current_user)):
    return {
        "reference_data": refdata.status(),
        "cms_marketplace_api": marketplace.enabled(),
        "vision": is_openai_configured(),
        "live_sources": ["NLM RxNorm", "Mark Cuban Cost Plus Drugs", "CMS NADAC (data.medicaid.gov)"],
    }


@router.get("/search")
@limiter.limit("60/minute")
async def meds_search(
    request: Request,
    q: str = Query(..., min_length=2, max_length=120),
    user: Optional[Dict] = Depends(optional_user),
):
    try:
        return await rxnorm.search(q)
    except UpstreamError:
        raise HTTPException(status_code=502, detail="RxNorm is not responding; try again shortly.")


@router.get("/drug/{rxcui}")
async def meds_drug(rxcui: str, user: Dict = Depends(current_user)):
    if not rxcui.isdigit():
        raise HTTPException(status_code=400, detail="rxcui must be numeric")
    try:
        return await rxnorm.drug_info(rxcui)
    except UpstreamError:
        raise HTTPException(status_code=502, detail="RxNorm is not responding; try again shortly.")


@router.get("/prices")
@limiter.limit("60/minute")
async def meds_prices(request: Request, drug: str = Query(..., min_length=2, max_length=120), quantity: int = Query(30, ge=1, le=1000),
                      user: Optional[Dict] = Depends(optional_user)):
    concept = None
    try:
        concept = await rxnorm.resolve(drug)
    except UpstreamError:
        pass
    strength = (concept or {}).get("strength")
    ids: List[str] = []
    ingredient = drug
    ndcs: List[str] = []
    if concept:
        try:
            info = await rxnorm.drug_info(concept["rxcui"], strength=strength)
            ingredient = (info.get("ingredients") or [{}])[0].get("name") or drug
            prods = await rxnorm.product_rxcuis(concept["rxcui"], strength)
            ids = [p["rxcui"] for p in prods]
            scd = [p["rxcui"] for p in prods if p.get("tty") == "SCD"] or ids
            if scd:
                ndcs = await rxnorm.ndcs(scd[0])
        except UpstreamError:
            pass
    cp = await pricing.costplus(ingredient, quantity, rxcuis=ids, strength=strength)
    nad = await pricing.nadac(ndcs, quantity) if ndcs else None
    return {"drug": concept, "quantity": quantity, "cost_plus": cp, "nadac_benchmark": nad,
            "note": "Cash prices are estimates; Cost Plus' canonical price is at each item's url."}


class PlanMatchOut(BaseModel):
    candidates: List[Dict[str, Any]]


@router.get("/plans/match")
async def meds_plan_match(payer: Optional[str] = None, plan_name: Optional[str] = None, state: Optional[str] = None,
                          kind: Optional[str] = None, contract_plan: Optional[str] = None, hios_plan_id: Optional[str] = None,
                          user: Dict = Depends(current_user)):
    cands = refdata.match_plans(payer, plan_name, state, kind, " ".join(filter(None, [contract_plan, hios_plan_id])))
    return {"candidates": cands, "reference_data_available": refdata.available()}


@router.post("/insurance/scan")
async def meds_insurance_scan(request: Request, front: UploadFile = File(...), back: Optional[UploadFile] = File(None),
                              user: Dict = Depends(current_user)):
    uid = _uid(user)
    _vision_quota(uid)
    images = await _read_images([front, back])
    _audit(request, user, "scan", "insurance_card", uid)
    try:
        fields = await vision.extract_insurance_card(images)
    except vision.VisionUnavailable:
        raise HTTPException(status_code=503, detail="Card scanning is not configured on this server.")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    kind = _kind_from(fields.get("plan_type"))
    cands = refdata.match_plans(fields.get("payer_name"), fields.get("plan_name"), fields.get("state"), kind,
                                " ".join(filter(None, [fields.get("medicare_contract_plan"), fields.get("hios_plan_id")])))
    return {"extracted": fields, "kind": kind, "plan_candidates": cands,
            "next": "Confirm the fields, pick a plan candidate (or none), then POST /api/meds/insurance.",
            "image_stored": False}


def _kind_from(plan_type: Optional[str]) -> str:
    t = (plan_type or "").lower()
    if t in ("medicare_pdp", "medicare_ma", "medicare_original", "medicaid", "aca", "employer", "tricare_va"):
        return t
    return "unknown"


class CardIn(BaseModel):
    kind: Optional[str] = Field(None, description="aca | medicare_pdp | medicare_ma | medicaid | employer | none | unknown")
    payer_name: Optional[str] = None
    plan_name: Optional[str] = None
    state: Optional[str] = None
    member_id: Optional[str] = None
    group_number: Optional[str] = None
    rx_bin: Optional[str] = None
    rx_pcn: Optional[str] = None
    rx_group: Optional[str] = None
    pbm: Optional[str] = None
    medicare_contract_plan: Optional[str] = None
    hios_plan_id: Optional[str] = None
    plan_key: Optional[str] = None
    copays_printed: Optional[Dict[str, Any]] = None
    effective_date: Optional[str] = None
    customer_service_phone: Optional[str] = None
    pharmacy_help_phone: Optional[str] = None
    is_primary: Optional[bool] = None


@router.post("/insurance")
async def meds_save_card(request: Request, card: CardIn, user: Dict = Depends(current_user)):
    uid = _uid(user)
    data = card.model_dump()
    if data.get("state"):
        data["state"] = data["state"].upper()[:2]
    label = None
    if not data.get("plan_key"):
        cands = refdata.match_plans(data.get("payer_name"), data.get("plan_name"), data.get("state"), data.get("kind"),
                                    " ".join(filter(None, [data.get("medicare_contract_plan"), data.get("hios_plan_id")])))
        if cands and cands[0]["match_score"] >= 0.99:
            data["plan_key"] = cands[0]["plan_key"]
            label = cands[0]["name"]
    elif not _valid_plan_key(data["plan_key"]):
        raise HTTPException(status_code=400, detail="Unknown plan_key")
    data["plan_label"] = label or _plan_label(data.get("plan_key"))
    saved = store.save_card(uid, data)
    _audit(request, user, "create", "insurance_card", saved["id"])
    return {"card": saved}


def _valid_plan_key(pk: str) -> bool:
    return bool(_plan_from_key(pk))


def _plan_from_key(pk: Optional[str]) -> Optional[Dict[str, Any]]:
    if not pk:
        return None
    try:
        if pk.startswith("partd:"):
            return refdata.get_partd_plan(pk.split(":", 1)[1])
        if pk.startswith("aca:"):
            _, hios, year = pk.split(":")
            return refdata.get_aca_plan(hios, int(year))
    except Exception:
        return None
    return None


def _plan_label(pk: Optional[str]) -> Optional[str]:
    p = _plan_from_key(pk)
    return p["name"] if p else None


@router.get("/insurance")
async def meds_list_cards(request: Request, user: Dict = Depends(current_user)):
    uid = _uid(user)
    _audit(request, user, "read", "insurance_card", uid)
    return {"cards": store.list_cards(uid)}


class PlanSelect(BaseModel):
    plan_key: Optional[str] = None
    kind: Optional[str] = None


@router.put("/insurance/{card_id}/plan")
async def meds_set_plan(card_id: str, body: PlanSelect, request: Request, user: Dict = Depends(current_user)):
    uid = _uid(user)
    if body.plan_key and not _valid_plan_key(body.plan_key):
        raise HTTPException(status_code=400, detail="Unknown plan_key")
    card = store.update_card_plan(uid, card_id, body.plan_key, _plan_label(body.plan_key), body.kind)
    if not card:
        raise HTTPException(status_code=404, detail="Card not found")
    _audit(request, user, "update", "insurance_card", card_id)
    return {"card": card}


@router.delete("/insurance/{card_id}")
async def meds_delete_card(card_id: str, request: Request, user: Dict = Depends(current_user)):
    uid = _uid(user)
    if not store.delete_card(uid, card_id):
        raise HTTPException(status_code=404, detail="Card not found")
    _audit(request, user, "delete", "insurance_card", card_id)
    return {"deleted": True}


def _card_or_404(uid: str, card_id: Optional[str]) -> Optional[Dict[str, Any]]:
    card = store.get_card(uid, card_id)
    if card_id and not card:
        raise HTTPException(status_code=404, detail="Card not found")
    return card


@router.get("/coverage")
async def meds_coverage(request: Request, drug: str = Query(..., min_length=2, max_length=120),
                        card_id: Optional[str] = None, plan_key: Optional[str] = None,
                        days_supply: int = Query(30, ge=1, le=100), user: Dict = Depends(current_user)):
    uid = _uid(user)
    card = _card_or_404(uid, card_id) if not plan_key else None
    pk = answer_mod.resolve_plan_key(card, plan_key)
    if not pk:
        return {"drug": drug, "plan_key": None, "data_available": False, "covered": None,
                "message": "No matched public formulary for this insurance; coverage can only be estimated."}
    concept = await rxnorm.resolve(drug)
    if not concept:
        raise HTTPException(status_code=404, detail="Drug not found in RxNorm")
    prods = await rxnorm.product_rxcuis(concept["rxcui"], concept.get("strength"))
    prods = answer_mod.products_for_coverage(concept, prods)
    _audit(request, user, "read", "coverage", pk)
    cov = await answer_mod._coverage_for(pk, [p["rxcui"] for p in prods], days_supply)
    names = {p["rxcui"]: p["name"] for p in prods}
    for e in cov.get("entries", []):
        e["name"] = names.get(e["rxcui"])
    return {"drug": concept, "plan": _plan_from_key(pk), **cov}


@router.get("/alternatives")
async def meds_alternatives(request: Request, drug: str = Query(..., min_length=2, max_length=120),
                            card_id: Optional[str] = None, plan_key: Optional[str] = None,
                            quantity: Optional[int] = Query(None, ge=1, le=1000), user: Dict = Depends(current_user)):
    uid = _uid(user)
    card = _card_or_404(uid, card_id) if not plan_key else None
    r = await answer_mod.answer(drug, card=card, plan_key=plan_key, quantity=quantity)
    return {"drug": r.get("drug"), "plan_key": r.get("plan_key"), "alternatives": r.get("alternatives", [])}


class AnswerIn(BaseModel):
    drug: str = Field(..., min_length=2, max_length=120)
    card_id: Optional[str] = None
    plan_key: Optional[str] = None
    quantity: Optional[int] = Field(None, ge=1, le=1000, description="Default: 30 tablets/capsules, or 1 package for pens/inhalers/liquids")
    days_supply: int = Field(30, ge=1, le=100)
    include_class_alternatives: bool = True


@router.post("/answer")
async def meds_answer(body: AnswerIn, request: Request, user: Dict = Depends(current_user)):
    uid = _uid(user)
    card = _card_or_404(uid, body.card_id) if not body.plan_key else None
    _audit(request, user, "read", "meds_answer", body.card_id or body.plan_key or "")
    return await answer_mod.answer(body.drug, card=card, plan_key=body.plan_key, quantity=body.quantity,
                                   days_supply=body.days_supply, include_class_alternatives=body.include_class_alternatives)


async def _attach_rxcui(claims: List[Dict[str, Any]]) -> None:
    for c in claims:
        if c.get("rxcui"):
            continue
        q = " ".join(filter(None, [c.get("drug_name"), c.get("strength")]))
        try:
            concept = await rxnorm.resolve(q) if q else None
            c["rxcui"] = concept["rxcui"] if concept else None
        except UpstreamError:
            c["rxcui"] = None


@router.post("/claims/scan")
async def meds_claims_scan(request: Request, file: UploadFile = File(...), page2: Optional[UploadFile] = File(None),
                           save: bool = Form(True), card_id: Optional[str] = Form(None),
                           user: Dict = Depends(current_user)):
    uid = _uid(user)
    _vision_quota(uid)
    images = await _read_images([file, page2])
    if card_id:
        _card_or_404(uid, card_id)
    try:
        data = await vision.extract_claims(images)
    except vision.VisionUnavailable:
        raise HTTPException(status_code=503, detail="Receipt scanning is not configured on this server.")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    claims = data["claims"]
    for c in claims:
        c["document_type"] = data.get("document_type")
        c["card_id"] = card_id
    await _attach_rxcui(claims)
    saved = store.add_claims(uid, claims, source="scan") if (save and claims) else []
    _audit(request, user, "scan", "rx_claims", uid)
    return {"document_type": data.get("document_type"), "payer_name": data.get("payer_name"),
            "claims": saved or claims, "saved": bool(saved), "image_stored": False}


class ClaimIn(BaseModel):
    drug_name: str = Field(..., min_length=2, max_length=200)
    strength: Optional[str] = None
    ndc: Optional[str] = None
    service_date: Optional[str] = None
    quantity: Optional[float] = None
    days_supply: Optional[float] = None
    pharmacy_name: Optional[str] = None
    billed_amount: Optional[float] = None
    plan_paid: Optional[float] = None
    patient_paid: Optional[float] = None
    copay: Optional[float] = None
    card_id: Optional[str] = None


@router.post("/claims")
async def meds_add_claims(request: Request, claims: List[ClaimIn], user: Dict = Depends(current_user)):
    uid = _uid(user)
    rows = [c.model_dump() for c in claims][:100]
    await _attach_rxcui(rows)
    saved = store.add_claims(uid, rows, source="manual")
    _audit(request, user, "create", "rx_claims", uid)
    return {"claims": saved}


@router.get("/claims")
async def meds_list_claims(request: Request, user: Dict = Depends(current_user)):
    uid = _uid(user)
    claims = store.list_claims(uid)
    _audit(request, user, "read", "rx_claims", uid)
    return {"claims": claims, "summary": store.claims_summary(claims)}


@router.delete("/claims/{claim_id}")
async def meds_delete_claim(claim_id: str, request: Request, user: Dict = Depends(current_user)):
    uid = _uid(user)
    if not store.delete_claim(uid, claim_id):
        raise HTTPException(status_code=404, detail="Claim not found")
    _audit(request, user, "delete", "rx_claims", claim_id)
    return {"deleted": True}
