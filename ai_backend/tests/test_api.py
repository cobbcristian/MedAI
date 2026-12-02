"""API tests for main_simple."""
import os
import sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

import pytest
from fastapi.testclient import TestClient

# Use SQLite for tests (no DATABASE_URL)
os.environ.pop("DATABASE_URL", None)

from main_simple import app

client = TestClient(app)


def _auth_headers():
    """Get auth headers for protected endpoints."""
    r = client.post("/api/auth/login", json={"email": "patient@medai.com", "password": "demo123"})
    assert r.status_code == 200
    token = r.json()["accessToken"]
    return {"Authorization": f"Bearer {token}"}


def _doctor_headers():
    r = client.post("/api/auth/login", json={"email": "doctor@medai.com", "password": "demo123"})
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['accessToken']}"}


def test_root():
    r = client.get("/")
    assert r.status_code == 200
    assert "status" in r.json()
    assert r.json()["status"] == "running"


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "healthy"


def test_health_ready():
    r = client.get("/health/ready")
    assert r.status_code == 200
    data = r.json()
    assert "features" in data
    assert "openai" in data["features"]
    assert data["features"].get("crm_leads") == "json_file"


def test_metrics():
    r = client.get("/metrics")
    assert r.status_code == 200


def test_auth_login_invalid():
    r = client.post("/api/auth/login", json={"email": "bad@test.com", "password": "wrong"})
    assert r.status_code == 401


def test_auth_login_success():
    """Demo user login (patient@medai.com / demo123)."""
    r = client.post("/api/auth/login", json={"email": "patient@medai.com", "password": "demo123"})
    assert r.status_code == 200
    data = r.json()
    assert "user" in data
    assert "accessToken" in data
    assert data["user"]["email"] == "patient@medai.com"


def test_auth_register_validation():
    r = client.post("/api/auth/register", json={
        "email": "a",
        "password": "123",
        "name": "x",
        "role": "patient"
    })
    assert r.status_code == 422 or r.status_code == 400  # Pydantic or our validation


def test_auth_register_short_password():
    r = client.post("/api/auth/register", json={
        "email": "test@example.com",
        "password": "123",
        "name": "Test User",
        "role": "patient"
    })
    assert r.status_code == 400
    assert "6" in r.json().get("detail", "")


def test_surgical_procedures_unauth():
    r = client.get("/medical-records/surgical-procedures")
    assert r.status_code == 401


def test_surgical_procedures():
    r = client.get("/medical-records/surgical-procedures", headers=_auth_headers())
    assert r.status_code == 200
    data = r.json()
    assert data.get("success") is True
    assert "procedures" in data
    assert len(data["procedures"]) > 0


def test_surgical_guide():
    r = client.get("/medical-records/surgical-guide/Appendectomy", headers=_auth_headers())
    assert r.status_code == 200
    data = r.json()
    assert data.get("success") is True
    assert "aiGuide" in data
    assert "preOp" in data["aiGuide"]


def test_payments_pricing():
    r = client.get("/payments/pricing")
    assert r.status_code == 200
    data = r.json()
    assert "pricing" in data
    assert len(data["pricing"]) >= 1
    assert "memberships" in data
    assert len(data["memberships"]) >= 4


def test_payments_memberships_and_subscription_demo():
    r = client.get("/payments/memberships")
    assert r.status_code == 200
    assert r.json().get("success") is True
    sub = client.post("/payments/create-subscription", json={"plan_id": "plus"})
    assert sub.status_code == 200
    body = sub.json()
    assert body.get("success") is True
    assert body.get("plan_id") == "plus"


def test_video_room():
    r = client.get("/api/video/room", headers=_auth_headers())
    assert r.status_code == 200


def test_chat_room_access_denied():
    """Patient cannot access another user's chat room."""
    h = _auth_headers()
    r = client.get("/api/chat/user_other-user-id_1/messages", headers=h)
    assert r.status_code == 403


def test_audit_logs():
    r = client.get("/api/security/audit-logs", headers=_auth_headers())
    assert r.status_code == 200
    data = r.json()
    assert "entries" in data
    assert "count" in data


def test_medications_recommendations():
    r = client.post("/api/medications/recommendations", json={"symptoms": ["headache"], "currentMedications": ["Metformin"]}, headers=_auth_headers())
    assert r.status_code == 200
    data = r.json()
    assert isinstance(data, list)
    assert len(data) >= 1


def test_appointments_upcoming():
    r = client.get("/api/appointments/upcoming", headers=_auth_headers())
    assert r.status_code == 200
    assert "appointments" in r.json()


