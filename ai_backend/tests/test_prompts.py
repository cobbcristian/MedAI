"""Offline tests for the shared MedAI prompt and the answer path (no network)."""
import os
import sys
from types import SimpleNamespace

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from fastapi.testclient import TestClient

import main_simple
from services import prompts
from services.prompts import (
    MEDAI_SYSTEM_PROMPT,
    build_user_context,
    find_banned_phrases,
    strip_boilerplate,
    strip_json_boilerplate,
)

client = TestClient(main_simple.app)


_CACHED_HEADERS = {}


def _headers():
    # Log in via the auth module directly so the HTTP login rate limiter is not consumed.
    if not _CACHED_HEADERS:
        import auth
        res = auth.login_user("patient@medai.com", "demo123")
        assert res is not None
        _CACHED_HEADERS["Authorization"] = f"Bearer {res['accessToken']}"
    return _CACHED_HEADERS
    r = client.post("/api/auth/login", json={"email": "patient@medai.com", "password": "demo123"})
    assert r.status_code == 200
    _CACHED_HEADERS.update({"Authorization": f"Bearer {r.json()['accessToken']}"})
    return _CACHED_HEADERS


def test_prompt_has_key_rules():
    p = MEDAI_SYSTEM_PROMPT
    assert "most likely causes" in p.lower()
    assert "usual adult doses" in p
    assert "911" in p
    # contextual red-flag logic, not keyword matching
    assert "never from keywords" in p
    assert "where I got punched" in p
    # banned phrases are listed as things NOT to say
    assert "I'm not a doctor" in p


def test_strip_boilerplate_removes_disclaimers_and_filler():
    text = (
        "I'm not a doctor, but here is what I know. Take ibuprofen 400 mg every 6-8 hours with food. "
        "This is not medical advice. Please consult a healthcare professional."
    )
    out = strip_boilerplate(text)
    assert "not a doctor" not in out.lower()
    assert "not medical advice" not in out.lower()
    assert "consult a healthcare professional" not in out.lower()
    assert "ibuprofen 400 mg" in out


def test_strip_boilerplate_drops_the_disclaimer_and_keeps_the_clinical_remainder():
    text = (
        "Please consult a doctor, this is not medical advice, but take lisinopril 10 mg every morning "
        "for blood pressure."
    )
    out = strip_boilerplate(text)
    assert "not medical advice" not in out.lower()
    assert "consult a doctor" not in out.lower()
    assert "lisinopril 10 mg" in out


def test_strip_boilerplate_keeps_specific_referrals():
    text = "See your doctor if the fever is above 102 F or lasts more than 3 days."
    assert strip_boilerplate(text) == text
    assert find_banned_phrases(text) == []


def test_strip_json_drops_disclaimer_keys():
    data = {"recommendations": ["Take X. This is not medical advice."], "disclaimer": "boilerplate"}
    out = strip_json_boilerplate(data)
    assert "disclaimer" not in out
    assert "not medical advice" not in out["recommendations"][0].lower()


def test_build_user_context_uses_profile_labs_and_wearables():
    ctx = build_user_context(
        {"age": 52, "medications": ["warfarin"], "allergies": "penicillin"},
        [{"panel_name": "Lipids", "collected_at": "2026-11-01", "biomarkers": [
            {"name": "LDL", "value": "165", "unit": "mg/dL", "reference_range": "<100", "status": "high"}]}],
        [{"recorded_date": "2026-12-01", "steps": 4000, "heart_rate_resting": 61, "sleep_hours": 6.5}],
    )
    assert "warfarin" in ctx and "penicillin" in ctx
    assert "LDL: 165 mg/dL" in ctx
    assert "resting HR 61" in ctx
    assert build_user_context() == ""


class _FakeCompletions:
    def __init__(self, text):
        self.text = text
        self.calls = []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=self.text))])


def _install_fake(monkeypatch, text):
    svc = main_simple._get_medical_knowledge_service()
    fake = _FakeCompletions(text)
    monkeypatch.setattr(svc, "_client", SimpleNamespace(chat=SimpleNamespace(completions=fake)))
    return fake


def test_knowledge_query_uses_shared_prompt_context_and_strips(monkeypatch):
    fake = _install_fake(
        monkeypatch,
        "Ibuprofen 400 mg every 6-8 hours with food, max 1,200 mg/day OTC. This is not medical advice.",
    )
    r = client.post(
        "/api/knowledge/query",
        json={"question": "What dose of ibuprofen for back pain?", "context": {"age": 40, "medications": ["lisinopril"]}},
        headers=_headers(),
    )
    assert r.status_code == 200
    body = r.json()
    assert "not medical advice" not in body["answer"].lower()
    assert "Ibuprofen 400 mg" in body["answer"]
    assert body.get("disclaimer", "") == ""
    sent = fake.calls[0]["messages"]
    assert sent[0]["role"] == "system" and "MedAI" in sent[0]["content"]
    assert "lisinopril" in sent[-1]["content"]
    assert "ibuprofen" in sent[-1]["content"].lower()


def test_knowledge_query_without_key_does_not_crash(monkeypatch):
    svc = main_simple._get_medical_knowledge_service()
    monkeypatch.setattr(svc, "_client", None)
    r = client.post("/api/knowledge/query", json={"question": "Is 165 LDL bad?"}, headers=_headers())
    assert r.status_code == 200
    assert r.json()["answer"]


def test_copilot_messages_carry_clinician_system_prompt():
    import inspect
    from services import doctor_copilot
    src = inspect.getsource(doctor_copilot)
    assert src.count("clinician_system_message()") >= 15
    assert "not medical advice" not in src.lower()


def test_no_live_path_disclaimer_strings():
    import inspect
    from services import medical_knowledge_service
    for mod in (main_simple, medical_knowledge_service):
        src = inspect.getsource(mod).lower()
        assert "this is not medical advice" not in src
        assert "consult a licensed healthcare provider" not in src
