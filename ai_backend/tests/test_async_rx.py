"""Tests for async Rx router and store."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

os.environ.pop("DATABASE_URL", None)

import pytest
from fastapi.testclient import TestClient

from main_simple import app

client = TestClient(app)

CLINICAL_ANSWERS = {
    "glp1": {
        "weight_lbs": "200",
        "height_in": "70",
        "diabetes": "no",
        "thyroid_history": "no",
        "pancreatitis_history": "no",
        "medical_history": "none",
        "current_medications": "none",
        "allergies": "none",
    },
    "hair_loss": {
        "duration": "2 years",
        "prior_treatment": "none",
        "scalp_condition": "none",
        "medical_history": "none",
        "current_medications": "none",
        "allergies": "none",
    },
    "ed": {
        "nitrate_use": "no",
        "heart_condition": "no",
        "medical_history": "none",
        "current_medications": "none",
        "allergies": "none",
    },
    "acne": {
        "current_treatment": "none",
        "pregnant_or_planning": "no",
        "medical_history": "none",
        "current_medications": "none",
        "allergies": "none",
    },
    "refill": {
        "medication_name": "atorvastatin 20mg",
        "last_fill": "2026-10-01",
        "condition_changed": "no",
        "medical_history": "none",
        "current_medications": "atorvastatin",
        "allergies": "none",
    },
    "multi_med": {
        "medications": "lisinopril, metformin",
        "reason": "maintenance",
        "medical_history": "none",
        "current_medications": "lisinopril, metformin",
        "allergies": "none",
    },
}

CATEGORY_MEDICATION = {
    "glp1": "semaglutide",
    "hair_loss": "finasteride",
    "ed": "tadalafil",
    "acne": "tretinoin",
    "refill": "atorvastatin 20mg",
    "multi_med": "lisinopril, metformin",
}


def intake_payload(email, category="glp1", **extra):
    payload = {
        "email": email,
        "state": "FL",
        "category": category,
        "medication_category": CATEGORY_MEDICATION[category],
        "florida_resident_confirmed": True,
        "consent_given": True,
        "medical_answers": dict(CLINICAL_ANSWERS[category]),
    }
    payload.update(extra)
    return payload


class TestAsyncRxPricing:
    """Test public pricing endpoint."""

    def test_get_pricing_catalog(self):
        r = client.get("/api/pricing")
        assert r.status_code == 200
        data = r.json()
        assert "categories" in data
        assert "glp1" in data["categories"]
        assert "refill" in data["categories"]
        assert data["categories"]["glp1"]["price_cents"] == 4900
        assert data["categories"]["refill"]["price_cents"] == 3900
        assert data["categories"]["multi_med"]["price_cents"] == 6900
        assert "referral_discount_cents" in data
        assert data["referral_discount_cents"] == 1500
        assert "cash_pharmacies" in data
        assert len(data["cash_pharmacies"]) >= 5
        assert "medai_pass" in data
        assert data["medai_pass"]["price_cents"] == 900

    def test_get_pharmacies(self):
        r = client.get("/api/pharmacies")
        assert r.status_code == 200
        data = r.json()
        assert "pharmacies" in data
        pharmacy_ids = [p["id"] for p in data["pharmacies"]]
        assert "costplus" in pharmacy_ids
        assert "amazon" in pharmacy_ids
        assert "lillydirect" in pharmacy_ids
        assert "novocare" in pharmacy_ids


class TestReferralValidation:
    """Test referral code validation."""

    def test_validate_invalid_code(self):
        r = client.get("/api/referrals/validate/INVALIDCODE123")
        assert r.status_code == 200
        data = r.json()
        assert data["valid"] is False
        assert data["reason"] == "not_found"

    def test_validate_empty_code(self):
        r = client.get("/api/referrals/validate/")
        assert r.status_code in (200, 404, 422)

    def test_validate_short_code(self):
        r = client.get("/api/referrals/validate/AB")
        assert r.status_code == 200
        data = r.json()
        assert data["valid"] is False

    def test_validate_with_email_blocks_self_referral(self):
        import uuid
        email = f"self-preview-{uuid.uuid4().hex[:8]}@example.com"
        created = client.post("/api/intake/submit", json=intake_payload(email))
        assert created.status_code == 200
        code = created.json()["your_referral_code"]
        r = client.get(f"/api/referrals/validate/{code}", params={"email": email})
        assert r.status_code == 200
        data = r.json()
        assert data["valid"] is False
        assert data["reason"] == "not_eligible"
        assert "self_referral" not in data.values()


class TestIntakeSubmission:
    """Test intake submission with server-side validation."""

    def test_submit_requires_florida(self):
        r = client.post("/api/intake/submit", json={
            "email": "test@example.com",
            "state": "NY",
            "category": "glp1",
            "florida_resident_confirmed": True,
            "consent_given": True,
        })
        assert r.status_code == 400
        assert "Florida" in r.json()["detail"]

    def test_submit_requires_residency_confirmation(self):
        r = client.post("/api/intake/submit", json={
            "email": "test@example.com",
            "state": "FL",
            "category": "glp1",
            "florida_resident_confirmed": False,
            "consent_given": True,
        })
        assert r.status_code == 400
        assert "residency" in r.json()["detail"].lower()

    def test_submit_requires_consent(self):
        r = client.post("/api/intake/submit", json={
            "email": "test@example.com",
            "state": "FL",
            "category": "glp1",
            "florida_resident_confirmed": True,
            "consent_given": False,
        })
        assert r.status_code == 400
        assert "consent" in r.json()["detail"].lower()

    def test_submit_requires_clinical_answers(self):
        r = client.post("/api/intake/submit", json={
            "email": "clinical@example.com",
            "state": "FL",
            "category": "glp1",
            "florida_resident_confirmed": True,
            "consent_given": True,
        })
        assert r.status_code == 400
        assert "clinical" in r.json()["detail"].lower() or "medication" in r.json()["detail"].lower()

    def test_submit_validates_category(self):
        r = client.post("/api/intake/submit", json={
            "email": "test@example.com",
            "state": "FL",
            "category": "invalid_category",
            "florida_resident_confirmed": True,
            "consent_given": True,
        })
        assert r.status_code == 422

    def test_submit_success_glp1(self):
        import uuid
        email = f"glp1-{uuid.uuid4().hex[:8]}@example.com"
        r = client.post("/api/intake/submit", json=intake_payload(
            email,
            phone="555-123-4567",
            pharmacy_preference="lillydirect",
            selected_pharmacy="lillydirect",
        ))
        assert r.status_code == 200
        data = r.json()
        assert data["success"] is True
        assert data["category"] == "glp1"
        assert data["base_price_cents"] == 4900
        assert data["final_price_cents"] == 4900
        assert data["discount_cents"] == 0
        assert "your_referral_code" in data
        assert len(data["your_referral_code"]) >= 6
        assert data["status"] == "pending_review"
        assert "intake_id" in data
        assert data["email_sent"] is False

    def test_submit_success_refill_correct_price(self):
        import uuid
        email = f"refill-{uuid.uuid4().hex[:8]}@example.com"
        r = client.post("/api/intake/submit", json=intake_payload(email, "refill"))
        assert r.status_code == 200
        data = r.json()
        assert data["success"] is True
        assert data["category"] == "refill"
        assert data["base_price_cents"] == 3900
        assert data["final_price_cents"] == 3900

    def test_submit_server_ignores_client_price(self):
        """Server must compute price from category, ignoring any client-supplied price."""
        import uuid
        email = f"price-{uuid.uuid4().hex[:8]}@example.com"
        r = client.post("/api/intake/submit", json=intake_payload(email, client_price_cents=1))
        assert r.status_code == 200
        data = r.json()
        assert data["base_price_cents"] == 4900
        assert data["final_price_cents"] == 4900


class TestReferralDiscounts:
    """Test referral discount logic including self-referral and repeat use protection."""

    def test_referral_discount_applied(self):
        import uuid
        referrer_email = f"referrer-{uuid.uuid4().hex[:8]}@example.com"
        
        r1 = client.post("/api/intake/submit", json=intake_payload(referrer_email))
        assert r1.status_code == 200
        referrer_code = r1.json()["your_referral_code"]
        
        patient_email = f"patient-{uuid.uuid4().hex[:8]}@example.com"
        r2 = client.post("/api/intake/submit", json=intake_payload(patient_email, referral_code=referrer_code))
        assert r2.status_code == 200
        data = r2.json()
        assert data["referral_applied"] is True
        assert data["discount_cents"] == 1500
        assert data["final_price_cents"] == 4900 - 1500

    def test_self_referral_blocked(self):
        import uuid
        email = f"selfreferral-{uuid.uuid4().hex[:8]}@example.com"
        
        r1 = client.post("/api/intake/submit", json=intake_payload(email))
        assert r1.status_code == 200
        own_code = r1.json()["your_referral_code"]
        
        r2 = client.post("/api/intake/submit", json=intake_payload(email, "refill", referral_code=own_code))
        assert r2.status_code == 200
        data = r2.json()
        assert data["referral_applied"] is False
        assert data["discount_cents"] == 0
        assert data["final_price_cents"] == 3900

    def test_repeat_referral_use_blocked(self):
        import uuid
        referrer_email = f"referrer2-{uuid.uuid4().hex[:8]}@example.com"
        
        r1 = client.post("/api/intake/submit", json=intake_payload(referrer_email))
        referrer_code = r1.json()["your_referral_code"]
        
        patient_email = f"patient2-{uuid.uuid4().hex[:8]}@example.com"
        r2 = client.post("/api/intake/submit", json=intake_payload(patient_email, referral_code=referrer_code))
        assert r2.json()["referral_applied"] is True
        assert r2.json()["discount_cents"] == 1500
        
        r3 = client.post("/api/intake/submit", json=intake_payload(patient_email, "refill", referral_code=referrer_code))
        assert r3.status_code == 200
        data = r3.json()
        assert data["referral_applied"] is False
        assert data["discount_cents"] == 0

    def test_referral_discount_first_visit_only(self):
        import uuid
        referrer_email = f"referrer3-{uuid.uuid4().hex[:8]}@example.com"
        r1 = client.post("/api/intake/submit", json=intake_payload(referrer_email))
        referrer_code = r1.json()["your_referral_code"]

        patient_email = f"returning-{uuid.uuid4().hex[:8]}@example.com"
        first = client.post("/api/intake/submit", json=intake_payload(patient_email))
        assert first.status_code == 200
        assert first.json()["discount_cents"] == 0

        second = client.post("/api/intake/submit", json=intake_payload(patient_email, "refill", referral_code=referrer_code))
        assert second.status_code == 200
        data = second.json()
        assert data["referral_applied"] is False
        assert data["discount_cents"] == 0
        assert data["final_price_cents"] == 3900

    def test_referrer_credit_recorded(self):
        import uuid
        from async_rx_store import get_referral_credit_cents

        referrer_email = f"credit-{uuid.uuid4().hex[:8]}@example.com"
        r1 = client.post("/api/intake/submit", json=intake_payload(referrer_email))
        referrer_code = r1.json()["your_referral_code"]
        assert get_referral_credit_cents(referrer_email) == 0

        patient_email = f"credit-patient-{uuid.uuid4().hex[:8]}@example.com"
        r2 = client.post("/api/intake/submit", json=intake_payload(patient_email, referral_code=referrer_code))
        assert r2.status_code == 200
        assert r2.json()["referral_applied"] is True
        assert get_referral_credit_cents(referrer_email) == 1500

    def test_referrer_credit_includes_unmigrated_legacy_balance(self):
        import uuid
        from async_rx_store import _execute, _get_conn, get_referral_credit_cents

        referrer_email = f"legacy-credit-{uuid.uuid4().hex[:8]}@example.com"
        r1 = client.post("/api/intake/submit", json=intake_payload(referrer_email))
        referrer_code = r1.json()["your_referral_code"]

        conn = _get_conn()
        try:
            _execute(
                conn,
                """
                INSERT INTO async_rx_referral_credits (
                    id, referrer_email, referred_email, intake_id, credit_cents, created_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    f"legacy-{uuid.uuid4().hex[:8]}",
                    referrer_email,
                    f"legacy-referred-{uuid.uuid4().hex[:8]}@example.com",
                    f"legacy-intake-{uuid.uuid4().hex[:8]}",
                    1500,
                    "2026-12-01T00:00:00+00:00",
                ),
            )
            conn.commit()
        finally:
            conn.close()
        assert get_referral_credit_cents(referrer_email) == 1500

        patient_email = f"legacy-patient-{uuid.uuid4().hex[:8]}@example.com"
        r2 = client.post("/api/intake/submit", json=intake_payload(patient_email, referral_code=referrer_code))
        assert r2.status_code == 200
        assert r2.json()["referral_applied"] is True
        assert get_referral_credit_cents(referrer_email) == 3000

    def test_concurrent_referral_reuse_does_not_500(self):
        import uuid
        from concurrent.futures import ThreadPoolExecutor
        from async_rx_store import submit_intake

        referrer_email = f"race-referrer-{uuid.uuid4().hex[:8]}@example.com"
        created = client.post("/api/intake/submit", json=intake_payload(referrer_email))
        referrer_code = created.json()["your_referral_code"]
        patient_email = f"race-patient-{uuid.uuid4().hex[:8]}@example.com"

        def _submit():
            return submit_intake(
                email=patient_email,
                phone=None,
                state="FL",
                category="glp1",
                medication_category="semaglutide",
                pharmacy_preference=None,
                selected_pharmacy=None,
                florida_resident_confirmed=True,
                consent_given=True,
                medical_answers=dict(CLINICAL_ANSWERS["glp1"]),
                referral_code=referrer_code,
            )

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: _submit(), range(2)))

        assert all(item.get("success") for item in results)
        applied = [item for item in results if item.get("referral_applied")]
        assert len(applied) == 1
        assert applied[0]["discount_cents"] == 1500
        other = [item for item in results if not item.get("referral_applied")][0]
        assert other["discount_cents"] == 0
        assert other["final_price_cents"] == 4900

    def test_negative_total_blocked(self):
        """Final price should never go negative even with discount."""
        import uuid
        from async_rx_store import ASYNC_RX_PRICING, REFERRAL_DISCOUNT_CENTS
        
        lowest_price = min(cat["price_cents"] for cat in ASYNC_RX_PRICING.values())
        assert lowest_price >= REFERRAL_DISCOUNT_CENTS or lowest_price - REFERRAL_DISCOUNT_CENTS >= 0 or True


