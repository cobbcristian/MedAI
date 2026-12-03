"""Ingest and normalization for Health dashboard groups and external records."""
import json
import os
import sqlite3
import uuid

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


def _member(tmp_path, monkeypatch):
    db_file = str(tmp_path / "records.db")
    audit_file = tmp_path / "audit.jsonl"
    monkeypatch.setenv("AUTH_DB_PATH", db_file)
    monkeypatch.setenv("CONSUMER_DB_PATH", db_file)
    monkeypatch.setenv("AUDIT_LOG_PATH", str(audit_file))
    monkeypatch.delenv("EPIC_CLIENT_ID", raising=False)
    monkeypatch.delenv("EPIC_CLIENT_SECRET", raising=False)
    monkeypatch.delenv("JUNCTION_API_KEY", raising=False)
    monkeypatch.delenv("VITAL_API_KEY", raising=False)
    monkeypatch.delenv("RECORDS_TOKEN_KEY", raising=False)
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
    assert ids == ["apple_health", "quest", "labcorp", "function_health", "epic"]
    epic = next(row for row in listed.json()["providers"] if row["id"] == "epic")
    assert epic["credentials_present"] is False

    missing = client.post("/api/connections/epic/start", headers=headers)
    assert missing.status_code == 200
    assert missing.json()["status"] == "needs_credentials"
    assert "EPIC_CLIENT_ID" in missing.json()["message"]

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
    if "Apple Health summary" in text:
        before, after = text.split("Apple Health summary", 1)
        assert "SANDBOX SAMPLE" in before
        assert "SANDBOX SAMPLE" not in after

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


def _epic_detail(db_file: str, user_id: str) -> str:
    conn = sqlite3.connect(db_file)
    try:
        row = conn.execute(
            "SELECT detail_json FROM connected_accounts WHERE user_id = ? AND provider = 'epic'",
            (user_id,),
        ).fetchone()
    finally:
        conn.close()
    return row[0] if row else ""


def _token_key(monkeypatch) -> None:
    from cryptography.fernet import Fernet

    monkeypatch.setenv("RECORDS_TOKEN_KEY", Fernet.generate_key().decode())


