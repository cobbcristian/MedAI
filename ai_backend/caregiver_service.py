"""Caregiver coordination: profiles, memberships, medication lists, visits, shares."""
from __future__ import annotations

import os
import re
import secrets
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import HTTPException

import caregiver_store as store
from auth import get_user_by_email, get_user_record, is_email_verified
from services.caregiver.composer import DISCLAIMER as UPDATE_DISCLAIMER
from services.caregiver.composer import compose
from services.caregiver.normalize import normalize
from services.caregiver.parser import extract_text, parse
from services.caregiver.pdf import render as render_pdf
from services.caregiver.reconciler import DISCLAIMER as LIST_DISCLAIMER
from services.caregiver.reconciler import find_flags

ROLE_RANK = {"OWNER": 3, "CAREGIVER": 2, "HELPER": 1}
MAX_UPLOAD_BYTES = 8 * 1024 * 1024
MAX_EXTRACTED_TEXT_CHARS = 200_000
UPLOAD_RATE_LIMIT = 20
UPLOAD_RATE_WINDOW_SECONDS = 60
_upload_hits: Dict[str, List[float]] = {}
ALLOWED_UPLOAD_TYPES = {
    "application/pdf",
    "text/plain",
    "text/csv",
    "application/csv",
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
    "image/gif",
    "image/heic",
    "image/heif",
}
ALLOWED_UPLOAD_EXTENSIONS = {
    ".pdf",
    ".txt",
    ".csv",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".gif",
    ".heic",
    ".heif",
}
FLAG_ACTIONS = {
    "POSSIBLE_DUPLICATE": "CONFIRM_SAME",
    "DOSE_CHANGE": "CONFIRM_DOSE_CHANGE",
    "POSSIBLE_REPLACEMENT": "CONFIRM_REPLACEMENT",
}


def list_profiles(user: Dict[str, Any]) -> List[Dict[str, Any]]:
    def work(conn):
        _ensure_self_profile(conn, user)
        profiles: Dict[str, Dict[str, Any]] = {}
        roles: Dict[str, str] = {}
        for membership in store.list_active_memberships_for_user(conn, user["id"]):
            roles[membership["profile_id"]] = _stronger_role(roles.get(membership["profile_id"]), membership["role"])
        for profile_id, role in roles.items():
            profile = store.get_profile(conn, profile_id)
            if profile:
                profiles[profile_id] = _profile_view(profile, role)
        for owned in store.list_owned_profiles(conn, user["id"]):
            profiles.setdefault(owned["id"], _profile_view(owned, "OWNER"))
        return list(profiles.values())

    return store.with_connection(work)


def create_cared_for_profile(user: Dict[str, Any], request: Dict[str, Any]) -> Dict[str, Any]:
    display_name = _required(request.get("displayName"), "displayName")

    def work(conn):
        _ensure_self_profile(conn, user)
        profile = store.insert_profile(
            conn,
            {
                "owner_user_id": user["id"],
                "kind": "CARED_FOR",
                "display_name": display_name,
                "relationship": _blank_to_none(request.get("relationship")),
                "date_of_birth": _blank_to_none(request.get("dateOfBirth")),
                "notes": _blank_to_none(request.get("notes")),
            },
        )
        store.insert_membership(
            conn,
            {
                "profile_id": profile["id"],
                "user_id": user["id"],
                "invite_email": user["email"],
                "role": "OWNER",
                "status": "ACTIVE",
                "accepted_at": store._now(),
            },
        )
        return _profile_view(profile, "OWNER")

    return store.with_connection(work)


def list_members(user: Dict[str, Any], profile_id: str) -> List[Dict[str, Any]]:
    def work(conn):
        _require_access(conn, user, profile_id)
        members = []
        for membership in store.list_memberships_for_profile(conn, profile_id):
            if membership.get("status") == "REVOKED":
                continue
            members.append(_membership_view(membership, include_token=_can_manage(conn, user, profile_id)))
        return members

    return store.with_connection(work)


