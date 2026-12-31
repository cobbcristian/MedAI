"""Regression tests for the security review on feat/insurance-meds."""
import asyncio
import sqlite3
import uuid
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from async_rx_store import _execute, _fetchone, _get_conn, _new_id, _now, init_async_rx_schema
from auth import _hash_password, _init_db
from main_simple import app
from sqlite_paths import resolve_auth_db_path
from services.health_context import merge_health_context
from services.meds.answer import _tier_rank, products_for_coverage
from services.meds.refdata import coverage, parse_stored_plan_key
from services.openai_client import require_chat_completion
from services.records.junction import client_user_id, order_belongs_to
from services.records.smart import fetch_records
from services.records.token_crypto import decrypt_secret, encrypt_secret
from services.records.urls import UnsafeUrl, assert_safe_url
from services.records.http_json import request_json

client = TestClient(app)


def _login(email="patient@medai.com", password="demo123"):
    response = client.post("/api/auth/login", json={"email": email, "password": password})
    return response


def _headers():
    response = _login()
    assert response.status_code == 200, response.text
    body = response.json()
    return {"Authorization": f"Bearer {body['accessToken']}"}, body["user"]


def test_oauth_tokens_round_trip_and_legacy_plaintext_still_reads():
    sealed = encrypt_secret("secret-token")
    assert sealed.startswith("enc:v1:")
    assert "secret-token" not in sealed
    assert decrypt_secret(sealed) == "secret-token"
    assert decrypt_secret("legacy-plain") == "legacy-plain"


def test_private_and_metadata_urls_are_blocked_without_echoing_the_target():
    for url in (
        "http://fhir.epic.com/api",
        "https://127.0.0.1/fhir",
        "https://169.254.169.254/latest/meta-data",
        "https://localhost/fhir",
        "https://10.0.0.5/fhir",
        "https://user:pass@1.1.1.1/fhir",
    ):
        with pytest.raises(UnsafeUrl):
            assert_safe_url(url)
    assert_safe_url("https://1.1.1.1/fhir")
    status, payload = request_json("GET", "https://127.0.0.1/latest")
    assert status == 0
    assert payload["message"] == "Blocked URL."
    assert "127" not in payload["message"]


def test_fhir_patient_id_cannot_change_the_request_path():
    result = fetch_records("token", "abc/../../admin")
    assert result["ok"] is False
    assert result["status"] == 400


def test_junction_users_and_orders_stay_on_one_lab():
    assert client_user_id("user-1", "quest") == "user-1:quest"
    assert order_belongs_to({"lab": {"slug": "quest"}}, "quest") is True
    assert order_belongs_to({"lab": {"slug": "labcorp"}}, "quest") is False
    assert order_belongs_to({}, "quest") is True


def test_sparse_health_sync_does_not_erase_stored_metrics():
    merged = merge_health_context(
        {"metrics": [{"id": "HKQuantityTypeIdentifierStepCount", "latest": 8000, "unit": "count"}]},
        {"metrics": [{"id": "HKQuantityTypeIdentifierHeartRate", "latest": 72, "unit": "count/min"}]},
    )
    ids = {item["id"] for item in merged["metrics"]}
    assert "HKQuantityTypeIdentifierStepCount" in ids
    assert "HKQuantityTypeIdentifierHeartRate" in ids
    kept = merge_health_context(
        {"clinical": {"conditions": ["Hypertension"]}, "sleep": {"last_hours": 7}},
        {"clinical": {"conditions": []}, "sleep": None},
    )
    assert kept["clinical"]["conditions"] == ["Hypertension"]
    assert kept["sleep"]["last_hours"] == 7


def test_yearless_aca_key_does_not_crash_the_marketplace_fallback(monkeypatch):
    monkeypatch.setattr("services.meds.marketplace.enabled", lambda: True)

    async def unused(*_args, **_kwargs):
        raise AssertionError("marketplace should not be called without a plan year")

    monkeypatch.setattr("services.meds.marketplace.drugs_covered", unused)
    from services.meds.answer import _coverage_for

    result = asyncio.run(_coverage_for("aca:short", ["617310"], 30))
    assert result["data_available"] is False


