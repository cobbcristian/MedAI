"""Ingest and normalization for Health dashboard groups and external records."""
import json
import os
import sqlite3
import uuid
from urllib.parse import unquote

import pytest
from fastapi.testclient import TestClient

os.environ.pop("DATABASE_URL", None)

from main_simple import app
from services.health_dashboard import CANONICAL_IDS, group_health_context
from services.records.normalize import normalize_fhir_payload, normalize_junction_payload, render_records_brief

client = TestClient(app)

GLUCOSE = {
    "resourceType": "Observation",
    "status": "final",
    "effectiveDateTime": "2026-11-02T15:04:00Z",
    "code": {
        "text": "Glucose",
        "coding": [{"system": "http://loinc.org", "code": "2345-7", "display": "Glucose [Mass/volume] in Serum"}],
    },
    "valueQuantity": {"value": 92, "unit": "mg/dL"},
    "referenceRange": [{"low": {"value": 70}, "high": {"value": 99}}],
}

BLOOD_PRESSURE = {
    "resourceType": "Observation",
    "status": "final",
    "effectiveDateTime": "2026-11-01",
    "code": {"coding": [{"system": "http://loinc.org", "code": "85354-9", "display": "Blood pressure"}]},
    "component": [
        {
            "code": {"coding": [{"system": "http://loinc.org", "code": "8480-6", "display": "Systolic"}]},
            "valueQuantity": {"value": 128, "unit": "mmHg"},
        },
        {
            "code": {"coding": [{"system": "http://loinc.org", "code": "8462-4", "display": "Diastolic"}]},
            "valueQuantity": {"value": 82, "unit": "mmHg"},
        },
    ],
}


def test_fhir_observation_normalizes_loinc_value_unit_range_and_date():
    rows = normalize_fhir_payload({"resourceType": "Bundle", "entry": [{"resource": GLUCOSE}]})
    assert len(rows) == 1
    row = rows[0]
    assert row["loinc"] == "2345-7"
    assert row["name"] == "Glucose"
    assert row["value"] == "92"
    assert row["unit"] == "mg/dL"
    assert row["reference_range"] == "70-99"
    assert row["observed_at"] == "2026-11-02"
    assert row["source"] == "epic"


def test_fhir_blood_pressure_components_become_separate_rows():
    rows = normalize_fhir_payload(BLOOD_PRESSURE)
    loincs = {row["loinc"] for row in rows}
    assert loincs == {"8480-6", "8462-4"}
    assert {row["value"] for row in rows} == {"128", "82"}


def test_malformed_payloads_do_not_raise():
    assert normalize_fhir_payload(None) == []
    assert normalize_fhir_payload({"resourceType": "Observation"}) == []
    assert normalize_fhir_payload({"resourceType": "Bundle", "entry": "nope"}) == []
    assert normalize_junction_payload(None) == []
    assert normalize_junction_payload({"orders": [{"results": [{"name": ""}]}]}) == []
    assert normalize_junction_payload({"weird": object()}) == []


def test_junction_result_normalizes_and_dedupes():
    payload = {
        "orders": [
            {
                "id": "ord_1",
                "results": [
                    {
                        "name": "Glucose",
                        "loinc": "2345-7",
                        "value": 92,
                        "unit": "mg/dL",
                        "min_range_value": 70,
                        "max_range_value": 99,
                        "timestamp": "2026-11-02T12:00:00Z",
                    },
                    {
                        "name": "Glucose",
                        "loinc": "2345-7",
                        "value": 92,
                        "unit": "mg/dL",
                        "timestamp": "2026-11-02T12:00:00Z",
                    },
                ],
            }
        ]
    }
    rows = normalize_junction_payload(payload)
    assert len(rows) == 1
    assert rows[0]["loinc"] == "2345-7"
    assert rows[0]["reference_range"] == "70-99"
    assert rows[0]["observed_at"] == "2026-11-02"