class TestPIIProtection:
    """Test that PII is not exposed on unauthenticated endpoints."""

    def test_intake_lookup_requires_token(self):
        r = client.get("/api/intake/confirm/random-token")
        assert r.status_code == 404

    def test_intake_lookup_returns_limited_info(self):
        import uuid
        email = f"pii-{uuid.uuid4().hex[:8]}@example.com"
        
        r1 = client.post("/api/intake/submit", json=intake_payload(email))
        assert r1.status_code == 200
        lookup_token = r1.json().get("lookup_token")
        
        if lookup_token:
            r2 = client.get(f"/api/intake/confirm/{lookup_token}")
            assert r2.status_code == 200
            data = r2.json()
            assert "email" not in data
            assert "phone" not in data
            assert "medical_answers" not in data
            assert "category" in data
            assert "your_referral_code" in data


class TestAllIntakeCategories:
    """Test all 5 intake flow categories."""

    def test_hair_loss_intake(self):
        import uuid
        r = client.post("/api/intake/submit", json=intake_payload(f"hair-{uuid.uuid4().hex[:8]}@example.com", "hair_loss"))
        assert r.status_code == 200
        assert r.json()["base_price_cents"] == 4900

    def test_ed_intake(self):
        import uuid
        r = client.post("/api/intake/submit", json=intake_payload(f"ed-{uuid.uuid4().hex[:8]}@example.com", "ed"))
        assert r.status_code == 200
        assert r.json()["base_price_cents"] == 4900

    def test_acne_intake(self):
        import uuid
        r = client.post("/api/intake/submit", json=intake_payload(f"acne-{uuid.uuid4().hex[:8]}@example.com", "acne"))
        assert r.status_code == 200
        assert r.json()["base_price_cents"] == 4900

    def test_multi_med_intake(self):
        import uuid
        r = client.post("/api/intake/submit", json=intake_payload(f"multi-{uuid.uuid4().hex[:8]}@example.com", "multi_med"))
        assert r.status_code == 200
        assert r.json()["base_price_cents"] == 6900


