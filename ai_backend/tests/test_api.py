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
    assert isinstance(data["features"]["openai"], bool)
    assert data["features"].get("openai_model")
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
    complete = next(item for item in data["memberships"] if item["id"] == "complete")
    assert complete["name"] == "MedAI Complete"
    assert complete["price"] == 119900
    assert complete["interval"] == "year"


def test_payments_memberships_and_subscription_demo():
    r = client.get("/payments/memberships")
    assert r.status_code == 200
    assert r.json().get("success") is True
    headers = _auth_headers()
    refused = client.post("/payments/create-subscription", json={"plan_id": "plus", "amount": 1})
    assert refused.status_code == 401
    sub = client.post(
        "/payments/create-subscription",
        json={"plan_id": "plus", "amount": 1},
        headers=headers,
    )
    assert sub.status_code == 200
    body = sub.json()
    assert body.get("success") is True
    assert body.get("plan_id") == "plus"
    assert body.get("amount") == 39900
    intent = client.post(
        "/payments/create-payment-intent",
        json={"item_id": "consult_basic", "amount": 1},
        headers=headers,
    )
    assert intent.status_code == 200
    assert intent.json()["amount"] == 4900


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


def test_jwt_secret_enforced_in_production(monkeypatch):
    import auth
    monkeypatch.setenv("MEDAI_ENV", "production")
    monkeypatch.delenv("JWT_SECRET", raising=False)
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        auth.validate_security_config()
    monkeypatch.setenv("JWT_SECRET", "dev-secret-change-in-production")
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        auth.validate_security_config()
    monkeypatch.setenv("JWT_SECRET", "a-very-strong-random-production-secret-123456")
    assert auth.get_jwt_secret() == "a-very-strong-random-production-secret-123456"


def test_copilot_requires_clinician_auth():
    r_unauth = client.post("/copilot/generate-soap", data={"context": "{}"})
    assert r_unauth.status_code == 401
    r_patient = client.post("/copilot/generate-soap", data={"context": "{}"}, headers=_auth_headers())
    assert r_patient.status_code == 403


def test_push_notifications_healthkit_labs_and_account_deletion(tmp_path, monkeypatch):
    import uuid
    db_file = str(tmp_path / "consumer_e2e.db")
    monkeypatch.setenv("AUTH_DB_PATH", db_file)
    monkeypatch.setenv("CONSUMER_DB_PATH", db_file)

    email = f"member-{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "password": "strongpassword123", "name": "Florida Member"},
    )
    assert reg.status_code == 200, reg.text
    token = reg.json()["accessToken"]
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Push notification token registration & preferences
    reg_tok = client.post(
        "/api/notifications/register-token",
        json={
            "expo_push_token": "ExponentPushToken[test-token-123456]",
            "platform": "ios",
            "device_name": "iPhone 16 Pro",
            "lab_alerts_enabled": True,
        },
        headers=headers,
    )
    assert reg_tok.status_code == 200
    assert reg_tok.json()["registered"] is True

    prefs = client.get("/api/notifications/preferences", headers=headers)
    assert prefs.status_code == 200
    assert prefs.json()["preferences"]["lab_alerts_enabled"] is True
    assert prefs.json()["preferences"]["registered_devices"] == 1

    upd = client.put("/api/notifications/preferences", json={"lab_alerts_enabled": False}, headers=headers)
    assert upd.status_code == 200
    assert upd.json()["preferences"]["lab_alerts_enabled"] is False

    # 2. Apple HealthKit sync & read
    hk_sync = client.post(
        "/api/wearables/healthkit",
        json={
            "recorded_date": "2026-12-02",
            "steps": 8420,
            "heart_rate_avg": 68.5,
            "heart_rate_resting": 59.0,
            "sleep_hours": 7.6,
            "source": "apple_healthkit",
        },
        headers=headers,
    )
    assert hk_sync.status_code == 200
    assert hk_sync.json()["synced"] is True

    hk_get = client.get("/api/wearables/healthkit", headers=headers)
    assert hk_get.status_code == 200
    assert hk_get.json()["latest"]["steps"] == 8420
    assert hk_get.json()["latest"]["sleep_hours"] == 7.6

    # 3. Persisted lab results & notification trigger
    lab_post = client.post(
        "/api/labs/results",
        json={
            "panel_name": "Florida Preventive Baseline Panel",
            "status": "ready",
            "collected_at": "2026-12-01",
            "clinician_name": "Dr. Florida Reviewer",
            "summary_note": "Informational preventive overview. Not a diagnosis.",
            "biomarkers": [
                {"name": "ApoB", "value": "82", "unit": "mg/dL", "reference_range": "< 90", "status": "in_range"}
            ],
            "notify": False,
        },
        headers=headers,
    )
    assert lab_post.status_code == 200
    labs_get = client.get("/api/labs/results", headers=headers)
    assert labs_get.status_code == 200
    assert len(labs_get.json()["results"]) == 1
    assert labs_get.json()["results"][0]["panel_name"] == "Florida Preventive Baseline Panel"

    # 4. In-app account deletion
    del_res = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=headers)
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True

    # Token and login must now fail
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    assert client.post("/api/auth/login", json={"email": email, "password": "strongpassword123"}).status_code == 401


