"""Caregiver coordination: permissions, reconciliation, share links, profile switching."""
import io
import os
import sys
import uuid

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

os.environ.pop("DATABASE_URL", None)

from fastapi.testclient import TestClient

from main_simple import app
from services.caregiver.composer import compose
from services.caregiver.parser import extract_text, parse
from services.caregiver.pdf import render as render_pdf
from services.caregiver.reconciler import DOSE_CHANGE, POSSIBLE_DUPLICATE, POSSIBLE_REPLACEMENT, find_flags
from datetime import datetime

client = TestClient(app)


def _register(prefix: str):
    email = f"{prefix}-{uuid.uuid4().hex[:8]}@care.test"
    response = client.post(
        "/api/auth/register",
        json={"email": email, "password": "password123", "name": prefix.title()},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    token = body.get("verificationToken")
    assert token, "test env should return a verification token"
    verified = client.post("/api/auth/verify-email", json={"token": token})
    assert verified.status_code == 200, verified.text
    return {
        "email": email,
        "headers": {"Authorization": f"Bearer {body['accessToken']}"},
        "user": body["user"],
        "accessToken": body["accessToken"],
    }


def _unverified(prefix: str):
    email = f"{prefix}-{uuid.uuid4().hex[:8]}@care.test"
    response = client.post(
        "/api/auth/register",
        json={"email": email, "password": "password123", "name": prefix.title()},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    return {
        "email": email,
        "headers": {"Authorization": f"Bearer {body['accessToken']}"},
        "token": body.get("verificationToken"),
    }


def test_reconciler_flags_duplicates_dose_changes_and_replacements():
    duplicate = find_flags(
        [
            {"id": "1", "name": "Lisinopril", "dosage": "10 mg", "status": "ACTIVE"},
            {"id": "2", "name": "Lisinopril tablet", "dosage": "10mg", "status": "ACTIVE"},
        ]
    )
    assert len(duplicate) == 1
    assert duplicate[0]["kind"] == POSSIBLE_DUPLICATE
    assert "not medical advice" in duplicate[0]["summary"]

    dose = find_flags(
        [
            {"id": "1", "name": "Metformin", "dosage": "500 mg", "status": "ACTIVE"},
            {"id": "2", "name": "Metformin", "dosage": "1000 mg", "status": "ACTIVE"},
        ]
    )
    assert dose[0]["kind"] == DOSE_CHANGE

    replacement = find_flags(
        [
            {"id": "1", "name": "Atorvastatin", "dosage": "20 mg", "status": "ACTIVE"},
            {"id": "2", "name": "Atorvastatin calcium", "dosage": "20 mg", "status": "ACTIVE"},
        ]
    )
    assert replacement[0]["kind"] == POSSIBLE_REPLACEMENT

    ignored = find_flags(
        [
            {"id": "1", "name": "Lisinopril", "dosage": "10 mg", "status": "ACTIVE"},
            {"id": "2", "name": "Lisinopril", "dosage": "10 mg", "status": "STOPPED"},
        ]
    )
    assert ignored == []


def test_parser_reads_csv_text_and_pdf_without_inventing_photo_ocr():
    parsed = parse(
        "name,dosage,timing,prescriber\nLisinopril,10 mg,morning,Dr. Chen\nMetformin 500 mg twice daily Dr. Patel\n"
    )
    assert len(parsed) == 2
    assert parsed[0]["name"] == "Lisinopril"
    assert parsed[1]["name"] == "Metformin"
    pdf = b"%PDF-1.4\nBT (Lisinopril 10 mg morning) Tj (Metformin 500 mg twice daily) Tj ET\n"
    extracted = extract_text(pdf, "application/pdf", "discharge.pdf")
    names = [item["name"] for item in parse(extracted)]
    assert "Lisinopril" in names
    photo = bytes([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x01])
    assert extract_text(photo, "image/png", "pharmacy.png") == ""


def test_family_update_and_pdf_have_no_ads_and_paginate():
    draft = compose(
        "Margaret Chen",
        datetime(2026, 12, 19, 9, 0),
        {
            "title": "Blood pressure follow-up",
            "providerName": "Dr. Patel",
            "location": "Riverside Clinic",
            "scheduledAt": "2027-01-06T10:00:00",
            "reason": "blood pressure follow-up",
            "questionsToAsk": "Should we bring the home log?",
        },
        [{"name": "Lisinopril", "dosage": "10 mg", "timing": "morning", "prescriber": "Dr. Patel"}],
        1,
    )
    body = draft["body"].lower()
    assert "family update for margaret chen" in body
    assert "not medical advice" in body
    assert "donat" not in body
    assert "advert" not in body
    long_body = "\n".join(f"Question {i}: keep this line on the printed update." for i in range(1, 61))
    pdf = render_pdf("Family update for Margaret Chen", long_body).decode("latin-1")
    assert pdf.startswith("%PDF-1.4")
    assert "/Count 2" in pdf
    assert "Question 60" in pdf
    assert "No advertising" in pdf


def test_caregiver_can_switch_profiles_reconcile_meds_and_share_a_revocable_update():
    owner = _register("owner")
    helper = _register("helper")

    profiles = client.get("/api/caregiver/profiles", headers=owner["headers"])
    assert profiles.status_code == 200
    assert any(item["kind"] == "SELF" for item in profiles.json())

    created = client.post(
        "/api/caregiver/profiles",
        headers=owner["headers"],
        json={"displayName": "Margaret Chen", "relationship": "Parent", "dateOfBirth": "1942-03-12"},
    )
    assert created.status_code == 200, created.text
    profile_id = created.json()["id"]

    added = client.post(
        f"/api/caregiver/profiles/{profile_id}/medications",
        headers=owner["headers"],
        json={"name": "Lisinopril", "dosage": "10 mg", "timing": "morning", "prescriber": "Dr. Patel"},
    )
    assert added.status_code == 200
    assert added.json()["reviewStatus"] == "CONFIRMED"

    upload = client.post(
        f"/api/caregiver/profiles/{profile_id}/medications/documents",
        headers=owner["headers"],
        files={"file": ("pharmacy-list.txt", io.BytesIO(b"Lisinopril 10 mg morning Dr. Patel"), "text/plain")},
        data={"extractedText": "Lisinopril 10 mg morning Dr. Patel"},
    )
    assert upload.status_code == 200, upload.text
    assert len(upload.json()["addedMedications"]) == 1

    board = client.get(f"/api/caregiver/profiles/{profile_id}/medications", headers=owner["headers"])
    assert board.status_code == 200
    assert len(board.json()["flags"]) >= 1
    assert "not medical advice" in board.json()["disclaimer"]
    flag_id = board.json()["flags"][0]["id"]

    dismissed = client.post(
        f"/api/caregiver/profiles/{profile_id}/flags/{flag_id}/resolve",
        headers=owner["headers"],
        json={"action": "DISMISS"},
    )
    assert dismissed.status_code == 200
    assert dismissed.json()["status"] == "DISMISSED"
    board_after = client.get(f"/api/caregiver/profiles/{profile_id}/medications", headers=owner["headers"])
    assert board_after.json()["flags"] == []
    client.post(
        f"/api/caregiver/profiles/{profile_id}/medications",
        headers=owner["headers"],
        json={"name": "Vitamin D", "dosage": "1000 IU", "timing": "morning", "prescriber": "Dr. Patel"},
    )
    board_still = client.get(f"/api/caregiver/profiles/{profile_id}/medications", headers=owner["headers"])
    assert board_still.json()["flags"] == []

    invite = client.post(
        f"/api/caregiver/profiles/{profile_id}/invites",
        headers=owner["headers"],
        json={"email": helper["email"], "role": "HELPER"},
    )
    assert invite.status_code == 200, invite.text
    invite_token = invite.json()["inviteToken"]

    pending = client.get("/api/caregiver/invites", headers=helper["headers"])
    assert pending.status_code == 200
    assert pending.json()[0]["profileName"] == "Margaret Chen"

    accepted = client.post("/api/caregiver/invites/accept", headers=helper["headers"], json={"token": invite_token})
    assert accepted.status_code == 200
    assert accepted.json()["role"] == "HELPER"

    helper_profiles = client.get("/api/caregiver/profiles", headers=helper["headers"])
    assert any(item["id"] == profile_id for item in helper_profiles.json())

    visit = client.post(
        f"/api/caregiver/profiles/{profile_id}/visits",
        headers=owner["headers"],
        json={
            "title": "Cardiology follow-up",
            "providerName": "Dr. Shah",
            "location": "North clinic",
            "scheduledAt": "2026-12-22T09:30:00",
            "reason": "Blood pressure check",
            "questionsToAsk": "Should the morning dose stay the same?",
        },
    )
    assert visit.status_code == 200, visit.text
    update = client.post(
        f"/api/caregiver/profiles/{profile_id}/visit-prep",
        headers=owner["headers"],
        params={"visitId": visit.json()["id"]},
    )
    assert update.status_code == 200
    assert "Family update for Margaret Chen" in update.json()["body"]
    update_id = update.json()["id"]
    helper_updates = client.get(f"/api/caregiver/profiles/{profile_id}/updates", headers=helper["headers"])
    assert helper_updates.status_code == 200
    assert any(item["id"] == update_id for item in helper_updates.json())

    helper_share = client.post(
        f"/api/caregiver/profiles/{profile_id}/updates/{update_id}/share",
        headers=helper["headers"],
    )
    assert helper_share.status_code == 403
    helper_list = client.get(
        f"/api/caregiver/profiles/{profile_id}/updates/{update_id}/share",
        headers=helper["headers"],
    )
    assert helper_list.status_code == 403

    share = client.post(
        f"/api/caregiver/profiles/{profile_id}/updates/{update_id}/share",
        headers=owner["headers"],
    )
    assert share.status_code == 200
    token = share.json()["token"]
    public = client.get(f"/api/public/family-updates/{token}")
    assert public.status_code == 200
    assert public.json()["title"] == "Family update for Margaret Chen"
    pdf = client.get(f"/api/public/family-updates/{token}/pdf")
    assert pdf.status_code == 200
    assert pdf.headers["content-type"].startswith("application/pdf")

    revoked = client.post(
        f"/api/caregiver/profiles/{profile_id}/share-links/{share.json()['id']}/revoke",
        headers=owner["headers"],
    )
    assert revoked.status_code == 200
    assert revoked.json()["active"] is False
    assert client.get(f"/api/public/family-updates/{token}").status_code == 404


def test_unverified_account_can_load_profiles_without_seeing_invites():
    owner = _register("owner2")
    created = client.post(
        "/api/caregiver/profiles",
        headers=owner["headers"],
        json={"displayName": "Parent Two", "relationship": "Parent"},
    )
    profile_id = created.json()["id"]
    unverified = _unverified("unverified")
    invite = client.post(
        f"/api/caregiver/profiles/{profile_id}/invites",
        headers=owner["headers"],
        json={"email": unverified["email"], "role": "HELPER"},
    )
    assert invite.status_code == 200
    profiles = client.get("/api/caregiver/profiles", headers=unverified["headers"])
    assert profiles.status_code == 200
    invites = client.get("/api/caregiver/invites", headers=unverified["headers"])
    assert invites.status_code == 200
    assert invites.json() == []
    accept = client.post(
        "/api/caregiver/invites/accept",
        headers=unverified["headers"],
        json={"token": invite.json()["inviteToken"]},
    )
    assert accept.status_code == 403


def test_invite_requires_matching_verified_email():
    owner = _register("owner3")
    helper = _register("helper3")
    stranger = _register("stranger3")
    created = client.post(
        "/api/caregiver/profiles",
        headers=owner["headers"],
        json={"displayName": "Match Parent", "relationship": "Parent"},
    )
    profile_id = created.json()["id"]
    invite = client.post(
        f"/api/caregiver/profiles/{profile_id}/invites",
        headers=owner["headers"],
        json={"email": helper["email"], "role": "CAREGIVER"},
    )
    mismatch = client.post(
        "/api/caregiver/invites/accept",
        headers=stranger["headers"],
        json={"token": invite.json()["inviteToken"]},
    )
    assert mismatch.status_code == 403


def test_helper_cannot_manage_share_links_and_revoke_drops_links_only_without_remaining_access():
    owner = _register("owner4")
    helper = _register("helper4")
    created = client.post(
        "/api/caregiver/profiles",
        headers=owner["headers"],
        json={"displayName": "Link Parent", "relationship": "Parent"},
    )
    profile_id = created.json()["id"]
    caregiver_invite = client.post(
        f"/api/caregiver/profiles/{profile_id}/invites",
        headers=owner["headers"],
        json={"email": helper["email"], "role": "CAREGIVER"},
    )
    client.post(
        "/api/caregiver/invites/accept",
        headers=helper["headers"],
        json={"token": caregiver_invite.json()["inviteToken"]},
    )
    update = client.post(f"/api/caregiver/profiles/{profile_id}/visit-prep", headers=helper["headers"])
    update_id = update.json()["id"]
    link = client.post(
        f"/api/caregiver/profiles/{profile_id}/updates/{update_id}/share",
        headers=helper["headers"],
    )
    assert link.status_code == 200
    token = link.json()["token"]
    members = client.get(f"/api/caregiver/profiles/{profile_id}/members", headers=owner["headers"]).json()
    caregiver_row = next(item for item in members if item["email"] == helper["email"] and item["role"] == "CAREGIVER")

    leftover = client.post(
        f"/api/caregiver/profiles/{profile_id}/invites",
        headers=owner["headers"],
        json={"email": helper["email"], "role": "HELPER"},
    )
    # Same email already has pending/active access, so a second invite is rejected.
    assert leftover.status_code == 400

    from caregiver_store import insert_membership, with_connection

    helper_user_id = helper["user"]["id"]

    def add_leftover(conn):
        return insert_membership(
            conn,
            {
                "profile_id": profile_id,
                "user_id": helper_user_id,
                "invite_email": helper["email"],
                "role": "HELPER",
                "status": "ACTIVE",
            },
        )

    leftover_row = with_connection(add_leftover)
    revoked_leftover = client.delete(
        f"/api/caregiver/profiles/{profile_id}/members/{leftover_row['id']}",
        headers=owner["headers"],
    )
    assert revoked_leftover.status_code == 204
    assert client.get(f"/api/public/family-updates/{token}").status_code == 200

    revoked = client.delete(
        f"/api/caregiver/profiles/{profile_id}/members/{caregiver_row['id']}",
        headers=owner["headers"],
    )
    assert revoked.status_code == 204
    assert client.get(f"/api/public/family-updates/{token}").status_code == 404

    again = client.delete(
        f"/api/caregiver/profiles/{profile_id}/members/{caregiver_row['id']}",
        headers=owner["headers"],
    )
    assert again.status_code == 400


def test_strongest_active_membership_is_used_for_manager_checks():
    owner = _register("owner5")
    helper = _register("helper5")
    created = client.post(
        "/api/caregiver/profiles",
        headers=owner["headers"],
        json={"displayName": "Shared Parent", "relationship": "Parent"},
    )
    profile_id = created.json()["id"]
    from caregiver_store import insert_membership, with_connection

    def add_roles(conn):
        insert_membership(
            conn,
            {
                "profile_id": profile_id,
                "user_id": helper["user"]["id"],
                "invite_email": helper["email"],
                "role": "HELPER",
                "status": "ACTIVE",
            },
        )
        insert_membership(
            conn,
            {
                "profile_id": profile_id,
                "user_id": helper["user"]["id"],
                "invite_email": helper["email"],
                "role": "CAREGIVER",
                "status": "ACTIVE",
            },
        )

    with_connection(add_roles)
    profiles = client.get("/api/caregiver/profiles", headers=helper["headers"]).json()
    match = next(item for item in profiles if item["id"] == profile_id)
    assert match["role"] == "CAREGIVER"
    invite = client.post(
        f"/api/caregiver/profiles/{profile_id}/invites",
        headers=helper["headers"],
        json={"email": f"sibling-{uuid.uuid4().hex[:6]}@care.test", "role": "HELPER"},
    )
    assert invite.status_code == 200


def test_outsider_cannot_read_another_profile():
    owner = _register("owner6")
    outsider = _register("outsider6")
    created = client.post(
        "/api/caregiver/profiles",
        headers=owner["headers"],
        json={"displayName": "Private Parent", "relationship": "Parent"},
    )
    profile_id = created.json()["id"]
    denied = client.get(f"/api/caregiver/profiles/{profile_id}/medications", headers=outsider["headers"])
    assert denied.status_code == 403
    public_missing = client.get("/api/public/family-updates/not-a-real-token")
    assert public_missing.status_code == 404
    assert "Private Parent" not in public_missing.text


def test_schema_init_is_idempotent():
    from caregiver_store import init_caregiver_schema

    init_caregiver_schema()
    init_caregiver_schema()
    owner = _register("owner7")
    profiles = client.get("/api/caregiver/profiles", headers=owner["headers"])
    assert profiles.status_code == 200
    self_profiles = [item for item in profiles.json() if item["kind"] == "SELF"]
    assert len(self_profiles) == 1