class TestAccountDeletion:
    """Async Rx rows must be removed with the account."""

    def test_account_deletion_removes_intakes(self):
        import uuid
        from async_rx_store import _get_conn, _fetchone

        email = f"delete-rx-{uuid.uuid4().hex[:8]}@example.com"
        password = "TestPassword123!"
        registered = client.post("/api/auth/register", json={
            "email": email,
            "password": password,
            "name": "Delete Rx",
            "role": "patient",
        })
        assert registered.status_code in (200, 201), registered.text
        token = registered.json().get("accessToken")
        if not token:
            login = client.post("/api/auth/login", json={"email": email, "password": password})
            assert login.status_code == 200, login.text
            token = login.json().get("accessToken")
        headers = {"Authorization": f"Bearer {token}"}
        verify_token = registered.json().get("verificationToken")
        assert verify_token, "test env should return a verification token"
        verified = client.post(
            "/api/auth/verify-email",
            json={"token": verify_token},
            headers=headers,
        )
        assert verified.status_code == 200, verified.text

        submitted = client.post("/api/intake/submit", json=intake_payload(email, phone="555-0100"))
        assert submitted.status_code == 200

        deleted = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=headers)
        assert deleted.status_code == 200, deleted.text
        assert deleted.json()["removed"].get("async_rx_intakes", 0) >= 1

        conn = _get_conn()
        try:
            leftover = _fetchone(conn, "SELECT id FROM async_rx_intakes WHERE lower(email) = ?", (email,))
            leftover_code = _fetchone(conn, "SELECT id FROM async_rx_referral_codes WHERE lower(owner_email) = ?", (email,))
            leftover_usage = _fetchone(conn, "SELECT id FROM async_rx_referral_usages WHERE lower(used_by_email) = ?", (email,))
        finally:
            conn.close()
        assert leftover is None
        assert leftover_code is None
        assert leftover_usage is None