def invite_helper(user: Dict[str, Any], profile_id: str, request: Dict[str, Any]) -> Dict[str, Any]:
    email = _required(request.get("email"), "email").lower()
    role = str(request.get("role") or "HELPER").upper()
    if role not in ("CAREGIVER", "HELPER"):
        raise HTTPException(status_code=400, detail="Role must be CAREGIVER or HELPER")
    if email == str(user.get("email") or "").lower():
        raise HTTPException(status_code=400, detail="You already have access to this profile")

    def work(conn):
        _require_manager(conn, user, profile_id)
        if store.list_pending_or_active_by_email(conn, profile_id, email):
            raise HTTPException(status_code=400, detail="That email already has a pending or active invite")
        existing = get_user_by_email(email)
        # Bind user_id only after mailbox ownership is proven. An unverified
        # registration can claim someone else's address.
        bound_user_id = None
        if existing and existing.get("emailVerified"):
            bound_user_id = existing["id"]
        membership = store.insert_membership(
            conn,
            {
                "profile_id": profile_id,
                "user_id": bound_user_id,
                "invite_email": email,
                "role": role,
                "status": "PENDING",
                "invite_token": _new_token(),
                "invited_by_user_id": user["id"],
            },
        )
        return _membership_view(membership, include_token=True)

    return store.with_connection(work)


def pending_invites(user: Dict[str, Any]) -> List[Dict[str, Any]]:
    if not is_email_verified(user.get("id")):
        return []

    def work(conn):
        invites = []
        for membership in store.list_pending_invites_for_email(conn, user["email"]):
            view = _membership_view(membership, include_token=True)
            profile = store.get_profile(conn, membership["profile_id"])
            if profile:
                view["profileName"] = profile.get("display_name")
                view["relationship"] = profile.get("relationship")
            invites.append(view)
        return invites

    return store.with_connection(work)


def accept_invite(user: Dict[str, Any], token: Optional[str]) -> Dict[str, Any]:
    _require_verified_email(user)
    invite_token = _required(token, "token")

    def work(conn):
        membership = store.get_membership_by_token(conn, invite_token)
        if not membership:
            raise HTTPException(status_code=404, detail="Invite not found")
        if membership.get("status") != "PENDING":
            raise HTTPException(status_code=400, detail="Invite is no longer pending")
        if str(user.get("email") or "").lower() != str(membership.get("invite_email") or "").lower():
            raise HTTPException(status_code=403, detail="This invite was sent to a different email")
        if store.list_active_memberships(conn, membership["profile_id"], user["id"]):
            raise HTTPException(status_code=400, detail="You already have access to this profile")
        inviter_id = membership.get("invited_by_user_id")
        if inviter_id and not _can_manage(conn, {"id": inviter_id}, membership["profile_id"]):
            raise HTTPException(status_code=400, detail="Invite is no longer pending")
        store.update_membership(
            conn,
            membership["id"],
            {"user_id": user["id"], "status": "ACTIVE", "accepted_at": store._now()},
        )
        profile = store.get_profile(conn, membership["profile_id"])
        if not profile:
            raise HTTPException(status_code=404, detail="Profile not found")
        return _profile_view(profile, membership["role"])

    return store.with_connection(work)


def revoke_member(user: Dict[str, Any], profile_id: str, membership_id: str) -> None:
    def work(conn):
        _require_manager(conn, user, profile_id)
        membership = store.get_membership(conn, membership_id)
        if not membership or membership.get("profile_id") != profile_id:
            raise HTTPException(status_code=404, detail="Member not found")
        if membership.get("role") == "OWNER":
            raise HTTPException(status_code=400, detail="The profile owner cannot be removed")
        if membership.get("status") not in ("PENDING", "ACTIVE"):
            raise HTTPException(status_code=400, detail="That membership is already revoked")
        store.update_membership(conn, membership_id, {"status": "REVOKED", "revoked_at": store._now()})
        member_user_id = membership.get("user_id")
        if member_user_id and not store.list_active_memberships(conn, profile_id, member_user_id):
            revoked_at = store._now()
            for link in store.list_active_share_links_for_creator(conn, profile_id, member_user_id):
                store.update_share_link(conn, link["id"], {"revoked_at": revoked_at})
            for pending in store.list_pending_invites_by_inviter(conn, profile_id, member_user_id):
                store.update_membership(
                    conn,
                    pending["id"],
                    {"status": "REVOKED", "revoked_at": revoked_at, "invite_token": None},
                )

    store.with_connection(work)


def medication_board(user: Dict[str, Any], profile_id: str) -> Dict[str, Any]:
    def work(conn):
        _require_access(conn, user, profile_id)
        return {
            "medications": [_medication_view(row) for row in store.list_medications(conn, profile_id)],
            "flags": [_flag_view(row) for row in store.list_flags(conn, profile_id, "OPEN")],
            "documents": [_document_view(row) for row in store.list_documents(conn, profile_id)],
            "disclaimer": LIST_DISCLAIMER,
        }

    return store.with_connection(work)