def test_chat_fallback_does_not_use_the_client_sender(monkeypatch):
    headers, user = _headers()
    room = f"user_{user['id']}"

    def fail_store(*_args, **_kwargs):
        raise RuntimeError("chat store unavailable")

    monkeypatch.setattr("chat_store.add_message", fail_store)
    sent = client.post(
        f"/api/chat/{room}/send",
        json={"sender": "admin", "message": "hello"},
        headers=headers,
    )
    assert sent.status_code == 200, sent.text
    assert sent.json()["message"]["sender"] == "patient"


def test_malformed_plan_keys_do_not_crash_and_brand_queries_stay_on_brand_products():
    parsed = parse_stored_plan_key("partd:H1036-025")
    assert parsed["segment_id"] == "000"
    assert coverage("not-a-plan", ["617310"])["data_available"] is False
    assert coverage("partd:onlyone", ["617310"])["data_available"] is False
    assert coverage("aca:short", ["617310"])["data_available"] is False
    products = [
        {"rxcui": "brand", "tty": "SBD"},
        {"rxcui": "generic", "tty": "SCD"},
    ]
    chosen = products_for_coverage({"tty": "SBD"}, products)
    assert [item["rxcui"] for item in chosen] == ["brand"]
    assert _tier_rank("GENERIC") < _tier_rank("NON-PREFERRED-BRAND")
    assert _tier_rank("not-a-tier") == 50


def test_missing_openai_client_raises_a_clear_error():
    with pytest.raises(RuntimeError, match="OPENAI_API_KEY"):
        asyncio.run(require_chat_completion(None, model="gpt-4o-mini", messages=[]))


def test_production_cors_refuses_a_wildcard(monkeypatch):
    monkeypatch.setenv("MEDAI_ENV", "production")
    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    from main_simple import _cors_origins

    assert _cors_origins() == []
    monkeypatch.setenv("CORS_ORIGINS", "*")
    assert _cors_origins() == []
    monkeypatch.setenv("CORS_ORIGINS", "https://medai.example")
    assert _cors_origins() == ["https://medai.example"]


def test_login_lockout_after_repeated_failures():
    email = "lockout-security@example.com"
    for _ in range(8):
        failed = _login(email, "not-the-password")
        assert failed.status_code == 401
    locked = _login(email, "not-the-password")
    assert locked.status_code == 429


def test_patients_cannot_read_or_write_another_patients_insurance():
    headers, user = _headers()
    other = client.get("/api/insurance/info/patient/someone-else", headers=headers)
    assert other.status_code == 403
    created = client.post(
        "/api/insurance/info",
        json={"patient_id": "someone-else", "provider": "Aetna", "policy_number": "P-1"},
        headers=headers,
    )
    assert created.status_code == 200, created.text
    own = client.get(f"/api/insurance/info/patient/{user['id']}", headers=headers)
    assert own.status_code == 200
    assert own.json()["patient_id"] == str(user["id"])
    assert own.json()["provider"] == "Aetna"
    doctor = client.post("/api/auth/login", json={"email": "doctor@medai.com", "password": "demo123"})
    assert doctor.status_code == 200
    doctor_headers = {"Authorization": f"Bearer {doctor.json()['accessToken']}"}
    visible = client.get(f"/api/insurance/info/patient/{user['id']}", headers=doctor_headers)
    assert visible.status_code == 200
    mapping = client.post("/api/insurance/code-mappings", json={"code": "99213"}, headers=headers)
    assert mapping.status_code == 403


def test_chat_sender_follows_the_signed_in_role():
    headers, user = _headers()
    room = f"user_{user['id']}"
    sent = client.post(
        f"/api/chat/{room}/send",
        json={"sender": "admin", "message": "hello"},
        headers=headers,
    )
    assert sent.status_code == 200, sent.text
    assert sent.json()["message"]["sender"] == "patient"


def test_chat_socket_rejects_an_access_token_in_the_query_string():
    headers, user = _headers()
    ticket = client.post("/api/chat/ws-ticket", headers=headers)
    assert ticket.status_code == 200, ticket.text
    room = f"user_{user['id']}"
    with client.websocket_connect(f"/ws/chat/{room}?token=not-a-ticket") as socket:
        with pytest.raises(WebSocketDisconnect) as rejected:
            socket.receive_text()
    assert rejected.value.code == 1008
    with client.websocket_connect(f"/ws/chat/{room}?ticket={ticket.json()['ticket']}") as socket:
        replay = socket.receive_json()
        assert replay["sender"] == "patient"
        socket.send_json({"sender": "admin", "text": "ticket works"})