def test_health_context_answers_without_logging_phi(tmp_path, monkeypatch):
    import json
    import sqlite3
    import uuid

    db_file = str(tmp_path / "health_context.db")
    audit_file = tmp_path / "audit.jsonl"
    monkeypatch.setenv("AUTH_DB_PATH", db_file)
    monkeypatch.setenv("CONSUMER_DB_PATH", db_file)
    monkeypatch.setenv("AUDIT_LOG_PATH", str(audit_file))
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)

    import main_simple

    main_simple._medical_knowledge_service = None

    email = f"health-{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "password": "strongpassword123", "name": "Health Member"},
    )
    assert reg.status_code == 200, reg.text
    user_id = reg.json()["user"]["id"]
    headers = {"Authorization": f"Bearer {reg.json()['accessToken']}"}
    payload = {
        "generated_at": "2026-12-03T00:00:00Z",
        "types_requested": 12,
        "characteristics": {"age_years": 36, "date_of_birth": "1990-01-01"},
        "metrics": [
            {
                "id": "HKQuantityTypeIdentifierStepCount",
                "unit": "count",
                "latest": 9000,
                "avg_7d": 8000,
                "avg_30d": 7500,
                "trend": "up",
                "latitude": 25.1,
                "longitude": -80.2,
                "voltages": [0.1, 0.2],
            }
        ],
    }
    saved = client.post("/api/wearables/health-context", json=payload, headers=headers)
    assert saved.status_code == 200
    assert saved.json() == {"success": True, "stored": True}

    fetched = client.get("/api/wearables/health-context", headers=headers)
    assert fetched.status_code == 200
    body = json.dumps(fetched.json())
    assert "1990-01-01" not in body
    assert "25.1" not in body
    assert fetched.json()["context"]["characteristics"]["age_years"] == 36
    assert fetched.json()["context"]["metrics"][0]["avg_7d"] == 8000

    answer = client.post(
        "/api/knowledge/query",
        json={"question": "How many steps have I been averaging?", "top_k": 3},
        headers=headers,
    )
    assert answer.status_code == 200, answer.text
    text = answer.json()["answer"]
    assert "8000" in text
    assert "36" in text
    assert "1990-01-01" not in text
    assert "health_context" not in answer.json()

    audit = audit_file.read_text(encoding="utf-8") if audit_file.exists() else ""
    assert "8000" not in audit
    assert "1990-01-01" not in audit

    many_metrics = [
        {
            "id": f"HKQuantityTypeIdentifierDietaryMarker{index}",
            "unit": "mg",
            "latest": index + 1,
            "avg_7d": index + 1,
            "avg_30d": index + 1,
            "trend": "flat",
        }
        for index in range(29)
    ]
    many_metrics.append(
        {
            "id": "HKQuantityTypeIdentifierHeartRate",
            "unit": "count/min",
            "latest": 72,
            "avg_7d": 70,
            "avg_30d": 68,
            "trend": "flat",
        }
    )
    wide = client.post(
        "/api/wearables/health-context",
        json={"generated_at": "2026-12-03T00:00:00Z", "types_requested": 30, "metrics": many_metrics},
        headers=headers,
    )
    assert wide.status_code == 200, wide.text
    stored_metrics = client.get("/api/wearables/health-context", headers=headers).json()["context"]["metrics"]
    heart = next(item for item in stored_metrics if item["id"] == "HKQuantityTypeIdentifierHeartRate")
    steps = next(item for item in stored_metrics if item["id"] == "HKQuantityTypeIdentifierStepCount")
    assert heart["avg_7d"] == 70
    assert steps["avg_7d"] == 8000
    assert len(stored_metrics) <= 80

    room = f"user_{user_id}"
    chat = client.post(
        f"/api/chat/{room}/send",
        json={"message": "hello care team", "sender": "patient", "health_context": payload},
        headers=headers,
    )
    assert chat.status_code == 200, chat.text
    assert chat.json()["message"]["text"] == "hello care team"
    assert "8000" not in json.dumps(chat.json()["message"])

    huge = {"generated_at": "2026-12-03T00:00:00Z", "notes": "Z" * 200_000}
    too_big = client.post(
        "/api/wearables/health-context",
        content=json.dumps(huge),
        headers={**headers, "Content-Type": "application/json"},
    )
    assert too_big.status_code == 413
    assert "ZZZZ" not in too_big.text

    deleted = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=headers)
    assert deleted.status_code == 200
    conn = sqlite3.connect(db_file)
    try:
        count = conn.execute("SELECT COUNT(*) FROM health_context").fetchone()[0]
    finally:
        conn.close()
    assert count == 0