def add_medication(user: Dict[str, Any], profile_id: str, request: Dict[str, Any]) -> Dict[str, Any]:
    name = _required(request.get("name"), "name")

    def work(conn):
        _require_access(conn, user, profile_id)
        medication = store.insert_medication(
            conn,
            {
                "profile_id": profile_id,
                "name": name,
                "normalized_name": normalize(name),
                "dosage": _blank_to_none(request.get("dosage")),
                "timing": _blank_to_none(request.get("timing")),
                "prescriber": _blank_to_none(request.get("prescriber")),
                "source": "MANUAL",
                "status": "ACTIVE",
                "review_status": "CONFIRMED",
                "notes": _blank_to_none(request.get("notes")),
                "created_by_user_id": user["id"],
            },
        )
        _refresh_flags(conn, profile_id)
        return _medication_view(medication)

    return store.with_connection(work)


def update_medication(user: Dict[str, Any], profile_id: str, medication_id: str, request: Dict[str, Any]) -> Dict[str, Any]:
    def work(conn):
        _require_access(conn, user, profile_id)
        medication = _require_medication(conn, profile_id, medication_id)
        fields: Dict[str, Any] = {}
        if request.get("name") is not None:
            fields["name"] = _required(request.get("name"), "name")
            fields["normalized_name"] = normalize(fields["name"])
        if "dosage" in request:
            fields["dosage"] = _blank_to_none(request.get("dosage"))
        if "timing" in request:
            fields["timing"] = _blank_to_none(request.get("timing"))
        if "prescriber" in request:
            fields["prescriber"] = _blank_to_none(request.get("prescriber"))
        if "notes" in request:
            fields["notes"] = _blank_to_none(request.get("notes"))
        if request.get("status") is not None:
            fields["status"] = str(request.get("status")).upper()
        updated = store.update_medication(conn, medication["id"], fields) if fields else medication
        _refresh_flags(conn, profile_id)
        return _medication_view(updated)

    return store.with_connection(work)


def confirm_medication(user: Dict[str, Any], profile_id: str, medication_id: str) -> Dict[str, Any]:
    def work(conn):
        _require_access(conn, user, profile_id)
        medication = _require_medication(conn, profile_id, medication_id)
        updated = store.update_medication(conn, medication["id"], {"review_status": "CONFIRMED"})
        return _medication_view(updated)

    return store.with_connection(work)


def upload_document(
    user: Dict[str, Any],
    profile_id: str,
    filename: Optional[str],
    content_type: Optional[str],
    data: bytes,
    supplied_text: Optional[str],
) -> Dict[str, Any]:
    _enforce_upload_rate(str(user.get("id") or ""))
    if not data:
        raise HTTPException(status_code=400, detail="A document or photo is required")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File is larger than 8 MB.")
    if supplied_text and len(supplied_text) > MAX_EXTRACTED_TEXT_CHARS:
        raise HTTPException(status_code=413, detail="Pasted document text is too large.")
    if not _upload_allowed(filename, content_type):
        raise HTTPException(status_code=400, detail="Upload a PDF, text, CSV, or photo.")

    def work(conn):
        _require_access(conn, user, profile_id)
        extracted = (supplied_text or "").strip()
        if not extracted:
            extracted = extract_text(data, content_type, filename)
        stored = _store_file(profile_id, filename, data)
        parsed = parse(extracted)
        parse_note = (
            f"Added {len(parsed)} list entries for caregiver review."
            if parsed
            else "No medication lines were found. Paste the lines from the document or photo, then upload again or add them by hand."
        )
        document = store.insert_document(
            conn,
            {
                "profile_id": profile_id,
                "uploaded_by_user_id": user["id"],
                "original_filename": filename or "upload",
                "content_type": content_type,
                "storage_path": stored,
                "extracted_text": extracted,
                "parse_note": parse_note,
            },
        )
        added = []
        for item in parsed:
            medication = store.insert_medication(
                conn,
                {
                    "profile_id": profile_id,
                    "name": item["name"],
                    "normalized_name": normalize(item["name"]),
                    "dosage": item.get("dosage"),
                    "timing": item.get("timing"),
                    "prescriber": item.get("prescriber"),
                    "source": "DOCUMENT",
                    "source_document_id": document["id"],
                    "status": "ACTIVE",
                    "review_status": "NEEDS_REVIEW",
                    "created_by_user_id": user["id"],
                },
            )
            added.append(_medication_view(medication))
        _refresh_flags(conn, profile_id)
        result = _document_view(document)
        result["addedMedications"] = added
        result["flags"] = [_flag_view(row) for row in store.list_flags(conn, profile_id, "OPEN")]
        return result

    return store.with_connection(work)


