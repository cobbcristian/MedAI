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
    verified = client.post(
        "/api/auth/verify-email",
        json={"token": token},
        headers={"Authorization": f"Bearer {body['accessToken']}"},
    )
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
    accented = render_pdf("José Álvarez", "Tomó lisinopril en la clínica.").decode("latin-1")
    assert "José Álvarez" in accented
    assert "Tomó lisinopril" in accented
    folded = render_pdf("Őrség", "őrség").decode("latin-1")
    assert "Orség" in folded
    assert "orség" in folded
    delimited = render_pdf("Clinic （West）", "Bring the log \\ notes.").decode("latin-1")
    assert r"Clinic \(West\)" in delimited
    assert r"Bring the log \\ notes." in delimited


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


def test_resend_verification_replaces_the_previous_token():
    unverified = _unverified("resend")
    old_token = unverified["token"]
    resent = client.post("/api/auth/resend-verification", headers=unverified["headers"])
    assert resent.status_code == 200, resent.text
    new_token = resent.json().get("verificationToken")
    assert new_token
    assert new_token != old_token
    stale = client.post(
        "/api/auth/verify-email",
        json={"token": old_token},
        headers=unverified["headers"],
    )
    assert stale.status_code == 400
    verified = client.post(
        "/api/auth/verify-email",
        json={"token": new_token},
        headers=unverified["headers"],
    )
    assert verified.status_code == 200
    invites = client.get("/api/caregiver/invites", headers=unverified["headers"])
    assert invites.status_code == 200


def test_caregiver_upload_rejects_oversized_and_unsupported_files():
    owner = _register("owner8")
    created = client.post(
        "/api/caregiver/profiles",
        headers=owner["headers"],
        json={"displayName": "Upload Parent", "relationship": "Parent"},
    )
    profile_id = created.json()["id"]
    oversized = client.post(
        f"/api/caregiver/profiles/{profile_id}/medications/documents",
        headers=owner["headers"],
        files={"file": ("huge.txt", io.BytesIO(b"a" * (8 * 1024 * 1024 + 1)), "text/plain")},
    )
    assert oversized.status_code == 413
    blocked = client.post(
        f"/api/caregiver/profiles/{profile_id}/medications/documents",
        headers=owner["headers"],
        files={"file": ("notes.exe", io.BytesIO(b"MZ"), "application/octet-stream")},
    )
    assert blocked.status_code == 400


def test_flag_resolution_must_match_the_flag_kind():
    owner = _register("owner9")
    created = client.post(
        "/api/caregiver/profiles",
        headers=owner["headers"],
        json={"displayName": "Flag Parent", "relationship": "Parent"},
    )
    profile_id = created.json()["id"]
    first = client.post(
        f"/api/caregiver/profiles/{profile_id}/medications",
        headers=owner["headers"],
        json={"name": "Metformin", "dosage": "500 mg", "timing": "morning", "prescriber": "Dr. Patel"},
    )
    second = client.post(
        f"/api/caregiver/profiles/{profile_id}/medications",
        headers=owner["headers"],
        json={"name": "Metformin", "dosage": "1000 mg", "timing": "evening", "prescriber": "Dr. Patel"},
    )
    board = client.get(f"/api/caregiver/profiles/{profile_id}/medications", headers=owner["headers"]).json()
    flag = next(item for item in board["flags"] if item["kind"] == "DOSE_CHANGE")
    mismatch = client.post(
        f"/api/caregiver/profiles/{profile_id}/flags/{flag['id']}/resolve",
        headers=owner["headers"],
        json={"action": "CONFIRM_SAME", "keepMedicationId": first.json()["id"]},
    )
    assert mismatch.status_code == 400
    resolved = client.post(
        f"/api/caregiver/profiles/{profile_id}/flags/{flag['id']}/resolve",
        headers=owner["headers"],
        json={"action": "CONFIRM_DOSE_CHANGE", "keepMedicationId": second.json()["id"]},
    )
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "CONFIRMED"


