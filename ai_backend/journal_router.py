"""Authenticated medication journal. Free for every signed-in member; not Pass-gated."""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field, field_validator

from journal_store import (
    create_entry,
    create_medication,
    delete_entry,
    delete_medication,
    export_summary,
    get_entry,
    get_medication,
    list_entries,
    list_medications,
    update_entry,
    update_medication,
)

router = APIRouter(prefix="/api/journal", tags=["journal"])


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


def _uid(user: Dict) -> str:
    uid = str(user.get("id") or "")
    if not uid:
        raise HTTPException(status_code=400, detail="Invalid user session")
    return uid


class MedicationIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    strength: Optional[str] = Field(None, max_length=80)
    start_date: Optional[str] = Field(None, max_length=10)
    schedule: Optional[str] = Field(None, max_length=40)
    pharmacy: Optional[str] = Field(None, max_length=120)
    days_supply: Optional[int] = Field(None, ge=1, le=365)
    last_fill_date: Optional[str] = Field(None, max_length=10)


class EntryIn(BaseModel):
    medication_id: str = Field(..., min_length=8, max_length=64)
    logged_on: Optional[str] = Field(None, max_length=10)
    dose_taken: Optional[str] = Field(None, max_length=80)
    strength_differed: bool = False
    expected_strength: Optional[str] = Field(None, max_length=80)
    received_strength: Optional[str] = Field(None, max_length=80)
    side_effects: Optional[List[str]] = None
    severity: Optional[int] = Field(None, ge=1, le=5)
    weight_lbs: Optional[float] = Field(None, ge=50, le=800)
    notes: Optional[str] = Field(None, max_length=500)

    @field_validator("side_effects")
    @classmethod
    def _limit_effects(cls, value: Optional[List[str]]) -> Optional[List[str]]:
        if value is None:
            return value
        if len(value) > 20:
            raise ValueError("too many side effects")
        return [str(item)[:80] for item in value]


class EntryPatch(BaseModel):
    logged_on: Optional[str] = Field(None, max_length=10)
    dose_taken: Optional[str] = Field(None, max_length=80)
    strength_differed: Optional[bool] = None
    expected_strength: Optional[str] = Field(None, max_length=80)
    received_strength: Optional[str] = Field(None, max_length=80)
    side_effects: Optional[List[str]] = None
    severity: Optional[int] = Field(None, ge=1, le=5)
    weight_lbs: Optional[float] = Field(None, ge=50, le=800)
    notes: Optional[str] = Field(None, max_length=500)


@router.get("/medications")
async def journal_list_medications(user: Dict = Depends(current_user)):
    return {"medications": list_medications(_uid(user))}


@router.post("/medications")
async def journal_create_medication(body: MedicationIn, user: Dict = Depends(current_user)):
    try:
        saved = create_medication(_uid(user), body.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"medication": saved}


@router.get("/medications/{medication_id}")
async def journal_get_medication(medication_id: str, user: Dict = Depends(current_user)):
    med = get_medication(_uid(user), medication_id)
    if not med:
        raise HTTPException(status_code=404, detail="Medication not found")
    return {"medication": med, "entries": list_entries(_uid(user), medication_id)}


@router.put("/medications/{medication_id}")
async def journal_update_medication(medication_id: str, body: MedicationIn, user: Dict = Depends(current_user)):
    try:
        saved = update_medication(_uid(user), medication_id, body.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if not saved:
        raise HTTPException(status_code=404, detail="Medication not found")
    return {"medication": saved}


@router.delete("/medications/{medication_id}")
async def journal_delete_medication(medication_id: str, user: Dict = Depends(current_user)):
    if not delete_medication(_uid(user), medication_id):
        raise HTTPException(status_code=404, detail="Medication not found")
    return {"deleted": True}


@router.get("/entries")
async def journal_list_entries(medication_id: Optional[str] = None, user: Dict = Depends(current_user)):
    uid = _uid(user)
    if medication_id and not get_medication(uid, medication_id):
        raise HTTPException(status_code=404, detail="Medication not found")
    return {"entries": list_entries(uid, medication_id)}


@router.post("/entries")
async def journal_create_entry(body: EntryIn, user: Dict = Depends(current_user)):
    try:
        saved = create_entry(_uid(user), body.model_dump())
    except ValueError as exc:
        status = 404 if "not found" in str(exc).lower() else 400
        raise HTTPException(status_code=status, detail=str(exc))
    return {"entry": saved}


@router.put("/entries/{entry_id}")
async def journal_update_entry(entry_id: str, body: EntryPatch, user: Dict = Depends(current_user)):
    existing = get_entry(_uid(user), entry_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Entry not found")
    payload = {k: v for k, v in body.model_dump().items() if v is not None}
    try:
        saved = update_entry(_uid(user), entry_id, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if not saved:
        raise HTTPException(status_code=404, detail="Entry not found")
    return {"entry": saved}


@router.delete("/entries/{entry_id}")
async def journal_delete_entry(entry_id: str, user: Dict = Depends(current_user)):
    if not delete_entry(_uid(user), entry_id):
        raise HTTPException(status_code=404, detail="Entry not found")
    return {"deleted": True}


@router.get("/export")
async def journal_export(user: Dict = Depends(current_user)):
    return export_summary(_uid(user))