def resolve_flag(user: Dict[str, Any], profile_id: str, flag_id: str, request: Dict[str, Any]) -> Dict[str, Any]:
    action = _required(request.get("action"), "action").upper()

    def work(conn):
        _require_access(conn, user, profile_id)
        flag = store.get_flag(conn, flag_id)
        if not flag or flag.get("profile_id") != profile_id or flag.get("status") != "OPEN":
            raise HTTPException(status_code=400, detail="Flag is not open on this profile")
        if action == "DISMISS":
            updated = store.update_flag(
                conn,
                flag_id,
                {
                    "status": "DISMISSED",
                    "resolution_note": "Caregiver dismissed this list comparison.",
                    "resolved_by_user_id": user["id"],
                    "resolved_at": store._now(),
                },
            )
        else:
            keep_id = _required(request.get("keepMedicationId"), "keepMedicationId")
            if keep_id not in (flag["left_medication_id"], flag["right_medication_id"]):
                raise HTTPException(status_code=400, detail="keepMedicationId must be one of the flagged entries")
            other_id = flag["right_medication_id"] if keep_id == flag["left_medication_id"] else flag["left_medication_id"]
            keep = _require_medication(conn, profile_id, keep_id)
            other = _require_medication(conn, profile_id, other_id)
            if keep.get("status") != "ACTIVE" or other.get("status") != "ACTIVE":
                raise HTTPException(status_code=400, detail="Both flagged entries must still be active")
            expected = FLAG_ACTIONS.get(str(flag.get("kind") or "").upper())
            if action != expected:
                raise HTTPException(status_code=400, detail="That resolution does not match this list comparison")
            store.update_medication(conn, keep["id"], {"review_status": "CONFIRMED", "status": "ACTIVE"})
            if action == "CONFIRM_SAME":
                store.update_medication(conn, other["id"], {"status": "STOPPED", "review_status": "CONFIRMED"})
                note = "Caregiver confirmed these entries are the same medication."
            elif action in ("CONFIRM_DOSE_CHANGE", "CONFIRM_REPLACEMENT"):
                store.update_medication(
                    conn,
                    other["id"],
                    {"status": "REPLACED", "replaced_by_id": keep["id"], "review_status": "CONFIRMED"},
                )
                note = "Caregiver confirmed the kept entry and marked the other as replaced."
            else:
                raise HTTPException(status_code=400, detail="Unknown resolution action")
            updated = store.update_flag(
                conn,
                flag_id,
                {
                    "status": "CONFIRMED",
                    "resolution_note": note,
                    "resolved_by_user_id": user["id"],
                    "resolved_at": store._now(),
                },
            )
        _refresh_flags(conn, profile_id)
        return _flag_view(updated)

    return store.with_connection(work)


def list_visits(user: Dict[str, Any], profile_id: str) -> List[Dict[str, Any]]:
    def work(conn):
        _require_access(conn, user, profile_id)
        return [_visit_view(row) for row in store.list_visits(conn, profile_id)]

    return store.with_connection(work)


def save_visit(user: Dict[str, Any], profile_id: str, visit_id: Optional[str], request: Dict[str, Any]) -> Dict[str, Any]:
    title = _required(request.get("title"), "title")
    scheduled_at = _parse_datetime(_required(request.get("scheduledAt"), "scheduledAt"))
    duration = request.get("durationMinutes")
    duration_minutes = None
    if duration not in (None, ""):
        try:
            duration_minutes = int(duration)
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="durationMinutes must be a number")

    def work(conn):
        _require_access(conn, user, profile_id)
        payload = {
            "title": title,
            "provider_name": _blank_to_none(request.get("providerName")),
            "location": _blank_to_none(request.get("location")),
            "scheduled_at": scheduled_at,
            "duration_minutes": duration_minutes,
            "reason": _blank_to_none(request.get("reason")),
            "questions_to_ask": _blank_to_none(request.get("questionsToAsk")),
            "notes": _blank_to_none(request.get("notes")),
            "status": str(request.get("status") or "SCHEDULED"),
        }
        if visit_id:
            visit = store.get_visit(conn, visit_id)
            if not visit or visit.get("profile_id") != profile_id:
                raise HTTPException(status_code=404, detail="Visit not found")
            return _visit_view(store.update_visit(conn, visit_id, payload))
        payload["profile_id"] = profile_id
        payload["created_by_user_id"] = user["id"]
        return _visit_view(store.insert_visit(conn, payload))

    return store.with_connection(work)