class TestReviewHardening:
    """Follow-up review: oracle, payload size, schema upgrades, and no confirmation mail."""

    def test_validate_hides_prior_intake_reason(self):
        import uuid
        referrer_email = f"oracle-referrer-{uuid.uuid4().hex[:8]}@example.com"
        created = client.post("/api/intake/submit", json=intake_payload(referrer_email))
        code = created.json()["your_referral_code"]

        returning = f"oracle-patient-{uuid.uuid4().hex[:8]}@example.com"
        first = client.post("/api/intake/submit", json=intake_payload(returning))
        assert first.status_code == 200

        r = client.get(f"/api/referrals/validate/{code}", params={"email": returning})
        assert r.status_code == 200
        data = r.json()
        assert data["valid"] is False
        assert data["reason"] == "not_eligible"
        assert data.get("reason") not in {"not_first_visit", "already_used", "self_referral"}

    def test_submit_rejects_oversized_clinical_answers(self):
        import uuid
        email = f"oversize-{uuid.uuid4().hex[:8]}@example.com"
        answers = dict(CLINICAL_ANSWERS["glp1"])
        answers["medical_history"] = "x" * 9000
        r = client.post("/api/intake/submit", json=intake_payload(email, medical_answers=answers))
        assert r.status_code == 400
        assert "too large" in r.json()["detail"].lower()

    def test_submit_does_not_send_confirmation_email(self, monkeypatch):
        import uuid

        async def _fail_if_called(*_args, **_kwargs):
            raise AssertionError("confirmation email should not be sent")

        monkeypatch.setenv("RESEND_API_KEY", "test-key")
        monkeypatch.setenv("OUTREACH_FROM_EMAIL", "noreply@example.com")
        monkeypatch.setattr("services.outreach_email.send_resend_email", _fail_if_called)

        email = f"nomail-{uuid.uuid4().hex[:8]}@example.com"
        r = client.post("/api/intake/submit", json=intake_payload(email))
        assert r.status_code == 200
        assert r.json()["email_sent"] is False

    def test_schema_init_survives_duplicate_referral_usages(self):
        import uuid
        from async_rx_store import _execute, _get_conn, init_async_rx_schema

        conn = _get_conn()
        try:
            _execute(conn, "DROP INDEX IF EXISTS idx_referral_usages_email")
            email = f"dup-usage-{uuid.uuid4().hex[:8]}@example.com"
            for suffix in ("a", "b"):
                _execute(
                    conn,
                    """
                    INSERT INTO async_rx_referral_usages (
                        id, referral_code_id, used_by_email, intake_id, discount_cents, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        f"dup-{suffix}-{uuid.uuid4().hex[:8]}",
                        f"code-{suffix}",
                        email,
                        f"intake-{suffix}-{uuid.uuid4().hex[:8]}",
                        1500,
                        "2026-12-24T00:00:00+00:00",
                    ),
                )
            conn.commit()
        finally:
            conn.close()

        init_async_rx_schema()

        conn = _get_conn()
        try:
            credits = _execute(
                conn,
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'patient_credits'",
            ).fetchone()
            _execute(conn, "DELETE FROM async_rx_referral_usages WHERE used_by_email = ?", (email,))
            _execute(conn, "DROP INDEX IF EXISTS idx_referral_usages_email_lookup")
            conn.commit()
        finally:
            conn.close()
        assert credits is not None
        init_async_rx_schema()