def test_dashboard_groups_cover_the_requested_healthkit_types():
    context = {
        "metrics": [
            {
                "id": "HKQuantityTypeIdentifierStepCount",
                "unit": "count",
                "latest": 9000,
                "avg_7d": 8000,
                "avg_30d": 7500,
                "trend": "up",
            }
        ],
        "sleep": {"last_hours": 7.2, "avg_7d": 7.1, "avg_30d": 6.8, "trend": "flat"},
        "mindful": {"minutes_7d": 20, "minutes_30d": 60, "trend": "up"},
        "workouts": {"count_7d": 3, "count_30d": 10, "minutes_7d": 90},
        "clinical": {"labs": [{"name": "A1c"}], "conditions": [{"name": "Hypertension"}]},
    }
    grouped = group_health_context(context)
    titles = [group["title"] for group in grouped["groups"]]
    assert titles == ["Activity", "Heart", "Blood", "Body Measurements", "Other"]
    flat = {item["id"]: item for group in grouped["groups"] for item in group["items"]}
    for identifier in CANONICAL_IDS:
        assert identifier in flat
    assert flat["HKQuantityTypeIdentifierStepCount"]["latest"] == 9000
    assert flat["HKQuantityTypeIdentifierStepCount"]["trend"] == "up"
    assert flat["HKQuantityTypeIdentifierHeartRate"]["present"] is False
    assert flat["HKWorkoutTypeIdentifier"]["latest"] == 3
    assert flat["HKCategoryTypeIdentifierSleepAnalysis"]["latest"] == 7.2
    assert flat["HKCategoryTypeIdentifierMindfulSession"]["avg_7d"] == 20
    assert "labs 1" in flat["HKClinicalTypeIdentifier"]["detail"]
    activity_ids = [item["id"] for item in grouped["groups"][0]["items"]]
    assert "HKQuantityTypeIdentifierActiveEnergyBurned" in activity_ids
    assert "HKQuantityTypeIdentifierDistanceCycling" in activity_ids
    heart_ids = [item["id"] for item in grouped["groups"][1]["items"]]
    assert "HKQuantityTypeIdentifierHeartRateVariabilitySDNN" in heart_ids
    assert "HKQuantityTypeIdentifierOxygenSaturation" in heart_ids
    blood_ids = [item["id"] for item in grouped["groups"][2]["items"]]
    assert "HKQuantityTypeIdentifierBloodGlucose" in blood_ids

    fuller = group_health_context(
        {
            "metrics": [
                {
                    "id": "HKQuantityTypeIdentifierDietaryCaffeine",
                    "unit": "mg",
                    "latest": 40,
                    "avg_7d": 30,
                    "avg_30d": 20,
                    "trend": "flat",
                },
                {
                    "id": "HKQuantityTypeIdentifierHeartRateVariabilityRMSSD",
                    "unit": "ms",
                    "latest": 35,
                    "avg_7d": 34,
                    "avg_30d": 33,
                    "trend": "flat",
                },
            ],
            "categories": [
                {"id": "HKCategoryTypeIdentifierHeadache", "latest": "severe", "count_30d": 3},
            ],
            "cycle": [
                {"id": "HKCategoryTypeIdentifierMenstrualFlow", "latest": "medium", "count_30d": 4},
            ],
            "workouts": {
                "activities": [{"activity": "cycling", "count": 2, "minutes": 80, "minutes_7d": 25}],
            },
        }
    )
    fuller_flat = {item["id"]: item for group in fuller["groups"] for item in group["items"]}
    titles = [group["title"] for group in fuller["groups"]]
    assert "Nutrition" in titles
    assert "Symptoms" in titles
    assert "Reproductive Health" in titles
    assert fuller_flat["HKQuantityTypeIdentifierDietaryCaffeine"]["latest"] == 40
    assert fuller_flat["HKQuantityTypeIdentifierHeartRateVariabilityRMSSD"]["latest"] == 35
    assert fuller_flat["HKCategoryTypeIdentifierHeadache"]["detail"] == "severe"
    assert fuller_flat["HKCategoryTypeIdentifierMenstrualFlow"]["detail"] == "medium"
    cycling = fuller_flat["workout-activity-cycling"]
    assert cycling["latest"] == 80
    assert cycling["avg_7d"] == 25
    assert cycling["avg_30d"] == 80
    assert cycling["unit"] == "min"
    assert cycling["detail"] == "2 sessions in 30 days"