def generate_visit_prep(user: Dict[str, Any], profile_id: str, visit_id: Optional[str]) -> Dict[str, Any]:
    def work(conn):
        _require_access(conn, user, profile_id)
        profile = _require_profile(conn, profile_id)
        visit = None
        if visit_id:
            visit = store.get_visit(conn, visit_id)
            if not visit or visit.get("profile_id") != profile_id:
                raise HTTPException(status_code=404, detail="Visit not found")
        confirmed = [
            {
                "name": row.get("name"),
                "dosage": row.get("dosage"),
                "timing": row.get("timing"),
                "prescriber": row.get("prescriber"),
            }
            for row in store.list_active_medications(conn, profile_id)
            if row.get("review_status") == "CONFIRMED"
        ]
        waiting = sum(
            1
            for row in store.list_medications(conn, profile_id)
            if row.get("status") == "ACTIVE" and row.get("review_status") == "NEEDS_REVIEW"
        ) + len(store.list_flags(conn, profile_id, "OPEN"))
        visit_line = None
        if visit:
            visit_line = {
                "title": visit.get("title"),
                "providerName": visit.get("provider_name"),
                "location": visit.get("location"),
                "scheduledAt": visit.get("scheduled_at"),
                "reason": visit.get("reason"),
                "questionsToAsk": visit.get("questions_to_ask"),
            }
        draft = compose(profile.get("display_name"), datetime.now(timezone.utc), visit_line, confirmed, waiting)
        saved = store.insert_update(
            conn,
            {
                "profile_id": profile_id,
                "visit_id": visit_id,
                "title": draft["title"],
                "body": draft["body"],
                "created_by_user_id": user["id"],
            },
        )
        return _update_view(saved)

    return store.with_connection(work)


def list_updates(user: Dict[str, Any], profile_id: str) -> List[Dict[str, Any]]:
    def work(conn):
        _require_access(conn, user, profile_id)
        return [_update_view(row) for row in store.list_updates(conn, profile_id)]

    return store.with_connection(work)


def create_share_link(user: Dict[str, Any], profile_id: str, update_id: str) -> Dict[str, Any]:
    def work(conn):
        _require_manager(conn, user, profile_id)
        update = _require_update(conn, profile_id, update_id)
        link = store.insert_share_link(
            conn,
            {
                "profile_id": profile_id,
                "update_id": update["id"],
                "token": _new_token(),
                "created_by_user_id": user["id"],
            },
        )
        return _share_view(link)

    return store.with_connection(work)


def list_share_links(user: Dict[str, Any], profile_id: str, update_id: str) -> List[Dict[str, Any]]:
    def work(conn):
        _require_manager(conn, user, profile_id)
        _require_update(conn, profile_id, update_id)
        return [_share_view(row) for row in store.list_share_links_for_update(conn, update_id)]

    return store.with_connection(work)


def revoke_share_link(user: Dict[str, Any], profile_id: str, link_id: str) -> Dict[str, Any]:
    def work(conn):
        _require_manager(conn, user, profile_id)
        link = store.get_share_link(conn, link_id)
        if not link or link.get("profile_id") != profile_id:
            raise HTTPException(status_code=404, detail="Share link not found")
        return _share_view(store.update_share_link(conn, link_id, {"revoked_at": store._now()}))

    return store.with_connection(work)


def public_update(token: str) -> Dict[str, Any]:
    def work(conn):
        link = _require_active_link(conn, token)
        update = store.get_update(conn, link["update_id"])
        if not update:
            raise HTTPException(status_code=404, detail="Update not found")
        profile = _require_profile(conn, update["profile_id"])
        return {
            "title": update.get("title"),
            "body": update.get("body"),
            "profileName": profile.get("display_name"),
            "createdAt": update.get("created_at"),
            "disclaimer": UPDATE_DISCLAIMER,
        }

    return store.with_connection(work)


def public_pdf(token: str) -> bytes:
    update = public_update(token)
    return render_pdf(str(update.get("title") or ""), str(update.get("body") or ""))