def test_health_brief_omits_gaps_and_keeps_vitals_ahead_of_nutrition():
    from services.health_context import MAX_BRIEF_CHARS, MAX_METRICS, render_health_brief, sanitize_health_context

    dietary = [
        {
            "id": f"HKQuantityTypeIdentifierDietaryMarker{index}",
            "unit": "g",
            "latest": index + 1,
            "avg_7d": index + 1,
            "avg_30d": index + 1,
            "trend": "flat",
        }
        for index in range(90)
    ]
    steps = {
        "id": "HKQuantityTypeIdentifierStepCount",
        "unit": "count",
        "latest": 9000,
        "avg_7d": 8000,
        "avg_30d": 7500,
        "trend": "up",
    }
    heart = {
        "id": "HKQuantityTypeIdentifierHeartRate",
        "unit": "count/min",
        "latest": 72,
        "avg_7d": 70,
        "avg_30d": 68,
        "trend": "flat",
    }
    payload = {
        "metrics": dietary + [steps, heart],
        "sleep": {"last_hours": None, "avg_7d": 7.5, "avg_30d": None, "trend": "flat"},
        "workouts": {
            "count_7d": 4,
            "count_30d": 40,
            "recent": [{"activity": "running", "minutes": None, "date": "2026-12-01"}],
        },
        "clinical": {"conditions": [{"name": "Hypertension"}]},
        "medications": {"names": ["lisinopril"]},
    }
    clean = sanitize_health_context(payload)
    ids = [item["id"] for item in clean["metrics"]]
    assert len(ids) == 92
    assert "HKQuantityTypeIdentifierStepCount" in ids
    assert "HKQuantityTypeIdentifierHeartRate" in ids

    overflow_dietary = [
        {
            "id": f"HKQuantityTypeIdentifierDietaryMarker{index}",
            "unit": "g",
            "latest": 1,
            "avg_7d": 1,
            "avg_30d": 1,
            "trend": "flat",
        }
        for index in range(MAX_METRICS)
    ]
    overflow = sanitize_health_context({"metrics": overflow_dietary + [steps, heart]})
    overflow_ids = [item["id"] for item in overflow["metrics"]]
    assert len(overflow_ids) == MAX_METRICS
    assert "HKQuantityTypeIdentifierStepCount" in overflow_ids
    assert "HKQuantityTypeIdentifierHeartRate" in overflow_ids

    brief = render_health_brief(clean)
    assert "None" not in brief
    assert "8000" in brief
    assert "Step Count" in brief
    assert "Heart Rate" in brief
    assert "7.5" in brief
    assert "running" in brief
    assert "Hypertension" in brief
    assert "lisinopril" in brief
    assert len(brief) <= MAX_BRIEF_CHARS
    # Nutrition is the tail, so a full dietary list cannot push vitals out of the brief.
    assert brief.index("Step Count") < brief.index("Dietary")