def _member(tmp_path, monkeypatch):
    db_file = str(tmp_path / "records.db")
    audit_file = tmp_path / "audit.jsonl"
    monkeypatch.setenv("AUTH_DB_PATH", db_file)
    monkeypatch.setenv("CONSUMER_DB_PATH", db_file)
    monkeypatch.setenv("AUDIT_LOG_PATH", str(audit_file))
    monkeypatch.delenv("EPIC_CLIENT_ID", raising=False)
    monkeypatch.delenv("EPIC_CLIENT_SECRET", raising=False)
    monkeypatch.delenv("GREENWAY_CLIENT_ID", raising=False)
    monkeypatch.delenv("GREENWAY_CLIENT_SECRET", raising=False)
    monkeypatch.delenv("GREENWAY_TENANT_ID", raising=False)
    monkeypatch.delenv("GREENWAY_FHIR_BASE_URL", raising=False)
    monkeypatch.delenv("JUNCTION_API_KEY", raising=False)
    monkeypatch.delenv("VITAL_API_KEY", raising=False)
    monkeypatch.setenv("JUNCTION_ENV", "sandbox")
    email = f"records-{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "password": "strongpassword123", "name": "Records Member"},
    )
    assert reg.status_code == 200, reg.text
    headers = {"Authorization": f"Bearer {reg.json()['accessToken']}"}
    return headers, audit_file, db_file, reg.json()["user"]["id"]


def test_connections_degrade_without_credentials_and_sandbox_labs_reach_the_assistant(tmp_path, monkeypatch):
    headers, audit_file, db_file, user_id = _member(tmp_path, monkeypatch)
    listed = client.get("/api/connections", headers=headers)
    assert listed.status_code == 200
    ids = [row["id"] for row in listed.json()["providers"]]
    assert ids == ["apple_health", "hume", "quest", "labcorp", "greenway", "function_health", "epic"]
    epic = next(row for row in listed.json()["providers"] if row["id"] == "epic")
    assert epic["credentials_present"] is False
    greenway = next(row for row in listed.json()["providers"] if row["id"] == "greenway")
    assert greenway["credentials_present"] is False
    hume = next(row for row in listed.json()["providers"] if row["id"] == "hume")
    assert hume["mode"] == "device"

    missing = client.post("/api/connections/epic/start", headers=headers)
    assert missing.status_code == 200
    assert missing.json()["status"] == "needs_credentials"
    assert "EPIC_CLIENT_ID" in missing.json()["message"]

    missing_greenway = client.post("/api/connections/greenway/start", headers=headers)
    assert missing_greenway.status_code == 200
    assert missing_greenway.json()["status"] == "needs_credentials"
    assert "GREENWAY_CLIENT_ID" in missing_greenway.json()["message"]

    hume_start = client.post("/api/connections/hume/start", headers=headers)
    assert hume_start.status_code == 200
    assert hume_start.json()["status"] == "device"
    assert hume_start.json()["opens"] == "apple_health"

    function = client.post("/api/connections/function_health/start", headers=headers)
    assert function.status_code == 200
    assert function.json()["status"] == "unavailable"

    monkeypatch.setenv("JUNCTION_ENV", "production")
    blocked = client.post("/api/connections/quest/sync", headers=headers)
    assert blocked.status_code == 200
    assert blocked.json()["status"] == "needs_credentials"
    assert blocked.json()["observations"] == []

    monkeypatch.setenv("JUNCTION_ENV", "sandbox")
    synced = client.post("/api/connections/quest/sync", headers=headers)
    assert synced.status_code == 200, synced.text
    assert synced.json()["sample"] is True
    glucose = next(row for row in synced.json()["observations"] if row["loinc"] == "2345-7")
    assert glucose["value"] == "92"
    assert glucose["sample"] is True
    assert "access_token" not in synced.text

    answer = client.post(
        "/api/knowledge/query",
        json={"question": "What is my latest glucose?"},
        headers=headers,
    )
    assert answer.status_code == 200, answer.text
    text = answer.json()["answer"]
    assert "2345-7" in text
    assert "SANDBOX SAMPLE" in text
    apple = text.split("Known context:", 1)[0]
    assert "SANDBOX SAMPLE" not in apple
    assert "Apple Health summary" not in apple or "SANDBOX SAMPLE" not in apple.split("Apple Health summary:", 1)[-1].split("Known context:", 1)[0]

    audit = audit_file.read_text(encoding="utf-8") if audit_file.exists() else ""
    assert "Glucose" not in audit
    assert "2345-7" not in audit

    monkeypatch.setenv("JUNCTION_ENV", "production")
    gone = client.delete("/api/connections/quest", headers=headers)
    assert gone.status_code == 200
    empty = client.get("/api/labs/observations", headers=headers)
    assert empty.json()["observations"] == []

    deleted = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=headers)
    assert deleted.status_code == 200
    conn = sqlite3.connect(db_file)
    try:
        observations = conn.execute("SELECT COUNT(*) FROM lab_observations").fetchone()[0]
        accounts = conn.execute("SELECT COUNT(*) FROM connected_accounts WHERE user_id = ?", (user_id,)).fetchone()[0]
    finally:
        conn.close()
    assert observations == 0
    assert accounts == 0