def _ensure_self_profile(conn, user: Dict[str, Any]) -> None:
    store.lock_user(conn, user["id"])
    existing = store.find_self_profile(conn, user["id"])
    if existing:
        if not existing.get("self_owner_id"):
            store._execute(conn, "UPDATE care_profiles SET self_owner_id = ? WHERE id = ?", (user["id"], existing["id"]))
        return
    record = get_user_record(user["id"]) or user
    display_name = (record.get("name") or user.get("name") or "You").strip() or "You"
    try:
        profile = store.insert_profile(
            conn,
            {
                "owner_user_id": user["id"],
                "self_owner_id": user["id"],
                "kind": "SELF",
                "display_name": display_name,
                "relationship": "Self",
            },
        )
    except Exception as exc:
        err = str(exc).lower()
        if "unique" in err or "duplicate" in err:
            return
        raise
    store.insert_membership(
        conn,
        {
            "profile_id": profile["id"],
            "user_id": user["id"],
            "invite_email": user.get("email") or record.get("email"),
            "role": "OWNER",
            "status": "ACTIVE",
            "accepted_at": store._now(),
        },
    )


def _refresh_flags(conn, profile_id: str) -> None:
    medications = store.list_active_medications(conn, profile_id)
    found = find_flags(medications)
    for open_flag in store.list_flags(conn, profile_id, "OPEN"):
        still_present = any(
            item["kind"] == open_flag["kind"]
            and item["leftMedicationId"] == open_flag["left_medication_id"]
            and item["rightMedicationId"] == open_flag["right_medication_id"]
            for item in found
        )
        if not still_present:
            store.update_flag(
                conn,
                open_flag["id"],
                {
                    "status": "CLOSED",
                    "resolution_note": "The compared entries no longer match this review.",
                    "resolved_at": store._now(),
                },
            )
    for item in found:
        if store.flag_exists(
            conn,
            profile_id,
            item["kind"],
            item["leftMedicationId"],
            item["rightMedicationId"],
            ("OPEN", "DISMISSED", "CONFIRMED"),
        ):
            continue
        store.insert_flag(
            conn,
            {
                "profile_id": profile_id,
                "kind": item["kind"],
                "left_medication_id": item["leftMedicationId"],
                "right_medication_id": item["rightMedicationId"],
                "summary": item["summary"],
                "status": "OPEN",
            },
        )


def _store_file(profile_id: str, filename: Optional[str], data: bytes) -> str:
    upload_root = os.environ.get("CAREGIVER_UPLOAD_DIR") or os.path.join("uploads", "caregiver")
    directory = Path(upload_root) / str(profile_id)
    directory.mkdir(parents=True, exist_ok=True)
    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", filename or "upload")
    target = directory / f"{int(datetime.now(timezone.utc).timestamp() * 1000)}-{safe_name}"
    target.write_bytes(data)
    return str(target)


def _enforce_upload_rate(user_id: str) -> None:
    if not user_id:
        raise HTTPException(status_code=401, detail="Authentication required")
    now = time.time()
    recent = [stamp for stamp in _upload_hits.get(user_id, []) if now - stamp < UPLOAD_RATE_WINDOW_SECONDS]
    if len(recent) >= UPLOAD_RATE_LIMIT:
        raise HTTPException(status_code=429, detail="Too many document uploads. Try again in a minute.")
    recent.append(now)
    _upload_hits[user_id] = recent


def _upload_allowed(filename: Optional[str], content_type: Optional[str]) -> bool:
    content = (content_type or "").split(";")[0].strip().lower()
    name = (filename or "").strip().lower()
    if content in ALLOWED_UPLOAD_TYPES or content.startswith("image/"):
        return True
    return any(name.endswith(ext) for ext in ALLOWED_UPLOAD_EXTENSIONS)


def _require_access(conn, user: Dict[str, Any], profile_id: str) -> None:
    profile = _require_profile(conn, profile_id)
    allowed = bool(store.list_active_memberships(conn, profile_id, user["id"])) or profile.get("owner_user_id") == user["id"]
    if not allowed:
        raise HTTPException(status_code=403, detail="You do not have access to this profile")


def _require_manager(conn, user: Dict[str, Any], profile_id: str) -> None:
    _require_access(conn, user, profile_id)
    if not _can_manage(conn, user, profile_id):
        raise HTTPException(status_code=403, detail="Only an owner or caregiver can manage helpers")


def _can_manage(conn, user: Dict[str, Any], profile_id: str) -> bool:
    roles = [row.get("role") for row in store.list_active_memberships(conn, profile_id, user["id"])]
    role = None
    for item in roles:
        role = _stronger_role(role, item)
    if role is None:
        profile = store.get_profile(conn, profile_id)
        if profile and profile.get("owner_user_id") == user["id"]:
            role = "OWNER"
    return role in ("OWNER", "CAREGIVER")