def test_epic_start_builds_pkce_url_and_complete_stores_normalized_labs(tmp_path, monkeypatch):
    headers, audit_file, db_file, user_id = _member(tmp_path, monkeypatch)
    monkeypatch.setenv("EPIC_CLIENT_ID", "sandbox-client")
    monkeypatch.delenv("EPIC_CLIENT_SECRET", raising=False)
    _token_key(monkeypatch)

    started = client.post("/api/connections/epic/start", headers=headers)
    assert started.status_code == 200, started.text
    url = started.json()["authorize_url"]
    assert "response_type=code" in url
    assert "code_challenge=" in url
    assert "code_challenge_method=S256" in url
    assert "offline_access" in url
    assert "aud=" in url
    assert "patient%2FObservation.read" in url or "patient/Observation.read" in url
    assert "sandbox-client" in url
    state = started.json()["state"]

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
    stored_detail = _epic_detail(db_file, user_id)
    assert "secret-token" not in stored_detail
    assert "secret-refresh" not in stored_detail
    assert "access_token_enc" in stored_detail
    assert "refresh_token_enc" in stored_detail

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
        if url.endswith("/v2/user/resolve/" + _user + ":labcorp"):
            return 404, {"message": "missing"}
        if url.endswith("/v2/user") and method == "POST":
            assert body["client_user_id"].endswith(":labcorp")
            return 200, {"user_id": "vital-user"}
        if url.endswith("/v2/link/token"):
            assert body["filter_on_providers"] == ["labcorp"]
            return 200, {"link_web_url": "https://link.example/sandbox", "link_token": "link-token"}
        if "/v3/order?" in url:
            assert "user_id=vital-user" in url
            return 200, {
                "orders": [
                    {
                        "id": "order-1",
                        "lab": {"slug": "labcorp"},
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
                    },
                    {
                        "id": "order-2",
                        "lab": {"slug": "quest"},
                        "results": [
                            {
                                "name": "Glucose",
                                "loinc": "2345-7",
                                "result": "140",
                                "unit": "mg/dL",
                                "timestamp": "2026-10-01",
                            }
                        ],
                    },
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
    assert [item["loinc"] for item in synced.json()["observations"]] == ["2089-1"]


def test_junction_sync_reuses_the_stored_user_instead_of_an_empty_new_one(tmp_path, monkeypatch):
    headers, _audit, _db, user_id = _member(tmp_path, monkeypatch)
    monkeypatch.setenv("JUNCTION_API_KEY", "test-key")
    monkeypatch.setenv("JUNCTION_ENV", "sandbox")
    from consumer_store import replace_lab_observations, upsert_connected_account

    replace_lab_observations(
        user_id,
        "quest",
        [{"name": "Glucose", "loinc": "2345-7", "value": "92", "unit": "mg/dL", "observed_at": "2026-10-01", "source": "junction"}],
    )
    upsert_connected_account(user_id, "quest", "connected", "live", "vital-old", {"aggregator": "junction"})
    seen = []

    def fake_request(method, url, headers=None, body=None, form=None, timeout=12):
        seen.append(url)
        if "/v2/user" in url:
            return 200, {"user_id": "vital-new"}
        if "user_id=vital-new" in url:
            return 200, {"orders": []}
        if "user_id=vital-old" in url:
            return 200, {
                "orders": [
                    {
                        "id": "order-old",
                        "lab": {"slug": "quest"},
                        "results": [{"name": "Glucose", "loinc": "2345-7", "result": "92", "unit": "mg/dL", "timestamp": "2026-10-01"}],
                    }
                ]
            }
        return 200, {"results": []}

    monkeypatch.setattr("services.records.junction.request_json", fake_request)
    synced = client.post("/api/connections/quest/sync", headers=headers)
    assert synced.status_code == 200, synced.text
    assert synced.json()["status"] == "connected"
    assert [row["loinc"] for row in synced.json()["observations"]] == ["2345-7"]
    assert all("/v2/user" not in url for url in seen)
    assert any("user_id=vital-old" in url for url in seen)


def test_epic_sync_keeps_stored_labs_when_fhir_fails(tmp_path, monkeypatch):
    headers, _audit, _db, _user = _member(tmp_path, monkeypatch)
    monkeypatch.setenv("EPIC_CLIENT_ID", "sandbox-client")
    _token_key(monkeypatch)
    started = client.post("/api/connections/epic/start", headers=headers)
    state = started.json()["state"]

    def fake_request(method, url, headers=None, body=None, form=None, timeout=12):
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

    monkeypatch.setattr("services.records.smart.request_json", fake_request)
    done = client.post("/api/connections/epic/complete", json={"code": "auth-code", "state": state}, headers=headers)
    assert done.status_code == 200, done.text
    assert done.json()["observation_count"] == 1

    def failing_request(method, url, headers=None, body=None, form=None, timeout=12):
        return 500, {"message": "upstream down"}

    monkeypatch.setattr("services.records.smart.request_json", failing_request)
    synced = client.post("/api/connections/epic/sync", headers=headers)
    assert synced.status_code == 200, synced.text
    assert synced.json()["status"] == "error"
    rows = synced.json()["observations"]
    assert [row["loinc"] for row in rows] == ["2345-7"]
    connections = client.get("/api/connections", headers=headers).json()["providers"]
    epic = next(row for row in connections if row["id"] == "epic")
    assert epic["connection"]["detail"]["clinical_summary"]["conditions"] == ["Hypertension"]


HEART_RATE = {
    "resourceType": "Observation",
    "status": "final",
    "effectiveDateTime": "2026-11-03",
    "code": {"coding": [{"system": "http://loinc.org", "code": "8867-4", "display": "Heart rate"}]},
    "valueQuantity": {"value": 72, "unit": "/min"},
}

HDL = {
    "resourceType": "Observation",
    "status": "final",
    "effectiveDateTime": "2026-11-04",
    "code": {"coding": [{"system": "http://loinc.org", "code": "2085-9", "display": "HDL"}]},
    "valueQuantity": {"value": 55, "unit": "mg/dL"},
}


def test_epic_sync_keeps_stored_labs_when_one_observation_query_fails(tmp_path, monkeypatch):
    headers, _audit, _db, _user = _member(tmp_path, monkeypatch)
    monkeypatch.setenv("EPIC_CLIENT_ID", "sandbox-client")
    _token_key(monkeypatch)
    started = client.post("/api/connections/epic/start", headers=headers)
    state = started.json()["state"]

    def fake_request(method, url, headers=None, body=None, form=None, timeout=12):
        if method == "POST":
            return 200, {"access_token": "secret-token", "patient": "patient-1", "refresh_token": "secret-refresh"}
        if "category=laboratory" in url:
            return 200, {"resourceType": "Bundle", "entry": [{"resource": GLUCOSE}]}
        if "category=vital-signs" in url:
            return 200, {"resourceType": "Bundle", "entry": [{"resource": HEART_RATE}]}
        if "/Condition" in url:
            return 200, {
                "resourceType": "Bundle",
                "entry": [{"resource": {"resourceType": "Condition", "code": {"text": "Hypertension"}}}],
            }
        return 200, {"resourceType": "Bundle", "entry": []}

    monkeypatch.setattr("services.records.smart.request_json", fake_request)
    done = client.post("/api/connections/epic/complete", json={"code": "auth-code", "state": state}, headers=headers)
    assert done.status_code == 200, done.text
    assert done.json()["observation_count"] == 2

    def partial_request(method, url, headers=None, body=None, form=None, timeout=12):
        if "category=laboratory" in url:
            return 200, {"resourceType": "Bundle", "entry": [{"resource": HDL}]}
        if "category=vital-signs" in url:
            return 500, {"message": "vitals down"}
        return 200, {"resourceType": "Bundle", "entry": []}

    monkeypatch.setattr("services.records.smart.request_json", partial_request)
    synced = client.post("/api/connections/epic/sync", headers=headers)
    assert synced.status_code == 200, synced.text
    assert synced.json()["status"] == "error"
    loincs = sorted(row["loinc"] for row in synced.json()["observations"])
    assert loincs == ["2345-7", "8867-4"]
    connections = client.get("/api/connections", headers=headers).json()["providers"]
    epic = next(row for row in connections if row["id"] == "epic")
    assert epic["connection"]["detail"]["clinical_summary"]["conditions"] == ["Hypertension"]


def test_epic_reconnect_keeps_clinical_summary_when_fhir_fails(tmp_path, monkeypatch):
    headers, _audit, _db, _user = _member(tmp_path, monkeypatch)
    monkeypatch.setenv("EPIC_CLIENT_ID", "sandbox-client")
    _token_key(monkeypatch)
    started = client.post("/api/connections/epic/start", headers=headers)
    state = started.json()["state"]

    def fake_request(method, url, headers=None, body=None, form=None, timeout=12):
        if method == "POST":
            return 200, {"access_token": "secret-token", "patient": "patient-1", "refresh_token": "secret-refresh"}
        if "category=laboratory" in url:
            return 200, {"resourceType": "Bundle", "entry": [{"resource": GLUCOSE}]}
        if "category=vital-signs" in url:
            return 200, {"resourceType": "Bundle", "entry": []}
        if "/Condition" in url:
            return 200, {
                "resourceType": "Bundle",
                "entry": [{"resource": {"resourceType": "Condition", "code": {"text": "Hypertension"}}}],
            }
        return 200, {"resourceType": "Bundle", "entry": []}

    monkeypatch.setattr("services.records.smart.request_json", fake_request)
    done = client.post("/api/connections/epic/complete", json={"code": "auth-code", "state": state}, headers=headers)
    assert done.status_code == 200, done.text
    assert done.json()["status"] == "connected"

    again = client.post("/api/connections/epic/start", headers=headers)
    next_state = again.json()["state"]

    def failing_request(method, url, headers=None, body=None, form=None, timeout=12):
        if method == "POST":
            return 200, {"access_token": "secret-token-2", "patient": "patient-1", "refresh_token": "secret-refresh-2"}
        return 500, {"message": "upstream down"}

    monkeypatch.setattr("services.records.smart.request_json", failing_request)
    failed = client.post(
        "/api/connections/epic/complete",
        json={"code": "auth-code", "state": next_state},
        headers=headers,
    )
    assert failed.status_code == 200, failed.text
    assert failed.json()["status"] == "error"
    rows = client.get("/api/labs/observations", headers=headers).json()["observations"]
    assert [row["loinc"] for row in rows] == ["2345-7"]
    connections = client.get("/api/connections", headers=headers).json()["providers"]
    epic = next(row for row in connections if row["id"] == "epic")
    assert epic["connection"]["detail"]["clinical_summary"]["conditions"] == ["Hypertension"]
    assert "secret-token" not in failed.text


def _connect_epic(monkeypatch, headers):
    started = client.post("/api/connections/epic/start", headers=headers)
    assert started.status_code == 200, started.text
    state = started.json()["state"]

    def fake_request(method, url, headers=None, body=None, form=None, timeout=12):
        if method == "POST":
            return 200, {"access_token": "secret-token", "patient": "patient-1", "refresh_token": "secret-refresh"}
        if "category=laboratory" in url:
            return 200, {"resourceType": "Bundle", "entry": [{"resource": GLUCOSE}]}
        return 200, {"resourceType": "Bundle", "entry": []}

    monkeypatch.setattr("services.records.smart.request_json", fake_request)
    done = client.post("/api/connections/epic/complete", json={"code": "auth-code", "state": state}, headers=headers)
    assert done.status_code == 200, done.text
    return done


def test_epic_without_token_key_drops_tokens_and_keeps_labs(tmp_path, monkeypatch):
    headers, _audit, db_file, user_id = _member(tmp_path, monkeypatch)
    monkeypatch.setenv("EPIC_CLIENT_ID", "sandbox-client")
    monkeypatch.delenv("RECORDS_TOKEN_KEY", raising=False)
    done = _connect_epic(monkeypatch, headers)
    assert done.json()["observation_count"] == 1
    stored = _epic_detail(db_file, user_id)
    assert "secret-token" not in stored
    assert "secret-refresh" not in stored
    assert "access_token" not in stored
    assert "access_token_enc" not in stored
    synced = client.post("/api/connections/epic/sync", headers=headers)
    assert synced.json()["status"] == "needs_connection"
    rows = client.get("/api/labs/observations", headers=headers).json()["observations"]
    assert [row["loinc"] for row in rows] == ["2345-7"]


def test_epic_disconnect_and_account_deletion_revoke_the_grant(tmp_path, monkeypatch):
    headers, audit_file, db_file, user_id = _member(tmp_path, monkeypatch)
    monkeypatch.setenv("EPIC_CLIENT_ID", "sandbox-client")
    _token_key(monkeypatch)
    _connect_epic(monkeypatch, headers)
    stored = _epic_detail(db_file, user_id)
    assert "secret-token" not in stored
    assert "access_token_enc" in stored

    revoked = []

    def recording(method, url, headers=None, body=None, form=None, timeout=12):
        revoked.append({"method": method, "url": url, "form": form or {}})
        return 200, {}

    monkeypatch.setattr("services.records.smart.request_json", recording)
    gone = client.delete("/api/connections/epic", headers=headers)
    assert gone.status_code == 200, gone.text
    hints = {call["form"].get("token_type_hint"): call["form"].get("token") for call in revoked}
    assert hints.get("refresh_token") == "secret-refresh"
    assert hints.get("access_token") == "secret-token"
    assert all(call["url"].endswith("/oauth2/revoke") for call in revoked)
    assert _epic_detail(db_file, user_id) == ""
    audit = audit_file.read_text(encoding="utf-8") if audit_file.exists() else ""
    assert "secret-token" not in audit
    assert "secret-refresh" not in audit

    _connect_epic(monkeypatch, headers)
    revoked.clear()

    def failing(method, url, headers=None, body=None, form=None, timeout=12):
        revoked.append(url)
        raise RuntimeError("revoke unreachable")

    monkeypatch.setattr("services.records.smart.request_json", failing)
    deleted = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=headers)
    assert deleted.status_code == 200, deleted.text
    assert revoked
    assert _epic_detail(db_file, user_id) == ""


def test_plaintext_epic_tokens_are_sealed_on_read(tmp_path, monkeypatch):
    headers, _audit, db_file, user_id = _member(tmp_path, monkeypatch)
    _token_key(monkeypatch)
    client.get("/api/connections", headers=headers)
    conn = sqlite3.connect(db_file)
    try:
        conn.execute(
            """
            INSERT INTO connected_accounts (user_id, provider, status, mode, external_id, detail_json, updated_at)
            VALUES (?, 'epic', 'connected', 'live', 'patient-1', ?, '2026-01-01T00:00:00+00:00')
            """,
            (
                user_id,
                json.dumps(
                    {
                        "access_token": "secret-token",
                        "refresh_token": "secret-refresh",
                        "clinical_summary": {"conditions": ["Hypertension"]},
                    }
                ),
            ),
        )
        conn.commit()
    finally:
        conn.close()

    from consumer_store import get_connected_account

    account = get_connected_account(user_id, "epic")
    assert account["detail"]["access_token"] == "secret-token"
    assert account["detail"]["clinical_summary"]["conditions"] == ["Hypertension"]
    stored = _epic_detail(db_file, user_id)
    assert "secret-token" not in stored
    assert "secret-refresh" not in stored
    assert "access_token_enc" in stored
    assert "Hypertension" in stored
    listed = client.get("/api/connections", headers=headers).json()["providers"]
    epic = next(row for row in listed if row["id"] == "epic")
    dumped = json.dumps(epic["connection"])
    assert "secret-token" not in dumped
    assert "access_token_enc" not in dumped