def test_greenway_start_builds_pkce_url_against_greenway_auth(tmp_path, monkeypatch):
    headers, _audit, _db, _user = _member(tmp_path, monkeypatch)
    monkeypatch.setenv("GREENWAY_CLIENT_ID", "greenway-client")
    monkeypatch.setenv("GREENWAY_TENANT_ID", "clinic-tenant")
    monkeypatch.delenv("GREENWAY_CLIENT_SECRET", raising=False)

    started = client.post("/api/connections/greenway/start", headers=headers)
    assert started.status_code == 200, started.text
    url = started.json()["authorize_url"]
    state = started.json()["state"]
    assert state.startswith("greenway.")
    assert "auth-api.login.greenwayhealth.com/oauth2/auth-code" in url
    assert "greenway-client" in url
    assert "clinic-tenant" in url
    assert "code_challenge_method=S256" in url
    assert "launch%2Fpatient" in url or "launch/patient" in url


def test_epic_start_builds_pkce_url_and_complete_stores_normalized_labs(tmp_path, monkeypatch):
    headers, audit_file, _db, _user = _member(tmp_path, monkeypatch)
    monkeypatch.setenv("EPIC_CLIENT_ID", "sandbox-client")
    monkeypatch.delenv("EPIC_CLIENT_SECRET", raising=False)

    started = client.post("/api/connections/epic/start", headers=headers)
    assert started.status_code == 200, started.text
    url = started.json()["authorize_url"]
    assert "response_type=code" in url
    assert "code_challenge=" in url
    assert "code_challenge_method=S256" in url
    assert "aud=" in url
    assert "patient%2FObservation.read" in url or "patient/Observation.read" in url
    assert "offline_access" in url
    assert "sandbox-client" in url
    state = started.json()["state"]
    assert state.startswith("epic.")

    def fake_request(method, url, headers=None, body=None, form=None, timeout=12):
        if method == "POST":
            assert form["code"] == "auth-code"
            assert form["code_verifier"]
            assert "client_secret" not in form
            return 200, {"access_token": "secret-token", "patient": "patient-1", "refresh_token": "secret-refresh"}
        if "category=laboratory" in url:
            return 200, {"resourceType": "Bundle", "entry": [{"resource": GLUCOSE}]}
        if "/Condition" in url:
            return 200, {
                "resourceType": "Bundle",
                "entry": [{"resource": {"resourceType": "Condition", "code": {"text": "Hypertension"}}}],
            }
        return 200, {"resourceType": "Bundle", "entry": []}

    monkeypatch.setattr("services.records.smart.request_json", fake_request)
    monkeypatch.setattr("services.records.http_json.request_json", fake_request)
    done = client.post(
        "/api/connections/epic/complete",
        json={"code": "auth-code", "state": state},
        headers=headers,
    )
    assert done.status_code == 200, done.text
    assert done.json()["status"] == "connected"
    assert done.json()["observation_count"] == 1
    assert "secret-token" not in done.text
    assert "secret-refresh" not in done.text
    stored = client.get("/api/labs/observations", headers=headers)
    assert stored.json()["observations"][0]["loinc"] == "2345-7"
    assert stored.json()["observations"][0]["sample"] is False
    connections = client.get("/api/connections", headers=headers).json()["providers"]
    epic = next(row for row in connections if row["id"] == "epic")
    assert epic["connection"]["detail"]["clinical_summary"]["conditions"] == ["Hypertension"]
    assert "access_token" not in json.dumps(epic["connection"])
    sealed = sqlite3.connect(_db)
    try:
        detail = sealed.execute(
            "SELECT detail_json FROM connected_accounts WHERE provider = 'epic'"
        ).fetchone()[0]
    finally:
        sealed.close()
    assert "secret-token" not in detail
    assert "enc:v1:" in detail

    dashboard = client.get("/api/wearables/health-dashboard", headers=headers)
    assert dashboard.status_code == 200
    assert dashboard.json()["dashboard"]["groups"][0]["title"] == "Activity"

    audit = audit_file.read_text(encoding="utf-8")
    assert "secret-token" not in audit
    assert "Glucose" not in audit
    assert "secret-refresh" not in audit