def _stronger_role(left: Optional[str], right: Optional[str]) -> str:
    left_rank = ROLE_RANK.get(left or "", 0)
    right_rank = ROLE_RANK.get(right or "", 0)
    if right_rank > left_rank:
        return right or "HELPER"
    return left or right or "HELPER"


def _require_profile(conn, profile_id: str) -> Dict[str, Any]:
    profile = store.get_profile(conn, profile_id)
    if not profile:
        raise HTTPException(status_code=404, detail="Profile not found")
    return profile


def _require_medication(conn, profile_id: str, medication_id: str) -> Dict[str, Any]:
    medication = store.get_medication(conn, medication_id)
    if not medication or medication.get("profile_id") != profile_id:
        raise HTTPException(status_code=404, detail="Medication not found")
    return medication


def _require_update(conn, profile_id: str, update_id: str) -> Dict[str, Any]:
    update = store.get_update(conn, update_id)
    if not update or update.get("profile_id") != profile_id:
        raise HTTPException(status_code=404, detail="Update not found")
    return update


def _require_active_link(conn, token: str) -> Dict[str, Any]:
    link = store.get_share_link_by_token(conn, token)
    if not store.share_link_is_active(link):
        raise HTTPException(status_code=404, detail="This family update link is not available")
    return link


def _purge_caregiver_data(conn, user_id: str) -> Dict[str, Any]:
    counts = {
        "caregiver_profiles": 0,
        "caregiver_memberships": 0,
        "caregiver_share_links": 0,
    }
    owned_ids = {row["id"] for row in store.list_owned_profiles(conn, user_id)}
    self_profile = store.find_self_profile(conn, user_id)
    if self_profile:
        owned_ids.add(self_profile["id"])
    file_paths: List[str] = []
    for profile_id in owned_ids:
        file_paths.extend(store.delete_profile_cascade(conn, profile_id))
        counts["caregiver_profiles"] += 1
    revoked_at = store._now()
    record = get_user_record(user_id)
    email = str((record or {}).get("email") or "")
    email_verified = bool((record or {}).get("emailVerified"))
    # Pending invites are stored by email. Revoke them only when this account
    # has verified that mailbox; otherwise an unverified registrant could
    # cancel invites meant for the real owner of the address.
    if email and email_verified:
        for invite in store.list_pending_invites_for_email(conn, email):
            if invite.get("profile_id") in owned_ids:
                continue
            store.update_membership(
                conn,
                invite["id"],
                {"status": "REVOKED", "revoked_at": revoked_at, "invite_token": None},
            )
            counts["caregiver_memberships"] += 1
    for membership in store.list_memberships_for_user(conn, user_id):
        if membership.get("profile_id") in owned_ids:
            continue
        status = membership.get("status")
        if status == "ACTIVE" or (status == "PENDING" and email_verified):
            store.update_membership(
                conn,
                membership["id"],
                {"status": "REVOKED", "revoked_at": revoked_at, "invite_token": None},
            )
            counts["caregiver_memberships"] += 1
        elif status == "PENDING":
            store.update_membership(conn, membership["id"], {"user_id": None})
        profile_id = membership.get("profile_id")
        if profile_id and not store.list_active_memberships(conn, profile_id, user_id):
            for link in store.list_active_share_links_for_creator(conn, profile_id, user_id):
                store.update_share_link(conn, link["id"], {"revoked_at": revoked_at})
                counts["caregiver_share_links"] += 1
            for pending in store.list_pending_invites_by_inviter(conn, profile_id, user_id):
                store.update_membership(
                    conn,
                    pending["id"],
                    {"status": "REVOKED", "revoked_at": revoked_at, "invite_token": None},
                )
    return {"counts": counts, "file_paths": file_paths}


def _unlink_caregiver_files(file_paths: List[str]) -> None:
    for path in file_paths:
        try:
            Path(path).unlink(missing_ok=True)
        except Exception:
            pass


def delete_user_caregiver_data(user_id: str) -> Dict[str, int]:
    result = store.with_connection(lambda conn: _purge_caregiver_data(conn, user_id))
    _unlink_caregiver_files(result.get("file_paths") or [])
    return result["counts"]


