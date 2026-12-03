"""Regression tests for the security review on feat/insurance-meds."""
import asyncio
import uuid

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from main_simple import app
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