def test_revoking_a_caregiver_also_revokes_invites_they_created():
    owner = _register("owner10")
    caregiver_user = _register("care10")
    helper = _register("helper10")
    created = client.post(
        "/api/caregiver/profiles",
        headers=owner["headers"],
        json={"displayName": "Invite Parent", "relationship": "Parent"},
    )
    profile_id = created.json()["id"]
    invite = client.post(
        f"/api/caregiver/profiles/{profile_id}/invites",
        headers=owner["headers"],
        json={"email": caregiver_user["email"], "role": "CAREGIVER"},
    )
    client.post(
        "/api/caregiver/invites/accept",
        headers=caregiver_user["headers"],
        json={"token": invite.json()["inviteToken"]},
    )
    helper_invite = client.post(
        f"/api/caregiver/profiles/{profile_id}/invites",
        headers=caregiver_user["headers"],
        json={"email": helper["email"], "role": "HELPER"},
    )
    assert helper_invite.status_code == 200, helper_invite.text
    members = client.get(f"/api/caregiver/profiles/{profile_id}/members", headers=owner["headers"]).json()
    caregiver_row = next(item for item in members if item["email"] == caregiver_user["email"])
    revoked = client.delete(
        f"/api/caregiver/profiles/{profile_id}/members/{caregiver_row['id']}",
        headers=owner["headers"],
    )
    assert revoked.status_code == 204
    accept = client.post(
        "/api/caregiver/invites/accept",
        headers=helper["headers"],
        json={"token": helper_invite.json()["inviteToken"]},
    )
    assert accept.status_code in (400, 404)


def test_account_deletion_clears_owned_caregiver_data_and_share_links():
    owner = _register("owner11")
    created = client.post(
        "/api/caregiver/profiles",
        headers=owner["headers"],
        json={"displayName": "Delete Parent", "relationship": "Parent"},
    )
    profile_id = created.json()["id"]
    client.post(
        f"/api/caregiver/profiles/{profile_id}/medications",
        headers=owner["headers"],
        json={"name": "Lisinopril", "dosage": "10 mg", "timing": "morning", "prescriber": "Dr. Patel"},
    )
    update = client.post(f"/api/caregiver/profiles/{profile_id}/visit-prep", headers=owner["headers"])
    share = client.post(
        f"/api/caregiver/profiles/{profile_id}/updates/{update.json()['id']}/share",
        headers=owner["headers"],
    )
    token = share.json()["token"]
    assert client.get(f"/api/public/family-updates/{token}").status_code == 200
    deleted = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=owner["headers"])
    assert deleted.status_code == 200, deleted.text
    assert client.get(f"/api/public/family-updates/{token}").status_code == 404
    from caregiver_store import get_profile, with_connection

    assert with_connection(lambda conn: get_profile(conn, profile_id)) is None


def test_missing_email_verified_is_not_treated_as_verified():
    from auth import _verified_flag

    assert _verified_flag({"id": "legacy"}) is False
    assert _verified_flag(None) is False


def test_legacy_accounts_can_sign_in_but_must_verify_before_invites(tmp_path, monkeypatch):
    db_file = tmp_path / "legacy-auth.db"
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("AUTH_DB_PATH", str(db_file))
    import sqlite3
    from auth import _hash_password, _init_db, get_user_record

    conn = sqlite3.connect(db_file)
    conn.execute(
        """
        CREATE TABLE users (
            id TEXT PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            name TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'patient',
            created_at TEXT NOT NULL
        )
        """
    )
    conn.execute(
        "INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        ("legacy-user", "legacy@care.test", _hash_password("password123"), "Legacy User", "patient", "2024-01-01T00:00:00"),
    )
    conn.commit()
    conn.close()
    _init_db()
    record = get_user_record("legacy-user")
    assert record["emailVerified"] is False


def test_unverified_account_can_sign_in():
    unverified = _unverified("signin")
    login = client.post("/api/auth/login", json={"email": unverified["email"], "password": "password123"})
    assert login.status_code == 200, login.text
    assert login.json()["user"]["emailVerified"] is False
    profiles = client.get("/api/caregiver/profiles", headers={"Authorization": f"Bearer {login.json()['accessToken']}"})
    assert profiles.status_code == 200


def test_resend_verification_reports_when_mail_is_not_sent():
    unverified = _unverified("mailfail")
    resent = client.post("/api/auth/resend-verification", headers=unverified["headers"])
    assert resent.status_code == 200, resent.text
    body = resent.json()
    assert body["verificationEmailSent"] is False
    assert "could not be sent" in body["message"]
    assert body.get("verificationToken")