def delete_user_caregiver_data_and_account(user_id: str) -> Dict[str, Any]:
    """Remove caregiver rows and the user row in one transaction.

    Account deletion calls this last so a failed earlier step leaves profiles,
    memberships, and share links in place for a retry.
    """

    def work(conn):
        payload = _purge_caregiver_data(conn, user_id)
        cursor = store._execute(conn, "DELETE FROM users WHERE id = ?", (user_id,))
        if (cursor.rowcount or 0) <= 0:
            raise RuntimeError("Account row could not be deleted")
        payload["user_deleted"] = True
        return payload

    result = store.with_connection(work)
    _unlink_caregiver_files(result.get("file_paths") or [])
    return {"counts": result["counts"], "user_deleted": True}


def _require_verified_email(user: Dict[str, Any]) -> None:
    if not user or not is_email_verified(user.get("id")):
        raise HTTPException(status_code=403, detail="Verify your email before viewing or accepting family invites")


def _profile_view(profile: Dict[str, Any], role: str) -> Dict[str, Any]:
    return {
        "id": profile.get("id"),
        "kind": profile.get("kind"),
        "displayName": profile.get("display_name"),
        "relationship": profile.get("relationship"),
        "dateOfBirth": profile.get("date_of_birth"),
        "notes": profile.get("notes"),
        "role": role,
    }


def _membership_view(membership: Dict[str, Any], include_token: bool) -> Dict[str, Any]:
    pending = membership.get("status") == "PENDING"
    return {
        "id": membership.get("id"),
        "profileId": membership.get("profile_id"),
        "email": membership.get("invite_email"),
        "role": membership.get("role"),
        "status": membership.get("status"),
        "inviteToken": membership.get("invite_token") if pending and include_token else None,
        "acceptedAt": membership.get("accepted_at"),
    }


def _medication_view(medication: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": medication.get("id"),
        "name": medication.get("name"),
        "dosage": medication.get("dosage"),
        "timing": medication.get("timing"),
        "prescriber": medication.get("prescriber"),
        "source": medication.get("source"),
        "sourceDocumentId": medication.get("source_document_id"),
        "status": medication.get("status"),
        "reviewStatus": medication.get("review_status"),
        "replacedById": medication.get("replaced_by_id"),
        "notes": medication.get("notes"),
    }


def _flag_view(flag: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": flag.get("id"),
        "kind": flag.get("kind"),
        "leftMedicationId": flag.get("left_medication_id"),
        "rightMedicationId": flag.get("right_medication_id"),
        "summary": flag.get("summary"),
        "status": flag.get("status"),
        "resolutionNote": flag.get("resolution_note"),
    }


def _document_view(document: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": document.get("id"),
        "originalFilename": document.get("original_filename"),
        "contentType": document.get("content_type"),
        "parseNote": document.get("parse_note"),
        "createdAt": document.get("created_at"),
    }


def _visit_view(visit: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": visit.get("id"),
        "title": visit.get("title"),
        "providerName": visit.get("provider_name"),
        "location": visit.get("location"),
        "scheduledAt": visit.get("scheduled_at"),
        "durationMinutes": visit.get("duration_minutes"),
        "reason": visit.get("reason"),
        "questionsToAsk": visit.get("questions_to_ask"),
        "notes": visit.get("notes"),
        "status": visit.get("status"),
    }


def _update_view(update: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": update.get("id"),
        "visitId": update.get("visit_id"),
        "title": update.get("title"),
        "body": update.get("body"),
        "createdAt": update.get("created_at"),
        "disclaimer": UPDATE_DISCLAIMER,
    }


def _share_view(link: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": link.get("id"),
        "updateId": link.get("update_id"),
        "token": link.get("token"),
        "path": f"/family-update/{link.get('token')}",
        "expiresAt": link.get("expires_at"),
        "revokedAt": link.get("revoked_at"),
        "active": store.share_link_is_active(link),
    }


def _new_token() -> str:
    return secrets.token_hex(24)


def _required(value: Optional[str], field: str) -> str:
    if value is None or str(value).strip() == "":
        raise HTTPException(status_code=400, detail=f"{field} is required")
    return str(value).strip()


def _blank_to_none(value: Optional[str]) -> Optional[str]:
    if value is None or str(value).strip() == "":
        return None
    return str(value).strip()


def _parse_datetime(value: str) -> str:
    text = value.strip()
    try:
        datetime.fromisoformat(text.replace("Z", "+00:00"))
        return text
    except Exception:
        raise HTTPException(status_code=400, detail="scheduledAt must be an ISO local date-time")
