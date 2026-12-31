"""Journal isolation, visit-status token scoping, and admin-only clinician updates."""
import os
import sys
import uuid
from datetime import date, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from fastapi.testclient import TestClient

from journal_store import refill_due_info
from main_simple import app

client = TestClient(app)


def _register(prefix="journal"):
    email = f"{prefix}-{uuid.uuid4().hex[:8]}@example.com"
    password = "strongpassword123"
    res = client.post(
        "/api/auth/register",
        json={"email": email, "password": password, "name": prefix.title()},
    )
    assert res.status_code == 200, res.text
    token = res.json()["accessToken"]
    return {"Authorization": f"Bearer {token}"}, email, password


def _login(email, password="demo123"):
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['accessToken']}"}


def _intake(email, pharmacy="costplus"):
    payload = {
        "email": email,
        "state": "FL",
        "category": "hair_loss",
        "medication_category": "finasteride",
        "selected_pharmacy": pharmacy,
        "pharmacy_preference": pharmacy,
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
    res = client.post("/api/intake/submit", json=payload)
    assert res.status_code == 200, res.text
    return res.json()


def test_refill_due_overdue_and_future():
    today = date(2026, 12, 29)
    future = refill_due_info("2026-12-20", 30, today=today)
    assert future["refill_due_date"] == "2027-01-19"
    assert future["days_until_refill"] == 21
    assert future["overdue"] is False
    assert "21 days" in future["label"]
    past = refill_due_info("2026-11-01", 30, today=today)
    assert past["overdue"] is True
    assert past["label"] == "overdue"


def test_journal_requires_auth():
    assert client.get("/api/journal/medications").status_code == 401
    assert client.post("/api/journal/medications", json={"name": "finasteride"}).status_code == 401


def test_journal_crud_isolation_export_and_account_delete():
    headers_a, email_a, password_a = _register("ja")
    headers_b, _, _ = _register("jb")

    created = client.post(
        "/api/journal/medications",
        json={
            "name": "finasteride",
            "strength": "1 mg",
            "start_date": "2026-12-01",
            "schedule": "daily",
            "pharmacy": "Cost Plus Drugs",
            "days_supply": 30,
            "last_fill_date": (date.today() - timedelta(days=10)).isoformat(),
        },
        headers=headers_a,
    )
    assert created.status_code == 200, created.text
    med = created.json()["medication"]
    assert med["name"] == "finasteride"
    assert med["days_until_refill"] == 20
    assert "Refill due in 20 days" in (med["label"] or "")

    stolen = client.get(f"/api/journal/medications/{med['id']}", headers=headers_b)
    assert stolen.status_code == 404
    assert client.get("/api/journal/medications", headers=headers_b).json()["medications"] == []

    entry = client.post(
        "/api/journal/entries",
        json={
            "medication_id": med["id"],
            "logged_on": date.today().isoformat(),
            "dose_taken": "1 mg",
            "strength_differed": True,
            "expected_strength": "1 mg",
            "received_strength": "5 mg",
            "side_effects": ["nausea"],
            "severity": 2,
            "weight_lbs": 180,
        },
        headers=headers_a,
    )
    assert entry.status_code == 200, entry.text
    entry_id = entry.json()["entry"]["id"]
    assert client.put(
        f"/api/journal/entries/{entry_id}",
        json={"severity": 3},
        headers=headers_b,
    ).status_code == 404

    export = client.get("/api/journal/export", headers=headers_a)
    assert export.status_code == 200
    body = export.json()
    assert body["medications"][0]["name"] == "finasteride"
    assert body["medications"][0]["dose_history"]
    assert body["medications"][0]["side_effects"][0]["severity"] == 2
    assert body["medications"][0]["weights"][0]["weight_lbs"] == 180
    assert "not a diagnosis" in body["disclaimer"].lower()
    assert client.get("/api/journal/export", headers=headers_b).json()["medications"] == []

    deleted = client.request(
        "DELETE",
        "/api/auth/account",
        json={"confirm": True},
        headers=headers_a,
    )
    assert deleted.status_code == 200, deleted.text
    assert deleted.json()["deleted"] is True
    leftover = client.get("/api/journal/medications", headers=headers_a)
    assert leftover.status_code == 401


def test_journal_rejects_invalid_severity_and_xss_is_stored_as_text():
    headers, _, _ = _register("jx")
    med = client.post("/api/journal/medications", json={"name": "<script>alert(1)</script>"}, headers=headers)
    assert med.status_code == 200
    assert med.json()["medication"]["name"] == "<script>alert(1)</script>"
    bad = client.post(
        "/api/journal/entries",
        json={"medication_id": med.json()["medication"]["id"], "severity": 9},
        headers=headers,
    )
    assert bad.status_code == 422


def test_confirm_includes_pharmacy_and_pending_review_without_pii():
    submitted = _intake(f"status-{uuid.uuid4().hex[:8]}@example.com")
    token = submitted["lookup_token"]
    confirm = client.get(f"/api/intake/confirm/{token}")
    assert confirm.status_code == 200, confirm.text
    data = confirm.json()
    assert data["clinician_status"] == "pending_review"
    assert data["selected_pharmacy"] == "costplus"
    assert data["pharmacy_name"] == "Cost Plus Drugs"
    assert "email" not in data
    assert "phone" not in data
    assert "medical_answers" not in data
    assert client.get("/api/intake/confirm/short").status_code == 404
    assert client.get("/api/intake/confirm/not-a-valid-token!!!!").status_code == 404


def test_admin_clinician_status_requires_admin():
    submitted = _intake(f"admin-status-{uuid.uuid4().hex[:8]}@example.com")
    intake_id = submitted["intake_id"]
    token = submitted["lookup_token"]
    patient = _login("patient@medai.com")
    doctor = _login("doctor@medai.com")
    admin = _login("admin@medai.com")

    unauth = client.patch(
        f"/api/intake/admin/{intake_id}/clinician-status",
        json={"clinician_status": "prescribed"},
    )
    assert unauth.status_code == 401
    denied_patient = client.patch(
        f"/api/intake/admin/{intake_id}/clinician-status",
        json={"clinician_status": "prescribed"},
        headers=patient,
    )
    assert denied_patient.status_code == 403
    denied_doctor = client.patch(
        f"/api/intake/admin/{intake_id}/clinician-status",
        json={"clinician_status": "prescribed"},
        headers=doctor,
    )
    assert denied_doctor.status_code == 403

    ok = client.patch(
        f"/api/intake/admin/{intake_id}/clinician-status",
        json={"clinician_status": "prescribed"},
        headers=admin,
    )
    assert ok.status_code == 200, ok.text
    confirm = client.get(f"/api/intake/confirm/{token}").json()
    assert confirm["clinician_status"] == "prescribed"

    bad = client.patch(
        f"/api/intake/admin/{intake_id}/clinician-status",
        json={"clinician_status": "shipped"},
        headers=admin,
    )
    assert bad.status_code == 422