def test_catalog_orders_suggestions_and_entered_labs(tmp_path, monkeypatch):
    import json
    import sqlite3
    import uuid

    consumer_db = str(tmp_path / "catalog.db")
    audit_file = tmp_path / "audit.jsonl"
    monkeypatch.setenv("CONSUMER_DB_PATH", consumer_db)
    monkeypatch.setenv("AUDIT_LOG_PATH", str(audit_file))
    monkeypatch.delenv("STRIPE_SECRET_KEY", raising=False)
    monkeypatch.setenv("CATALOG_STRIPE_CHECKOUT", "0")
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    import main_simple

    main_simple._medical_knowledge_service = None

    email = f"shop-{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "password": "strongpassword123", "name": "Shop Member"},
    )
    assert reg.status_code == 200, reg.text
    user_id = reg.json()["user"]["id"]
    headers = {"Authorization": f"Bearer {reg.json()['accessToken']}"}

    listed = client.get("/api/catalog/items", headers=headers)
    assert listed.status_code == 200, listed.text
    slugs = {item["slug"] for item in listed.json()["items"]}
    assert "essentials-baseline" in slugs
    assert "full-body-mri" in slugs
    assert "apob" in slugs
    assert all(item["price_is_placeholder"] for item in listed.json()["items"])
    assert "Placeholder" in listed.json()["price_note"]

    blocked = client.patch(
        "/api/catalog/items/panel-essentials",
        json={"price_cents": 12300},
        headers=headers,
    )
    assert blocked.status_code == 403

    auth_conn = sqlite3.connect(os.environ["AUTH_DB_PATH"])
    try:
        auth_conn.execute("UPDATE users SET role = 'admin' WHERE id = ?", (user_id,))
        auth_conn.commit()
    finally:
        auth_conn.close()

    edited = client.patch(
        "/api/catalog/items/panel-essentials",
        json={"price_cents": 12300, "available": True},
        headers=headers,
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["item"]["price_cents"] == 12300
    assert edited.json()["item"]["price_is_placeholder"] is True

    suggestion = client.post(
        "/api/catalog/suggest",
        json={"age": 45, "sex": "female", "goals": ["Hormones"], "use_health_context": False},
        headers=headers,
    )
    assert suggestion.status_code == 200, suggestion.text
    suggested = {item["slug"] for item in suggestion.json()["items"]}
    assert "hormones-female" in suggested
    assert "hormones-male" not in suggested

    checkout = client.post(
        "/api/catalog/checkout",
        json={"item_ids": ["essentials-baseline", "full-body-mri"]},
        headers=headers,
    )
    assert checkout.status_code == 200, checkout.text
    assert checkout.json()["demo"] is True
    assert checkout.json()["order"]["status"] == "ordered"
    assert checkout.json()["order"]["total_cents"] == 12300 + 249900

    advanced = client.patch(
        f"/api/catalog/orders/{checkout.json()['order']['id']}",
        json={"status": "scheduled"},
        headers=headers,
    )
    assert advanced.status_code == 200
    assert advanced.json()["order"]["status"] == "scheduled"
    mine = client.get("/api/catalog/orders", headers=headers)
    assert mine.json()["orders"][0]["status"] == "scheduled"

    upload = client.post(
        "/api/labs/results/upload",
        files={"file": ("labs.csv", b"name,value,unit\nFerritin,9177,ng/mL\n", "text/csv")},
        headers=headers,
    )
    assert upload.status_code == 200, upload.text
    assert upload.json()["result"]["biomarker_count"] == 1
    assert "9177" not in upload.text

    lab = client.post(
        "/api/labs/results",
        json={
            "panel_name": "Home entry",
            "status": "ready",
            "biomarkers": [{"name": "ApoB", "value": "482", "unit": "mg/dL", "status": "entered"}],
            "notify": False,
        },
        headers=headers,
    )
    assert lab.status_code == 200, lab.text
    answer = client.post(
        "/api/knowledge/query",
        json={"question": "What lab value did I enter?", "top_k": 3},
        headers=headers,
    )
    assert answer.status_code == 200, answer.text
    assert "482" in answer.json()["answer"]
    assert "9177" in answer.json()["answer"]
    audit = audit_file.read_text(encoding="utf-8") if audit_file.exists() else ""
    assert "482" not in audit
    assert "9177" not in audit

    deleted = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=headers)
    assert deleted.status_code == 200
    conn = sqlite3.connect(consumer_db)
    try:
        remaining = conn.execute("SELECT COUNT(*) FROM catalog_orders WHERE user_id = ?", (user_id,)).fetchone()[0]
    finally:
        conn.close()
    assert remaining == 0
    assert "482" not in json.dumps(deleted.json())