def test_mindful_minutes_stay_in_the_health_brief():
    from services.health_context import render_health_brief, sanitize_health_context

    clean = sanitize_health_context(
        {"mindful": {"minutes_7d": 20, "minutes_30d": 60, "trend": "up", "waveform": [1, 2, 3]}}
    )
    assert clean["mindful"]["minutes_7d"] == 20
    assert "waveform" not in clean["mindful"]
    brief = render_health_brief(clean)
    assert "Mindful minutes" in brief
    assert "20" in brief


def test_records_brief_labels_sandbox_samples():
    text = render_records_brief(
        [
            {
                "name": "Glucose",
                "loinc": "2345-7",
                "value": "92",
                "unit": "mg/dL",
                "reference_range": "70-99",
                "observed_at": "2026-11-02",
                "sample": True,
            }
        ]
    )
    assert "SANDBOX SAMPLE" in text
    assert "LOINC 2345-7" in text
    assert "70-99" in text


def test_junction_sync_with_key_uses_api_and_does_not_invent_samples(tmp_path, monkeypatch):
    headers, _audit, _db, _user = _member(tmp_path, monkeypatch)
    monkeypatch.setenv("JUNCTION_API_KEY", "test-key")
    monkeypatch.setenv("JUNCTION_ENV", "sandbox")

    def fake_request(method, url, headers=None, body=None, form=None, timeout=12):
        assert headers["x-vital-api-key"] == "test-key"
        if "/v2/user/resolve/" in url and unquote(url).endswith(f"{_user}:labcorp"):
            return 404, {"message": "missing"}
        if url.endswith("/v2/user") and method == "POST":
            return 200, {"user_id": "vital-user"}
        if url.endswith("/v2/link/token"):
            assert body.get("filter_on_providers") == ["labcorp"]
            return 200, {"link_web_url": "https://link.example/sandbox", "link_token": "link-token"}
        if "/v3/order?" in url:
            return 200, {
                "orders": [
                    {
                        "id": "order-1",
                        "results": [
                            {
                                "name": "LDL",
                                "loinc": "2089-1",
                                "result": "110",
                                "unit": "mg/dL",
                                "min_range_value": 0,
                                "max_range_value": 100,
                                "timestamp": "2026-10-01",
                            }
                        ],
                    }
                ]
            }
        if url.endswith("/result"):
            return 200, {"results": []}
        return 500, {"message": "unexpected " + url}

    monkeypatch.setattr("services.records.junction.request_json", fake_request)
    started = client.post("/api/connections/labcorp/start", headers=headers)
    assert started.status_code == 200, started.text
    assert started.json()["link_url"] == "https://link.example/sandbox"
    assert "test-key" not in started.text
    synced = client.post("/api/connections/labcorp/sync", headers=headers)
    assert synced.status_code == 200, synced.text
    assert synced.json()["sample"] is False
    row = synced.json()["observations"][0]
    assert row["loinc"] == "2089-1"
    assert row["value"] == "110"
    assert row["reference_range"] == "0-100"
    assert row["provider"] == "labcorp"


