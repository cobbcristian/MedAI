"""Authenticated caregiver APIs and public family-update reads."""
from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel

import caregiver_service as service

router = APIRouter()


async def get_current_user(authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    token = authorization.replace("Bearer ", "")
    try:
        from auth import get_user_by_token

        result = get_user_by_token(token)
        if not result:
            raise HTTPException(status_code=401, detail="Invalid or expired token")
        return result["user"]
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid token")


class ProfileCreateRequest(BaseModel):
    displayName: str
    relationship: Optional[str] = None
    dateOfBirth: Optional[str] = None
    notes: Optional[str] = None


class InviteRequest(BaseModel):
    email: str
    role: Optional[str] = "HELPER"


class AcceptInviteRequest(BaseModel):
    token: str


class MedicationRequest(BaseModel):
    name: Optional[str] = None
    dosage: Optional[str] = None
    timing: Optional[str] = None
    prescriber: Optional[str] = None
    notes: Optional[str] = None
    status: Optional[str] = None


class FlagResolveRequest(BaseModel):
    action: str
    keepMedicationId: Optional[str] = None


class VisitRequest(BaseModel):
    title: str
    providerName: Optional[str] = None
    location: Optional[str] = None
    scheduledAt: str
    durationMinutes: Optional[str] = None
    reason: Optional[str] = None
    questionsToAsk: Optional[str] = None
    notes: Optional[str] = None
    status: Optional[str] = None


@router.get("/api/caregiver/profiles")
async def profiles(user: Dict[str, Any] = Depends(get_current_user)):
    return service.list_profiles(user)


@router.post("/api/caregiver/profiles")
async def create_profile(req: ProfileCreateRequest, user: Dict[str, Any] = Depends(get_current_user)):
    return service.create_cared_for_profile(user, req.model_dump())


@router.get("/api/caregiver/profiles/{profile_id}/members")
async def members(profile_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    return service.list_members(user, profile_id)


@router.post("/api/caregiver/profiles/{profile_id}/invites")
async def invite(profile_id: str, req: InviteRequest, user: Dict[str, Any] = Depends(get_current_user)):
    return service.invite_helper(user, profile_id, req.model_dump())


@router.get("/api/caregiver/invites")
async def invites(user: Dict[str, Any] = Depends(get_current_user)):
    return service.pending_invites(user)


@router.post("/api/caregiver/invites/accept")
async def accept(req: AcceptInviteRequest, user: Dict[str, Any] = Depends(get_current_user)):
    return service.accept_invite(user, req.token)


@router.delete("/api/caregiver/profiles/{profile_id}/members/{membership_id}", status_code=204)
async def revoke(profile_id: str, membership_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    service.revoke_member(user, profile_id, membership_id)
    return Response(status_code=204)


@router.get("/api/caregiver/profiles/{profile_id}/medications")
async def medications(profile_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    return service.medication_board(user, profile_id)


@router.post("/api/caregiver/profiles/{profile_id}/medications")
async def add_medication(profile_id: str, req: MedicationRequest, user: Dict[str, Any] = Depends(get_current_user)):
    return service.add_medication(user, profile_id, req.model_dump())


@router.put("/api/caregiver/profiles/{profile_id}/medications/{medication_id}")
async def edit_medication(
    profile_id: str,
    medication_id: str,
    req: MedicationRequest,
    user: Dict[str, Any] = Depends(get_current_user),
):
    return service.update_medication(user, profile_id, medication_id, req.model_dump(exclude_unset=True))


@router.post("/api/caregiver/profiles/{profile_id}/medications/{medication_id}/confirm")
async def confirm_medication(profile_id: str, medication_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    return service.confirm_medication(user, profile_id, medication_id)


@router.post("/api/caregiver/profiles/{profile_id}/medications/documents")
async def upload_document(
    profile_id: str,
    file: UploadFile = File(...),
    extractedText: Optional[str] = Form(None),
    user: Dict[str, Any] = Depends(get_current_user),
):
    data = await file.read(service.MAX_UPLOAD_BYTES + 1)
    if len(data) > service.MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File is larger than 8 MB.")
    if extractedText and len(extractedText) > service.MAX_EXTRACTED_TEXT_CHARS:
        raise HTTPException(status_code=413, detail="Pasted document text is too large.")
    return service.upload_document(user, profile_id, file.filename, file.content_type, data, extractedText)


@router.post("/api/caregiver/profiles/{profile_id}/flags/{flag_id}/resolve")
async def resolve_flag(
    profile_id: str,
    flag_id: str,
    req: FlagResolveRequest,
    user: Dict[str, Any] = Depends(get_current_user),
):
    return service.resolve_flag(user, profile_id, flag_id, req.model_dump())


@router.get("/api/caregiver/profiles/{profile_id}/visits")
async def visits(profile_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    return service.list_visits(user, profile_id)


@router.post("/api/caregiver/profiles/{profile_id}/visits")
async def create_visit(profile_id: str, req: VisitRequest, user: Dict[str, Any] = Depends(get_current_user)):
    return service.save_visit(user, profile_id, None, req.model_dump())


@router.put("/api/caregiver/profiles/{profile_id}/visits/{visit_id}")
async def update_visit(
    profile_id: str,
    visit_id: str,
    req: VisitRequest,
    user: Dict[str, Any] = Depends(get_current_user),
):
    return service.save_visit(user, profile_id, visit_id, req.model_dump())


@router.post("/api/caregiver/profiles/{profile_id}/visit-prep")
async def visit_prep(
    profile_id: str,
    visitId: Optional[str] = None,
    user: Dict[str, Any] = Depends(get_current_user),
):
    return service.generate_visit_prep(user, profile_id, visitId)


@router.get("/api/caregiver/profiles/{profile_id}/updates")
async def updates(profile_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    return service.list_updates(user, profile_id)


@router.post("/api/caregiver/profiles/{profile_id}/updates/{update_id}/share")
async def share(profile_id: str, update_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    return service.create_share_link(user, profile_id, update_id)


@router.get("/api/caregiver/profiles/{profile_id}/updates/{update_id}/share")
async def shares(profile_id: str, update_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    return service.list_share_links(user, profile_id, update_id)


@router.post("/api/caregiver/profiles/{profile_id}/share-links/{link_id}/revoke")
async def revoke_share(profile_id: str, link_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    return service.revoke_share_link(user, profile_id, link_id)


@router.get("/api/public/family-updates/{token}")
async def public_update(token: str):
    return service.public_update(token)


@router.get("/api/public/family-updates/{token}/pdf")
async def public_pdf(token: str):
    pdf = service.public_pdf(token)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": 'inline; filename="family-update.pdf"'},
    )