def test_catalog_stripe_checkout_requires_payment(tmp_path, monkeypatch):
    import sqlite3
    import uuid

    import catalog_router
    import stripe

    consumer_db = str(tmp_path / "stripe-catalog.db")
    monkeypatch.setenv("CONSUMER_DB_PATH", consumer_db)
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_example")
    monkeypatch.delenv("CATALOG_STRIPE_CHECKOUT", raising=False)
    monkeypatch.delenv("WEB_URL", raising=False)
    monkeypatch.delenv("STRIPE_SUCCESS_URL", raising=False)

    email = f"stripe-{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "password": "strongpassword123", "name": "Stripe Member"},
    )
    assert reg.status_code == 200, reg.text
    user_id = reg.json()["user"]["id"]
    headers = {"Authorization": f"Bearer {reg.json()['accessToken']}"}

    missing = client.post("/api/catalog/checkout", json={"item_ids": ["essentials-baseline"]}, headers=headers)
    assert missing.status_code == 503, missing.text
    empty = client.get("/api/catalog/orders", headers=headers)
    assert empty.json()["orders"] == []

    holder = {"kwargs": None, "id": None, "paid": False, "amount": None, "order_id": None}

    def fake_create(**kwargs):
        holder["kwargs"] = kwargs

        class Session:
            pass

        session = Session()
        session.id = "cs_test_catalog"
        session.url = "https://checkout.stripe.com/c/pay/cs_test_catalog"
        holder["id"] = session.id
        return session

    def fake_retrieve(session_id):
        return {
            "id": session_id,
            "payment_status": "paid" if holder["paid"] else "unpaid",
            "amount_total": holder["amount"],
            "client_reference_id": holder["order_id"],
            "metadata_order_id": holder["order_id"],
        }

    expired = []

    def fake_expire(session_id):
        expired.append(session_id)

    monkeypatch.setattr(stripe.checkout.Session, "create", staticmethod(fake_create))
    monkeypatch.setattr(catalog_router, "_retrieve_checkout_session", fake_retrieve)
    monkeypatch.setattr(catalog_router, "_expire_checkout_session", fake_expire)
    monkeypatch.setenv("WEB_URL", "https://shop.example.com/ignored")

    checkout = client.post("/api/catalog/checkout", json={"item_ids": ["essentials-baseline"]}, headers=headers)
    assert checkout.status_code == 200, checkout.text
    order = checkout.json()["order"]
    assert checkout.json()["demo"] is False
    assert order["status"] == "pending_payment"
    assert checkout.json()["checkout_url"] == "https://checkout.stripe.com/c/pay/cs_test_catalog"
    success_url = holder["kwargs"]["success_url"]
    assert success_url.startswith("https://shop.example.com/shop?checkout=success")
    assert "session_id={CHECKOUT_SESSION_ID}" in success_url
    assert "localhost" not in success_url
    assert holder["kwargs"]["cancel_url"].startswith("https://shop.example.com/shop?checkout=cancel")
    holder["amount"] = order["total_cents"]
    holder["order_id"] = order["id"]

    auth_conn = sqlite3.connect(os.environ["AUTH_DB_PATH"])
    try:
        auth_conn.execute("UPDATE users SET role = 'admin' WHERE id = ?", (user_id,))
        auth_conn.commit()
    finally:
        auth_conn.close()

    blocked = client.patch(f"/api/catalog/orders/{order['id']}", json={"status": "scheduled"}, headers=headers)
    assert blocked.status_code == 400, blocked.text

    unpaid = client.post(
        f"/api/catalog/orders/{order['id']}/confirm",
        json={"session_id": "cs_test_catalog"},
        headers=headers,
    )
    assert unpaid.status_code == 409, unpaid.text
    still = client.get("/api/catalog/orders", headers=headers)
    assert still.json()["orders"][0]["status"] == "pending_payment"

    holder["paid"] = True
    paid = client.post(
        f"/api/catalog/orders/{order['id']}/confirm",
        json={"session_id": "cs_test_catalog"},
        headers=headers,
    )
    assert paid.status_code == 200, paid.text
    assert paid.json()["order"]["status"] == "ordered"
    again = client.post(
        f"/api/catalog/orders/{order['id']}/confirm",
        json={"session_id": "cs_test_catalog"},
        headers=headers,
    )
    assert again.status_code == 200
    assert again.json()["order"]["status"] == "ordered"
    keep = client.post(f"/api/catalog/orders/{order['id']}/cancel", headers=headers)
    assert keep.status_code == 200
    assert keep.json()["cancelled"] is False
    assert keep.json()["order"]["status"] == "ordered"
    cannot_void = client.patch(f"/api/catalog/orders/{order['id']}", json={"status": "cancelled"}, headers=headers)
    assert cannot_void.status_code == 400, cannot_void.text

    scheduled = client.patch(f"/api/catalog/orders/{order['id']}", json={"status": "scheduled"}, headers=headers)
    assert scheduled.status_code == 200
    assert scheduled.json()["order"]["status"] == "scheduled"

    monkeypatch.delenv("WEB_URL", raising=False)
    monkeypatch.setenv("STRIPE_SUCCESS_URL", "https://members.example.com/patient-dashboard?subscribed=1")

    def fake_create_again(**kwargs):
        holder["kwargs"] = kwargs

        class Session:
            pass

        session = Session()
        session.id = "cs_test_catalog_2"
        session.url = "https://checkout.stripe.com/c/pay/cs_test_catalog_2"
        return session

    monkeypatch.setattr(stripe.checkout.Session, "create", staticmethod(fake_create_again))
    second = client.post("/api/catalog/checkout", json={"item_ids": ["apob"]}, headers=headers)
    assert second.status_code == 200, second.text
    assert second.json()["order"]["status"] == "pending_payment"
    assert holder["kwargs"]["success_url"].startswith("https://members.example.com/shop?")
    holder["paid"] = False
    holder["order_id"] = second.json()["order"]["id"]
    holder["amount"] = second.json()["order"]["total_cents"]
    cancelled = client.post(f"/api/catalog/orders/{second.json()['order']['id']}/cancel", headers=headers)
    assert cancelled.status_code == 200, cancelled.text
    assert cancelled.json()["order"]["status"] == "cancelled"
    assert expired == ["cs_test_catalog_2"]
    holder["paid"] = True
    restored = client.post(
        f"/api/catalog/orders/{second.json()['order']['id']}/confirm",
        json={"session_id": "cs_test_catalog_2"},
        headers=headers,
    )
    assert restored.status_code == 200, restored.text
    assert restored.json()["paid"] is True
    assert restored.json()["order"]["status"] == "ordered"

    def fake_create_paid_cancel(**kwargs):
        holder["kwargs"] = kwargs

        class Session:
            pass

        session = Session()
        session.id = "cs_test_catalog_3"
        session.url = "https://checkout.stripe.com/c/pay/cs_test_catalog_3"
        return session

    monkeypatch.setattr(stripe.checkout.Session, "create", staticmethod(fake_create_paid_cancel))
    third = client.post("/api/catalog/checkout", json={"item_ids": ["ferritin"]}, headers=headers)
    assert third.status_code == 200, third.text
    holder["paid"] = True
    holder["order_id"] = third.json()["order"]["id"]
    holder["amount"] = third.json()["order"]["total_cents"]
    paid_cancel = client.post(f"/api/catalog/orders/{third.json()['order']['id']}/cancel", headers=headers)
    assert paid_cancel.status_code == 200, paid_cancel.text
    assert paid_cancel.json()["cancelled"] is False
    assert paid_cancel.json()["order"]["status"] == "ordered"
    assert "cs_test_catalog_3" not in expired