def _connect_epic(monkeypatch, headers, reads):
    monkeypatch.setenv("EPIC_CLIENT_ID", "sandbox-client")
    started = client.post("/api/connections/epic/start", headers=headers)
    assert started.status_code == 200, started.text
    state = started.json()["state"]

    def fake_request(method, url, headers=None, body=None, form=None, timeout=12):
        return reads(method, url, headers, body, form)

    monkeypatch.setattr("services.records.smart.request_json", fake_request)
    done = client.post(
        "/api/connections/epic/complete",
        json={"code": "auth-code", "state": state},
        headers=headers,
    )
    assert done.status_code == 200, done.text
    return done


def test_failed_epic_sync_keeps_saved_labs(tmp_path, monkeypatch):
    headers, _audit, _db, _user = _member(tmp_path, monkeypatch)

    def reads(method, url, headers, body, form):
        if method == "POST":
            return 200, {"access_token": "secret-token", "patient": "patient-1", "refresh_token": "secret-refresh"}
        if "category=laboratory" in url:
            return 200, {"resourceType": "Bundle", "entry": [{"resource": GLUCOSE}]}
        return 200, {"resourceType": "Bundle", "entry": []}

    done = _connect_epic(monkeypatch, headers, reads)
    assert done.json()["observation_count"] == 1

    def failed(method, url, headers=None, body=None, form=None, timeout=12):
        return 500, {"message": "epic down"}

    monkeypatch.setattr("services.records.smart.request_json", failed)
    synced = client.post("/api/connections/epic/sync", headers=headers)
    assert synced.status_code == 200, synced.text
    assert synced.json()["status"] == "error"
    assert synced.json()["observations"][0]["loinc"] == "2345-7"


def test_epic_refresh_retries_once_and_persists_the_new_token(tmp_path, monkeypatch):
    headers, _audit, db_file, _user = _member(tmp_path, monkeypatch)
    calls = {"refresh": 0, "labs": 0}

    def reads(method, url, headers, body, form):
        if method == "POST":
            return 200, {"access_token": "secret-token", "patient": "patient-1", "refresh_token": "secret-refresh"}
        return 200, {"resourceType": "Bundle", "entry": []}

    _connect_epic(monkeypatch, headers, reads)

    def refreshing(method, url, headers=None, body=None, form=None, timeout=12):
        if method == "POST" and url.endswith("/token"):
            calls["refresh"] += 1
            assert form["refresh_token"] == "secret-refresh"
            return 200, {"access_token": "rotated-token", "refresh_token": "rotated-refresh"}
        if "category=laboratory" in url:
            calls["labs"] += 1
            if calls["labs"] == 1:
                return 401, {"message": "expired"}
            return 200, {"resourceType": "Bundle", "entry": [{"resource": GLUCOSE}]}
        return 200, {"resourceType": "Bundle", "entry": []}

    monkeypatch.setattr("services.records.smart.request_json", refreshing)
    synced = client.post("/api/connections/epic/sync", headers=headers)
    assert synced.status_code == 200, synced.text
    assert synced.json()["status"] == "connected"
    assert calls["refresh"] == 1
    conn = sqlite3.connect(db_file)
    try:
        detail = conn.execute("SELECT detail_json FROM connected_accounts WHERE provider = 'epic'").fetchone()[0]
    finally:
        conn.close()
    assert "rotated-token" not in detail
    assert "secret-refresh" not in detail
    from services.records.token_crypto import decrypt_secret
    sealed = json.loads(detail)
    assert decrypt_secret(sealed["access_token"]) == "rotated-token"
    assert decrypt_secret(sealed["refresh_token"]) == "rotated-refresh"