def test_scan_upload_rejects_files_over_8_mb():
    headers, _user = _headers()
    payload = b"a" * (8 * 1024 * 1024 + 1)
    response = client.post(
        "/analyze/scan",
        files={"file": ("scan.png", payload, "image/png")},
        headers=headers,
    )
    assert response.status_code == 413


def test_account_delete_stops_when_medication_records_cannot_be_removed(monkeypatch):
    email = f"delete-guard-{uuid.uuid4().hex[:8]}@example.com"
    registered = client.post(
        "/api/auth/register",
        json={"email": email, "password": "strongpassword123", "name": "Delete Guard"},
    )
    assert registered.status_code == 200, registered.text
    headers = {"Authorization": f"Bearer {registered.json()['accessToken']}"}

    def fail_delete(_user_id):
        raise RuntimeError("medication store unavailable")

    monkeypatch.setattr("services.meds.store.delete_all_for_user", fail_delete)
    deleted = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=headers)
    assert deleted.status_code == 500
    still = _login(email, "strongpassword123")
    assert still.status_code == 200


def _intake_payload(email):
    return {
        "email": email,
        "state": "FL",
        "category": "hair_loss",
        "medication_category": "finasteride",
        "florida_resident_confirmed": True,
        "consent_given": True,
        "medical_answers": {
            "duration": "2 years",
            "prior_treatment": "none",
            "scalp_condition": "none",
            "medical_history": "none",
            "current_medications": "none",
            "allergies": "none",
        },
    }


def _register(email, password="strongpassword123", name="Security User"):
    response = client.post(
        "/api/auth/register",
        json={"email": email, "password": password, "name": name},
    )
    assert response.status_code == 200, response.text
    return response.json()


def _verify(registration):
    token = registration.get("verificationToken")
    assert token, "test env should return a verification token"
    verified = client.post(
        "/api/auth/verify-email",
        json={"token": token},
        headers={"Authorization": f"Bearer {registration['accessToken']}"},
    )
    assert verified.status_code == 200, verified.text
    return verified.json()