def test_crisis_stats():
    r = client.get("/api/crisis/stats", headers=_auth_headers())
    assert r.status_code == 200
    data = r.json()
    assert "riskLevel" in data


def test_leads_stats_requires_growth_role():
    r = client.get("/api/leads/stats", headers=_auth_headers())
    assert r.status_code == 403


def test_pilot_metric_patient_cannot_set_lead_id():
    r = client.post(
        "/api/pilot-metrics",
        json={
            "clinic_label": "Clinic",
            "metric_name": "M",
            "lead_id": "00000000-0000-0000-0000-000000000000",
        },
        headers=_auth_headers(),
    )
    assert r.status_code == 403


def test_pilot_metric_doctor_links_lead():
    h = _doctor_headers()
    lr = client.post(
        "/api/leads",
        json={
            "contact_name": "CRM Link Contact",
            "clinic_label": "Test Clinic CRM Link Pilot",
            "email": "crmlink@test.local",
            "stage": "pilot",
        },
        headers=h,
    )
    assert lr.status_code == 200
    lead_id = lr.json()["lead"]["id"]
    pr = client.post(
        "/api/pilot-metrics",
        json={
            "clinic_label": "Test Clinic CRM Link Pilot",
            "metric_name": "Minutes per note",
            "baseline_value": "10",
            "current_value": "6",
            "lead_id": lead_id,
        },
        headers=h,
    )
    assert pr.status_code == 200
    gr = client.get("/api/pilot-metrics", headers=h)
    assert gr.status_code == 200
    recs = gr.json()["records"]
    assert any(
        r.get("lead_id") == lead_id and r.get("lead_clinic_label") == "Test Clinic CRM Link Pilot"
        for r in recs
    )


def test_leads_stats_doctor():
    r = client.get("/api/leads/stats", headers=_doctor_headers())
    assert r.status_code == 200
    data = r.json()
    assert "total" in data
    assert "by_stage" in data
    assert data.get("crm_storage") == "json_file"
    assert isinstance(data["by_stage"], dict)


def test_chat_room_access_allowed():
    """Patient can access their own chat room."""
    h = _auth_headers()
    login_r = client.post("/api/auth/login", json={"email": "patient@medai.com", "password": "demo123"})
    user_id = login_r.json()["user"]["id"]
    r = client.get(f"/api/chat/user_{user_id}_1/messages", headers=h)
    assert r.status_code == 200
    assert "messages" in r.json()


# --- Security regression tests (consumer pivot) ---

def test_register_cannot_self_assign_privileged_role():
    """Self-registration must always create a patient, even if role=admin/doctor is sent."""
    import uuid
    for role in ("admin", "doctor"):
        r = client.post("/api/auth/register", json={
            "email": f"attacker-{uuid.uuid4().hex[:8]}@example.com",
            "password": "longenough123",
            "name": "Mallory Test",
            "role": role,
        })
        assert r.status_code == 200, r.text
        assert r.json()["user"]["role"] == "patient"
        h = {"Authorization": f"Bearer {r.json()['accessToken']}"}
        me = client.get("/api/auth/me", headers=h)
        assert me.status_code == 200
        assert me.json()["user"]["role"] == "patient"
        # privileged-only endpoint stays closed
        assert client.get("/api/leads/stats", headers=h).status_code == 403


def test_doctor_cannot_read_other_users_chat_room():
    """Even doctors only read rooms they participate in."""
    h = _doctor_headers()
    r = client.get("/api/chat/user_someone-else_1/messages", headers=h)
    assert r.status_code == 403
    me = client.get("/api/auth/me", headers=h).json()["user"]
    assert client.get(f"/api/chat/user_{me['id']}_1/messages", headers=h).status_code == 200
    # participant segment in a shared room
    assert client.get(f"/api/chat/user_someone-else_{me['id']}/messages", headers=h).status_code == 200


def test_chat_room_rejects_malformed_ids():
    h = _auth_headers()
    for room in ("general", "admin", "user_", "usr_x"):
        assert client.get(f"/api/chat/{room}/messages", headers=h).status_code == 403


def test_demo_users_not_seeded_in_production(tmp_path, monkeypatch):
    import auth
    monkeypatch.setenv("AUTH_DB_PATH", str(tmp_path / "prod_auth.db"))
    monkeypatch.setenv("MEDAI_ENV", "production")
    auth.seed_demo_users()
    assert auth.login_user("admin@medai.com", "demo123") is None
    assert auth.login_user("patient@medai.com", "demo123") is None
    monkeypatch.setenv("MEDAI_ENV", "development")
    auth.seed_demo_users()
    assert auth.login_user("patient@medai.com", "demo123") is not None