def test_epic_disconnect_revokes_the_refresh_token(tmp_path, monkeypatch):
    headers, _audit, _db, _user = _member(tmp_path, monkeypatch)
    revoked = {"url": None}

    def reads(method, url, headers=None, body=None, form=None, timeout=12):
        if method == "POST" and form and form.get("token"):
            revoked["url"] = url
            return 200, {}
        if method == "POST":
            return 200, {"access_token": "secret-token", "patient": "patient-1", "refresh_token": "secret-refresh"}
        return 200, {"resourceType": "Bundle", "entry": []}

    _connect_epic(monkeypatch, headers, reads)
    monkeypatch.setattr("services.records.smart.request_json", reads)
    gone = client.delete("/api/connections/epic", headers=headers)
    assert gone.status_code == 200, gone.text
    assert gone.json()["revoked"] is True
    assert revoked["url"].endswith("/revoke")


def test_quest_orders_are_not_stored_as_labcorp(tmp_path, monkeypatch):
    headers, _audit, _db, user_id = _member(tmp_path, monkeypatch)
    monkeypatch.setenv("JUNCTION_API_KEY", "test-key")
    monkeypatch.setenv("JUNCTION_ENV", "sandbox")

    def fake_request(method, url, headers=None, body=None, form=None, timeout=12):
        if "/v2/user/resolve/" in url:
            assert unquote(url).endswith(f"{user_id}:labcorp")
            return 404, {}
        if url.endswith("/v2/user"):
            assert body["client_user_id"].endswith(":labcorp")
            return 200, {"user_id": "vital-labcorp"}
        if url.endswith("/v2/link/token"):
            return 200, {"link_web_url": "https://link.example/sandbox"}
        if "/v3/order?" in url:
            return 200, {
                "orders": [
                    {"id": "quest-order", "lab": {"slug": "quest"}, "results": [{"name": "LDL", "loinc": "2089-1", "result": "1"}]},
                    {"id": "labcorp-order", "lab": {"slug": "labcorp"}, "results": [{"name": "HDL", "loinc": "2085-9", "result": "50"}]},
                ]
            }
        return 200, {"results": []}

    monkeypatch.setattr("services.records.junction.request_json", fake_request)
    started = client.post("/api/connections/labcorp/start", headers=headers)
    assert started.status_code == 200, started.text
    synced = client.post("/api/connections/labcorp/sync", headers=headers)
    assert synced.status_code == 200, synced.text
    loincs = {row["loinc"] for row in synced.json()["observations"]}
    assert loincs == {"2085-9"}


def test_junction_sync_reuses_the_stored_user_instead_of_an_empty_new_one(tmp_path, monkeypatch):
    headers, _audit, _db, _user = _member(tmp_path, monkeypatch)
    monkeypatch.setenv("JUNCTION_API_KEY", "test-key")
    monkeypatch.setenv("JUNCTION_ENV", "sandbox")
    calls = {"resolve": 0, "orders": []}

    def fake_request(method, url, headers=None, body=None, form=None, timeout=12):
        if "/v2/user/resolve/" in url:
            calls["resolve"] += 1
            if calls["resolve"] == 1:
                return 404, {}
            return 200, {"user_id": "vital-empty"}
        if url.endswith("/v2/user") and method == "POST":
            return 200, {"user_id": "vital-with-orders"}
        if url.endswith("/v2/link/token"):
            return 200, {"link_web_url": "https://link.example/sandbox"}
        if "/v3/order?" in url:
            calls["orders"].append(unquote(url))
            if "vital-empty" in url:
                return 200, {"orders": []}
            return 200, {
                "orders": [
                    {
                        "id": "order-1",
                        "results": [{"name": "LDL", "loinc": "2089-1", "result": "110", "unit": "mg/dL"}],
                    }
                ]
            }
        if url.endswith("/result"):
            return 200, {"results": []}
        return 500, {"message": "unexpected " + url}

    monkeypatch.setattr("services.records.junction.request_json", fake_request)
    started = client.post("/api/connections/labcorp/start", headers=headers)
    assert started.status_code == 200, started.text
    first = client.post("/api/connections/labcorp/sync", headers=headers)
    assert first.status_code == 200, first.text
    assert first.json()["observations"][0]["loinc"] == "2089-1"
    second = client.post("/api/connections/labcorp/sync", headers=headers)
    assert second.status_code == 200, second.text
    assert {row["loinc"] for row in second.json()["observations"]} == {"2089-1"}
    assert calls["resolve"] == 1
    assert calls["orders"]
    assert all("vital-with-orders" in url for url in calls["orders"])