def _insert_payment(intake_id, email):
    init_async_rx_schema()
    conn = _get_conn()
    try:
        payment_id = _new_id()
        now = _now()
        _execute(
            conn,
            """
            INSERT INTO async_rx_payments (
                id, intake_id, email, product_type, category, amount_cents, currency,
                status, stripe_checkout_session_id, stripe_payment_intent_id, stripe_charge_id,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payment_id,
                intake_id,
                email,
                "visit",
                "hair_loss",
                4900,
                "usd",
                "paid",
                f"cs_test_{payment_id}",
                None,
                None,
                now,
                now,
            ),
        )
        conn.commit()
        return payment_id
    finally:
        conn.close()


def _email_keyed_rows(email):
    conn = _get_conn()
    try:
        intake = _fetchone(conn, "SELECT id FROM async_rx_intakes WHERE lower(email) = ?", (email,))
        payment = _fetchone(conn, "SELECT id FROM async_rx_payments WHERE lower(email) = ?", (email,))
        code = _fetchone(conn, "SELECT id FROM async_rx_referral_codes WHERE lower(owner_email) = ?", (email,))
        return intake, payment, code
    finally:
        conn.close()


def test_unverified_account_cannot_delete_another_patients_email_keyed_records():
    victim_email = f"victim-{uuid.uuid4().hex[:8]}@example.com"
    submitted = client.post("/api/intake/submit", json=_intake_payload(victim_email))
    assert submitted.status_code == 200, submitted.text
    intake_id = submitted.json()["intake_id"]
    lookup_token = submitted.json()["lookup_token"]
    _insert_payment(intake_id, victim_email)

    attacker = _register(victim_email, name="Unverified Claim")
    assert attacker["user"]["emailVerified"] is False
    headers = {"Authorization": f"Bearer {attacker['accessToken']}"}

    created = client.post(
        "/api/journal/medications",
        json={"name": "attacker-only-med"},
        headers=headers,
    )
    assert created.status_code == 200, created.text

    deleted = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=headers)
    assert deleted.status_code == 200, deleted.text
    assert deleted.json()["deleted"] is True
    assert deleted.json()["removed"].get("async_rx_intakes", 0) == 0

    leftover_intake, leftover_payment, leftover_code = _email_keyed_rows(victim_email)
    assert leftover_intake is not None
    assert leftover_payment is not None
    assert leftover_code is not None
    confirm = client.get(f"/api/intake/confirm/{lookup_token}")
    assert confirm.status_code == 200, confirm.text
    assert confirm.json()["intake_id"] == intake_id
    assert client.post("/api/auth/login", json={"email": victim_email, "password": "strongpassword123"}).status_code == 401


def test_verified_account_deletion_removes_email_keyed_records():
    email = f"verified-delete-{uuid.uuid4().hex[:8]}@example.com"
    registered = _register(email)
    _verify(registered)
    headers = {"Authorization": f"Bearer {registered['accessToken']}"}
    submitted = client.post("/api/intake/submit", json=_intake_payload(email))
    assert submitted.status_code == 200, submitted.text
    _insert_payment(submitted.json()["intake_id"], email)

    deleted = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=headers)
    assert deleted.status_code == 200, deleted.text
    assert deleted.json()["removed"].get("async_rx_intakes", 0) >= 1
    leftover_intake, leftover_payment, leftover_code = _email_keyed_rows(email)
    assert leftover_intake is None
    assert leftover_payment is None
    assert leftover_code is None


def test_unverified_user_can_delete_account_and_user_id_linked_data():
    email = f"unverified-delete-{uuid.uuid4().hex[:8]}@example.com"
    registered = _register(email)
    headers = {"Authorization": f"Bearer {registered['accessToken']}"}
    created = client.post("/api/journal/medications", json={"name": "finasteride"}, headers=headers)
    assert created.status_code == 200, created.text

    deleted = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=headers)
    assert deleted.status_code == 200, deleted.text
    assert deleted.json()["deleted"] is True
    assert client.get("/api/journal/medications", headers=headers).status_code == 401
    assert client.post("/api/auth/login", json={"email": email, "password": "strongpassword123"}).status_code == 401


def test_legacy_unverified_account_can_still_delete_itself():
    email = f"legacy-delete-{uuid.uuid4().hex[:8]}@example.com"
    password = "strongpassword123"
    user_id = str(uuid.uuid4())
    _init_db()
    conn = sqlite3.connect(resolve_auth_db_path())
    try:
        conn.execute(
            """
            INSERT INTO users (
                id, email, password_hash, name, role, created_at, email_verified
            ) VALUES (?, ?, ?, ?, ?, ?, 0)
            """,
            (
                user_id,
                email,
                _hash_password(password),
                "Legacy User",
                "patient",
                datetime.now(timezone.utc).isoformat(),
            ),
        )
        conn.commit()
    finally:
        conn.close()

    submitted = client.post("/api/intake/submit", json=_intake_payload(email))
    assert submitted.status_code == 200, submitted.text
    login = client.post("/api/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200, login.text
    assert login.json()["user"]["emailVerified"] is False
    headers = {"Authorization": f"Bearer {login.json()['accessToken']}"}
    created = client.post("/api/journal/medications", json={"name": "legacy-med"}, headers=headers)
    assert created.status_code == 200, created.text

    deleted = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=headers)
    assert deleted.status_code == 200, deleted.text
    assert deleted.json()["deleted"] is True
    leftover_intake, _, _ = _email_keyed_rows(email)
    assert leftover_intake is not None
    assert client.post("/api/auth/login", json={"email": email, "password": password}).status_code == 401


def test_unverified_deletion_does_not_revoke_pending_invites_for_that_email():
    owner = _register(f"owner-{uuid.uuid4().hex[:8]}@example.com", name="Owner")
    _verify(owner)
    owner_headers = {"Authorization": f"Bearer {owner['accessToken']}"}
    created = client.post(
        "/api/caregiver/profiles",
        headers=owner_headers,
        json={"displayName": "Parent", "relationship": "Parent"},
    )
    assert created.status_code == 200, created.text
    profile_id = created.json()["id"]
    victim_email = f"invitee-{uuid.uuid4().hex[:8]}@example.com"
    invite = client.post(
        f"/api/caregiver/profiles/{profile_id}/invites",
        headers=owner_headers,
        json={"email": victim_email, "role": "HELPER"},
    )
    assert invite.status_code == 200, invite.text
    invite_token = invite.json()["inviteToken"]

    attacker = _register(victim_email, name="Invite Squatter")
    attacker_headers = {"Authorization": f"Bearer {attacker['accessToken']}"}
    deleted = client.request(
        "DELETE",
        "/api/auth/account",
        json={"confirm": True},
        headers=attacker_headers,
    )
    assert deleted.status_code == 200, deleted.text

    real_helper = _register(victim_email, name="Real Helper")
    _verify(real_helper)
    helper_headers = {"Authorization": f"Bearer {real_helper['accessToken']}"}
    pending = client.get("/api/caregiver/invites", headers=helper_headers)
    assert pending.status_code == 200, pending.text
    assert any(item.get("inviteToken") == invite_token for item in pending.json())
    accepted = client.post(
        "/api/caregiver/invites/accept",
        headers=helper_headers,
        json={"token": invite_token},
    )
    assert accepted.status_code == 200, accepted.text


def test_journal_export_visit_status_and_intake_lookup_are_not_email_keyed():
    victim_email = f"lookup-{uuid.uuid4().hex[:8]}@example.com"
    submitted = client.post("/api/intake/submit", json=_intake_payload(victim_email))
    assert submitted.status_code == 200, submitted.text
    lookup_token = submitted.json()["lookup_token"]

    attacker = _register(victim_email, name="Lookup Attacker")
    headers = {"Authorization": f"Bearer {attacker['accessToken']}"}
    export = client.get("/api/journal/export", headers=headers)
    assert export.status_code == 200, export.text
    assert export.json()["medications"] == []

    invites = client.get("/api/caregiver/invites", headers=headers)
    assert invites.status_code == 200, invites.text
    assert invites.json() == []

    assert client.get(f"/api/intake/confirm/{victim_email}").status_code == 404
    confirm = client.get(f"/api/intake/confirm/{lookup_token}")
    assert confirm.status_code == 200, confirm.text
    assert "email" not in confirm.json()
    assert "medical_answers" not in confirm.json()


def test_mailbox_click_cannot_verify_someone_elses_registration():
    victim_email = f"mailbox-{uuid.uuid4().hex[:8]}@example.com"
    submitted = client.post("/api/intake/submit", json=_intake_payload(victim_email))
    assert submitted.status_code == 200, submitted.text
    intake_id = submitted.json()["intake_id"]
    _insert_payment(intake_id, victim_email)

    attacker = _register(victim_email, name="Session Holder")
    token = attacker.get("verificationToken")
    assert token
    attacker_headers = {"Authorization": f"Bearer {attacker['accessToken']}"}

    unauthenticated = client.post("/api/auth/verify-email", json={"token": token})
    assert unauthenticated.status_code == 401

    other = _register(f"other-{uuid.uuid4().hex[:8]}@example.com", name="Other User")
    mismatched = client.post(
        "/api/auth/verify-email",
        json={"token": token},
        headers={"Authorization": f"Bearer {other['accessToken']}"},
    )
    assert mismatched.status_code == 400

    me = client.get("/api/auth/me", headers=attacker_headers)
    assert me.status_code == 200, me.text
    assert me.json()["user"]["emailVerified"] is False

    deleted = client.request(
        "DELETE",
        "/api/auth/account",
        json={"confirm": True},
        headers=attacker_headers,
    )
    assert deleted.status_code == 200, deleted.text
    leftover_intake, leftover_payment, leftover_code = _email_keyed_rows(victim_email)
    assert leftover_intake is not None
    assert leftover_payment is not None
    assert leftover_code is not None


def test_signed_in_registrant_can_verify_their_own_email():
    email = f"own-verify-{uuid.uuid4().hex[:8]}@example.com"
    registered = _register(email)
    _verify(registered)
    me = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {registered['accessToken']}"},
    )
    assert me.status_code == 200, me.text
    assert me.json()["user"]["emailVerified"] is True