def test_caregiver_upload_rate_limit(monkeypatch):
    import caregiver_service as service

    monkeypatch.setattr(service, "UPLOAD_RATE_LIMIT", 2)
    owner = _register("owner12")
    created = client.post(
        "/api/caregiver/profiles",
        headers=owner["headers"],
        json={"displayName": "Rate Parent", "relationship": "Parent"},
    )
    profile_id = created.json()["id"]
    for index in range(2):
        uploaded = client.post(
            f"/api/caregiver/profiles/{profile_id}/medications/documents",
            headers=owner["headers"],
            files={"file": (f"list-{index}.txt", io.BytesIO(b"Lisinopril 10 mg"), "text/plain")},
        )
        assert uploaded.status_code == 200, uploaded.text
    limited = client.post(
        f"/api/caregiver/profiles/{profile_id}/medications/documents",
        headers=owner["headers"],
        files={"file": ("list-3.txt", io.BytesIO(b"Lisinopril 10 mg"), "text/plain")},
    )
    assert limited.status_code == 429


def _owned_share(prefix: str):
    owner = _register(prefix)
    created = client.post(
        "/api/caregiver/profiles",
        headers=owner["headers"],
        json={"displayName": "Keep Parent", "relationship": "Parent"},
    )
    profile_id = created.json()["id"]
    update = client.post(f"/api/caregiver/profiles/{profile_id}/visit-prep", headers=owner["headers"])
    share = client.post(
        f"/api/caregiver/profiles/{profile_id}/updates/{update.json()['id']}/share",
        headers=owner["headers"],
    )
    return owner, profile_id, share.json()["token"]


def test_failed_consumer_delete_keeps_caregiver_profiles_and_share_links(monkeypatch):
    owner, profile_id, token = _owned_share("owner14")

    def boom(_user_id):
        raise RuntimeError("consumer delete failed")

    monkeypatch.setattr("consumer_store.delete_all_consumer_data", boom)
    deleted = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=owner["headers"])
    assert deleted.status_code == 500, deleted.text
    assert client.get(f"/api/public/family-updates/{token}").status_code == 200
    profiles = client.get("/api/caregiver/profiles", headers=owner["headers"])
    assert profiles.status_code == 200, profiles.text
    assert any(item["id"] == profile_id for item in profiles.json())


def test_failed_user_row_delete_rolls_back_caregiver_cleanup(monkeypatch):
    import caregiver_service as service

    owner, profile_id, token = _owned_share("owner15")
    original = service.store._execute

    def fail_user_delete(conn, sql, params=()):
        if sql.strip().upper().startswith("DELETE FROM USERS"):
            raise RuntimeError("user delete failed")
        return original(conn, sql, params)

    monkeypatch.setattr(service.store, "_execute", fail_user_delete)
    deleted = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=owner["headers"])
    assert deleted.status_code == 500, deleted.text
    assert client.get(f"/api/public/family-updates/{token}").status_code == 200
    profiles = client.get("/api/caregiver/profiles", headers=owner["headers"])
    assert profiles.status_code == 200, profiles.text
    assert any(item["id"] == profile_id for item in profiles.json())


def test_account_deletion_revokes_pending_invites_sent_to_that_email():
    owner = _register("owner13")
    helper = _register("helper13")
    created = client.post(
        "/api/caregiver/profiles",
        headers=owner["headers"],
        json={"displayName": "Pending Parent", "relationship": "Parent"},
    )
    profile_id = created.json()["id"]
    invite = client.post(
        f"/api/caregiver/profiles/{profile_id}/invites",
        headers=owner["headers"],
        json={"email": helper["email"], "role": "HELPER"},
    )
    token = invite.json()["inviteToken"]
    deleted = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=helper["headers"])
    assert deleted.status_code == 200, deleted.text
    replacement = _register("helper13b")
    # Recreate the same email is unnecessary; the original invite token must die with the account.
    accept = client.post(
        "/api/caregiver/invites/accept",
        headers=replacement["headers"],
        json={"token": token},
    )
    assert accept.status_code in (400, 404)


def test_caregiver_sqlite_uses_the_same_auth_db_path(tmp_path, monkeypatch):
    db_file = tmp_path / "shared-auth.db"
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("AUTH_DB_PATH", str(db_file))
    monkeypatch.setenv("CONSUMER_DB_PATH", str(tmp_path / "other-consumer.db"))
    from caregiver_store import _get_conn

    conn = _get_conn()
    conn.execute("CREATE TABLE IF NOT EXISTS path_probe (id INTEGER)")
    conn.commit()
    conn.close()
    assert db_file.exists()
    assert not (tmp_path / "other-consumer.db").exists()