def test_epic_reconnect_keeps_clinical_summary_and_labs_when_fhir_fails(tmp_path, monkeypatch):
    headers, _audit, _db, _user = _member(tmp_path, monkeypatch)

    def reads(method, url, headers, body, form):
        if method == "POST":
            return 200, {"access_token": "secret-token", "patient": "patient-1", "refresh_token": "secret-refresh"}
        if "category=laboratory" in url:
            return 200, {"resourceType": "Bundle", "entry": [{"resource": GLUCOSE}]}
        if "/Condition" in url:
            return 200, {
                "resourceType": "Bundle",
                "entry": [{"resource": {"resourceType": "Condition", "code": {"text": "Hypertension"}}}],
            }
        return 200, {"resourceType": "Bundle", "entry": []}

    done = _connect_epic(monkeypatch, headers, reads)
    assert done.json()["status"] == "connected"

    def failed(method, url, headers=None, body=None, form=None, timeout=12):
        if method == "POST" and form and form.get("grant_type") == "authorization_code":
            return 200, {"access_token": "new-token", "patient": "patient-1", "refresh_token": "new-refresh"}
        return 503, {"message": "epic down"}

    started = client.post("/api/connections/epic/start", headers=headers)
    assert started.status_code == 200, started.text
    monkeypatch.setattr("services.records.smart.request_json", failed)
    again = client.post(
        "/api/connections/epic/complete",
        json={"code": "auth-code-2", "state": started.json()["state"]},
        headers=headers,
    )
    assert again.status_code == 200, again.text
    body = again.json()
    assert body["status"] == "error"
    assert body["connection"]["detail"]["clinical_summary"]["conditions"] == ["Hypertension"]
    assert "new-token" not in again.text
    stored = client.get("/api/labs/observations", headers=headers)
    assert stored.json()["observations"][0]["loinc"] == "2345-7"


def test_account_deletion_revokes_the_epic_grant(tmp_path, monkeypatch):
    headers, _audit, db_file, user_id = _member(tmp_path, monkeypatch)
    revoked_hints = []

    def reads(method, url, headers=None, body=None, form=None, timeout=12):
        if method == "POST" and form and form.get("token"):
            revoked_hints.append(form.get("token_type_hint"))
            return 200, {}
        if method == "POST":
            return 200, {"access_token": "secret-token", "patient": "patient-1", "refresh_token": "secret-refresh"}
        return 200, {"resourceType": "Bundle", "entry": []}

    _connect_epic(monkeypatch, headers, reads)
    monkeypatch.setattr("services.records.smart.request_json", reads)
    deleted = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=headers)
    assert deleted.status_code == 200, deleted.text
    assert revoked_hints == ["refresh_token", "access_token"]
    conn = sqlite3.connect(db_file)
    try:
        accounts = conn.execute(
            "SELECT COUNT(*) FROM connected_accounts WHERE user_id = ?",
            (user_id,),
        ).fetchone()[0]
    finally:
        conn.close()
    assert accounts == 0