def test_catalog_suggestion_goals_and_checkout_limits(tmp_path, monkeypatch):
    import sqlite3
    import uuid

    import stripe

    consumer_db = str(tmp_path / "catalog-limits.db")
    monkeypatch.setenv("CONSUMER_DB_PATH", consumer_db)
    monkeypatch.setenv("CATALOG_STRIPE_CHECKOUT", "0")
    monkeypatch.delenv("STRIPE_SECRET_KEY", raising=False)

    email = f"limits-{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "password": "strongpassword123", "name": "Limit Member"},
    )
    assert reg.status_code == 200, reg.text
    user_id = reg.json()["user"]["id"]
    headers = {"Authorization": f"Bearer {reg.json()['accessToken']}"}

    hormones = client.post(
        "/api/catalog/suggest",
        json={"goals": ["Hormones"], "use_health_context": False},
        headers=headers,
    )
    assert hormones.status_code == 200, hormones.text
    hormone_slugs = {item["slug"] for item in hormones.json()["items"]}
    assert "hormones-female" in hormone_slugs
    assert "hormones-male" in hormone_slugs

    full_body = client.post(
        "/api/catalog/suggest",
        json={"goals": ["Full body"], "use_health_context": False},
        headers=headers,
    )
    assert full_body.status_code == 200, full_body.text
    full_slugs = {item["slug"] for item in full_body.json()["items"]}
    assert "full-body-mri" in full_slugs
    assert "dexa-body-composition" not in full_slugs

    composition = client.post(
        "/api/catalog/suggest",
        json={"goals": ["Body composition"], "use_health_context": False},
        headers=headers,
    )
    assert "dexa-body-composition" in {item["slug"] for item in composition.json()["items"]}

    listed = client.get("/api/catalog/items", headers=headers)
    assert listed.status_code == 200, listed.text
    ids = [item["id"] for item in listed.json()["items"]]
    assert len(ids) > 20
    too_many = client.post("/api/catalog/checkout", json={"item_ids": ids}, headers=headers)
    assert too_many.status_code == 400, too_many.text
    assert client.get("/api/catalog/orders", headers=headers).json()["orders"] == []

    auth_conn = sqlite3.connect(os.environ["AUTH_DB_PATH"])
    try:
        auth_conn.execute("UPDATE users SET role = 'admin' WHERE id = ?", (user_id,))
        auth_conn.commit()
    finally:
        auth_conn.close()
    priced = client.patch("/api/catalog/items/marker-apob", json={"price_cents": 0}, headers=headers)
    assert priced.status_code == 200, priced.text

    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_example")
    monkeypatch.setenv("WEB_URL", "https://shop.example.com")
    monkeypatch.delenv("CATALOG_STRIPE_CHECKOUT", raising=False)
    called = []
    monkeypatch.setattr(stripe.checkout.Session, "create", staticmethod(lambda **kwargs: called.append(kwargs)))
    tiny = client.post("/api/catalog/checkout", json={"item_ids": ["apob"]}, headers=headers)
    assert tiny.status_code == 400, tiny.text
    assert "$0.50" in tiny.json()["detail"]
    assert called == []
    assert client.get("/api/catalog/orders", headers=headers).json()["orders"] == []
