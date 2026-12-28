"""Stripe Checkout Session creation, webhook verification, and payment status."""
import json
import os
import sys
import uuid

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

os.environ.pop("DATABASE_URL", None)

from fastapi.testclient import TestClient
from stripe import WebhookSignature

from async_rx_payments import create_checkout_session
from main_simple import app

client = TestClient(app)
WEBHOOK_SECRET = "whsec_test_async_rx_secret"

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
    "refill": "atorvastatin 20mg",
    "multi_med": "lisinopril, metformin",
}


def intake_payload(email, category="glp1"):
    return {
        "email": email,
        "state": "FL",
        "category": category,
        "medication_category": CATEGORY_MEDICATION[category],
        "florida_resident_confirmed": True,
        "consent_given": True,
        "medical_answers": dict(CLINICAL_ANSWERS[category]),
    }


class _FakeSession:
    def __init__(self, session_id, url, payment_intent=None):
        self.id = session_id
        self.url = url
        self.payment_intent = payment_intent or f"pi_test_{uuid.uuid4().hex[:12]}"
        self.payment_status = "unpaid"
        self.status = "open"

    def to_dict(self):
        return {
            "id": self.id,
            "url": self.url,
            "payment_intent": self.payment_intent,
            "payment_status": self.payment_status,
            "status": self.status,
        }


class _FakeSessions:
    def __init__(self):
        self.created = []
        self.expired = []
        self.fail_retrieve = False
        self.fail_expire = False

    def create(self, params):
        self.created.append(params)
        session_id = f"cs_test_{uuid.uuid4().hex[:12]}"
        session = _FakeSession(session_id, f"https://checkout.stripe.com/c/pay/{session_id}")
        self.created[-1]["_session"] = session
        return session

    def retrieve(self, session_id):
        if self.fail_retrieve:
            raise RuntimeError("stripe retrieve failed")
        for params in self.created:
            session = params.get("_session")
            if session and session.id == session_id:
                return session
        session = _FakeSession(session_id, f"https://checkout.stripe.com/c/pay/{session_id}")
        session.payment_status = "unpaid"
        return session

    def expire(self, session_id):
        if self.fail_expire:
            raise RuntimeError("stripe expire failed")
        self.expired.append(session_id)
        session = self.retrieve(session_id)
        session.status = "expired"
        return session


class _FakePaymentIntents:
    def __init__(self):
        self.updated = []
        self.intents = {}

    def update(self, payment_intent_id, params):
        self.updated.append((payment_intent_id, params))
        current = self.intents.get(payment_intent_id) or {
            "id": payment_intent_id,
            "metadata": {},
            "status": "processing",
        }
        metadata = dict(current.get("metadata") or {})
        metadata.update((params or {}).get("metadata") or {})
        current["metadata"] = metadata
        self.intents[payment_intent_id] = current
        return current

    def retrieve(self, payment_intent_id):
        return self.intents.get(payment_intent_id) or {
            "id": payment_intent_id,
            "metadata": {},
            "status": "processing",
        }


class _FakeCheckout:
    def __init__(self):
        self.sessions = _FakeSessions()


class _FakeV1:
    def __init__(self):
        self.checkout = _FakeCheckout()
        self.payment_intents = _FakePaymentIntents()


class _FakeStripeClient:
    def __init__(self):
        self.v1 = _FakeV1()


def _submit(category="glp1"):
    email = f"pay-{uuid.uuid4().hex[:8]}@example.com"
    response = client.post("/api/intake/submit", json=intake_payload(email, category))
    assert response.status_code == 200, response.text
    return response.json()


def _sign(payload: str) -> str:
    return WebhookSignature.generate_signature_header(payload, WEBHOOK_SECRET)


def _post_webhook(event: dict, secret: str = WEBHOOK_SECRET, signature: str | None = None):
    payload = json.dumps(event, separators=(",", ":"))
    header = signature if signature is not None else WebhookSignature.generate_signature_header(payload, secret)
    return client.post(
        "/api/stripe/webhook",
        content=payload.encode("utf-8"),
        headers={"stripe-signature": header, "content-type": "application/json"},
    )


def _session_status(session_id, lookup_token):
    return client.get(
        f"/api/payments/session/{session_id}",
        headers={"X-Async-Rx-Lookup-Token": lookup_token},
    )


def test_health_ready_reports_stripe_when_secret_configured(monkeypatch):
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_health_ready")
    ready = client.get("/health/ready")
    assert ready.status_code == 200
    assert ready.json()["features"]["stripe"] is True

    monkeypatch.delenv("STRIPE_SECRET_KEY", raising=False)
    ready_off = client.get("/health/ready")
    assert ready_off.json()["features"]["stripe"] is False


def test_checkout_requires_configured_stripe():
    submitted = _submit()
    response = client.post(
        "/api/payments/checkout",
        json={
            "intake_id": submitted["intake_id"],
            "lookup_token": submitted["lookup_token"],
            "product_type": "visit",
        },
    )
    assert response.status_code == 503


def test_checkout_session_uses_live_price_ids(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setenv("STRIPE_PRICE_VISIT", "price_1UrSPiPEEKm3504OBKsNNCVp")
    monkeypatch.setenv("STRIPE_PRICE_REFILL", "price_1UrSQ6PEEKm3504OYxTX4xgT")
    monkeypatch.setenv("STRIPE_PRICE_BUNDLE", "price_1UrSQJPEEKm3504OvRyaSf1m")
    monkeypatch.setenv("FRONTEND_URL", "https://medai-rho.vercel.app")
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)

    cases = [
        ("glp1", "visit", "price_1UrSPiPEEKm3504OBKsNNCVp", 4900),
        ("refill", "refill", "price_1UrSQ6PEEKm3504OYxTX4xgT", 3900),
        ("multi_med", "bundle", "price_1UrSQJPEEKm3504OvRyaSf1m", 6900),
    ]
    for category, product_type, price_id, amount in cases:
        submitted = _submit(category)
        response = client.post(
            "/api/payments/checkout",
            json={
                "intake_id": submitted["intake_id"],
                "lookup_token": submitted["lookup_token"],
                "product_type": product_type,
            },
        )
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["success"] is True
        assert body["checkout_url"].startswith("https://checkout.stripe.com/")
        assert body["product_type"] == product_type
        assert body["amount_cents"] == amount
        created = fake.v1.checkout.sessions.created[-1]
        assert "_session" in created
        assert created["mode"] == "payment"
        assert created["line_items"] == [{"price": price_id, "quantity": 1}]
        assert "payment_method_types" not in created
        assert created["metadata"]["intake_id"] == submitted["intake_id"]
        assert created["metadata"]["product_type"] == product_type
        assert created["client_reference_id"] == submitted["intake_id"]
        assert "https://medai-rho.vercel.app/intake/payment/success" in created["success_url"]
        assert "{CHECKOUT_SESSION_ID}" in created["success_url"]
        assert "token=" not in created["success_url"]
        assert submitted["lookup_token"] not in created["success_url"]
        assert "https://medai-rho.vercel.app/intake/payment/cancel" in created["cancel_url"]
        assert "token=" not in created["cancel_url"]
        assert submitted["lookup_token"] not in created["cancel_url"]
        assert created["integration_identifier"].startswith("medai_async_rx_")


def test_checkout_rejects_mismatched_product(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)
    submitted = _submit("refill")
    response = client.post(
        "/api/payments/checkout",
        json={
            "intake_id": submitted["intake_id"],
            "lookup_token": submitted["lookup_token"],
            "product_type": "visit",
        },
    )
    assert response.status_code == 400


def test_checkout_rejects_unknown_intake(monkeypatch):
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: _FakeStripeClient())
    response = client.post(
        "/api/payments/checkout",
        json={"intake_id": "missing", "lookup_token": "missing-token-value", "product_type": "visit"},
    )
    assert response.status_code == 404


def test_webhook_rejects_invalid_signature(monkeypatch):
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    event = {
        "id": f"evt_{uuid.uuid4().hex}",
        "type": "checkout.session.completed",
        "data": {"object": {"id": "cs_test_invalid"}},
    }
    response = _post_webhook(event, signature="t=1,v1=deadbeef")
    assert response.status_code == 400


def test_webhook_requires_secret(monkeypatch):
    monkeypatch.delenv("STRIPE_WEBHOOK_SECRET", raising=False)
    event = {"id": "evt_missing_secret", "type": "payment_intent.succeeded", "data": {"object": {}}}
    payload = json.dumps(event)
    response = client.post(
        "/api/stripe/webhook",
        content=payload.encode("utf-8"),
        headers={"stripe-signature": _sign(payload), "content-type": "application/json"},
    )
    assert response.status_code == 503


def test_webhook_marks_paid_and_is_idempotent(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)

    submitted = _submit("glp1")
    checkout = client.post(
        "/api/payments/checkout",
        json={
            "intake_id": submitted["intake_id"],
            "lookup_token": submitted["lookup_token"],
            "product_type": "visit",
        },
    )
    assert checkout.status_code == 200, checkout.text
    session_id = checkout.json()["session_id"]
    payment_intent_id = checkout.json()["payment"]["stripe_payment_intent_id"]

    event = {
        "id": f"evt_{uuid.uuid4().hex}",
        "object": "event",
        "type": "checkout.session.completed",
        "data": {
            "object": {
                "id": session_id,
                "object": "checkout.session",
                "payment_status": "paid",
                "payment_intent": payment_intent_id,
                "client_reference_id": submitted["intake_id"],
                "metadata": {
                    "intake_id": submitted["intake_id"],
                    "product_type": "visit",
                    "category": "glp1",
                },
            }
        },
    }
    first = _post_webhook(event)
    assert first.status_code == 200, first.text
    assert first.json()["duplicate"] is False

    status = _session_status(session_id, submitted["lookup_token"])
    assert status.status_code == 200, status.text
    assert status.json()["paid"] is True
    assert status.json()["payment_status"] == "paid"

    confirm = client.get(f"/api/intake/confirm/{submitted['lookup_token']}")
    assert confirm.status_code == 200
    assert confirm.json()["payment_status"] == "paid"

    second = _post_webhook(event)
    assert second.status_code == 200
    assert second.json()["duplicate"] is True

    status_again = _session_status(session_id, submitted["lookup_token"])
    assert status_again.json()["payment_status"] == "paid"


def test_webhook_failed_and_refund_update_status(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)

    submitted = _submit("refill")
    checkout = client.post(
        "/api/payments/checkout",
        json={
            "intake_id": submitted["intake_id"],
            "lookup_token": submitted["lookup_token"],
            "product_type": "refill",
        },
    )
    session_id = checkout.json()["session_id"]
    payment_intent_id = checkout.json()["payment"]["stripe_payment_intent_id"]
    charge_id = f"ch_test_{uuid.uuid4().hex[:12]}"

    failed = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "payment_intent.payment_failed",
            "data": {
                "object": {
                    "id": payment_intent_id,
                    "metadata": {"intake_id": submitted["intake_id"]},
                }
            },
        }
    )
    assert failed.status_code == 200, failed.text
    status = _session_status(session_id, submitted["lookup_token"])
    assert status.json()["payment_status"] == "failed"

    paid = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "payment_intent.succeeded",
            "data": {
                "object": {
                    "id": payment_intent_id,
                    "latest_charge": charge_id,
                    "metadata": {"intake_id": submitted["intake_id"]},
                }
            },
        }
    )
    assert paid.status_code == 200
    status = _session_status(session_id, submitted["lookup_token"])
    assert status.json()["payment_status"] == "paid"

    refunded = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "charge.refunded",
            "data": {
                "object": {
                    "id": charge_id,
                    "payment_intent": payment_intent_id,
                    "amount": 3900,
                    "amount_refunded": 3900,
                    "refunded": True,
                    "metadata": {"intake_id": submitted["intake_id"]},
                }
            },
        }
    )
    assert refunded.status_code == 200
    status = _session_status(session_id, submitted["lookup_token"])
    assert status.json()["payment_status"] == "refunded"


def test_create_checkout_session_helper_requires_token():
    result = create_checkout_session("missing", "missing-token")
    assert result["success"] is False
    assert result["error"] == "not_found"


def _checkout(submitted, product_type):
    response = client.post(
        "/api/payments/checkout",
        json={
            "intake_id": submitted["intake_id"],
            "lookup_token": submitted["lookup_token"],
            "product_type": product_type,
        },
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_retry_checkout_expires_earlier_open_session(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)
    submitted = _submit("glp1")
    first = _checkout(submitted, "visit")
    second = _checkout(submitted, "visit")
    assert first["session_id"] != second["session_id"]
    assert first["session_id"] in fake.v1.checkout.sessions.expired
    first_status = _session_status(first["session_id"], submitted["lookup_token"])
    assert first_status.json()["payment_status"] == "expired"
    second_status = _session_status(second["session_id"], submitted["lookup_token"])
    assert second_status.json()["payment_status"] == "pending"


def test_new_checkout_does_not_reset_paid_intake(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)
    submitted = _submit("glp1")
    checkout = _checkout(submitted, "visit")
    paid = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "checkout.session.completed",
            "data": {
                "object": {
                    "id": checkout["session_id"],
                    "payment_status": "paid",
                    "payment_intent": checkout["payment"]["stripe_payment_intent_id"],
                    "metadata": {"intake_id": submitted["intake_id"]},
                }
            },
        }
    )
    assert paid.status_code == 200
    from async_rx_payments import _record_payment_row

    _record_payment_row(
        intake_id=submitted["intake_id"],
        email="race@example.com",
        product_type="visit",
        category="glp1",
        amount_cents=4900,
        session_id=f"cs_race_{uuid.uuid4().hex[:10]}",
        payment_intent_id=None,
    )
    confirm = client.get(f"/api/intake/confirm/{submitted['lookup_token']}")
    assert confirm.json()["payment_status"] == "paid"


def test_payment_intent_event_does_not_bind_to_newer_session(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)
    submitted = _submit("refill")
    first = _checkout(submitted, "refill")
    second = _checkout(submitted, "refill")
    failed = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "payment_intent.payment_failed",
            "data": {
                "object": {
                    "id": first["payment"]["stripe_payment_intent_id"],
                    "metadata": {"intake_id": submitted["intake_id"]},
                }
            },
        }
    )
    assert failed.status_code == 200
    first_status = _session_status(first["session_id"], submitted["lookup_token"])
    second_status = _session_status(second["session_id"], submitted["lookup_token"])
    assert first_status.json()["payment_status"] == "failed"
    assert second_status.json()["payment_status"] == "pending"


def test_partial_refund_does_not_mark_fully_refunded(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)
    submitted = _submit("multi_med")
    checkout = _checkout(submitted, "bundle")
    payment_intent_id = checkout["payment"]["stripe_payment_intent_id"]
    charge_id = f"ch_test_{uuid.uuid4().hex[:12]}"
    paid = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "payment_intent.succeeded",
            "data": {
                "object": {
                    "id": payment_intent_id,
                    "latest_charge": charge_id,
                    "metadata": {"intake_id": submitted["intake_id"]},
                }
            },
        }
    )
    assert paid.status_code == 200
    partial = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "charge.refunded",
            "data": {
                "object": {
                    "id": charge_id,
                    "payment_intent": payment_intent_id,
                    "amount": 6900,
                    "amount_refunded": 2000,
                    "refunded": False,
                }
            },
        }
    )
    assert partial.status_code == 200
    status = _session_status(checkout["session_id"], submitted["lookup_token"])
    assert status.json()["payment_status"] == "partially_refunded"
    retry = client.post(
        "/api/payments/checkout",
        json={
            "intake_id": submitted["intake_id"],
            "lookup_token": submitted["lookup_token"],
            "product_type": "bundle",
        },
    )
    assert retry.status_code == 200
    assert retry.json()["already_paid"] is True


def test_failed_session_still_syncs_delayed_stripe_payment(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)
    submitted = _submit("glp1")
    checkout = _checkout(submitted, "visit")
    failed = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "payment_intent.payment_failed",
            "data": {"object": {"id": checkout["payment"]["stripe_payment_intent_id"]}},
        }
    )
    assert failed.status_code == 200
    session = fake.v1.checkout.sessions.retrieve(checkout["session_id"])
    session.payment_status = "paid"
    status = _session_status(checkout["session_id"], submitted["lookup_token"])
    assert status.json()["payment_status"] == "paid"
    assert status.json()["paid"] is True


def test_stripe_submit_awaits_payment_and_defers_referral_credit(monkeypatch):
    from async_rx_store import get_referral_credit_cents

    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)

    referrer_email = f"stripe-referrer-{uuid.uuid4().hex[:8]}@example.com"
    referrer = client.post("/api/intake/submit", json=intake_payload(referrer_email))
    assert referrer.status_code == 200
    assert referrer.json()["status"] == "awaiting_payment"
    referrer_code = referrer.json()["your_referral_code"]

    patient_email = f"stripe-patient-{uuid.uuid4().hex[:8]}@example.com"
    submitted = client.post(
        "/api/intake/submit",
        json={**intake_payload(patient_email), "referral_code": referrer_code},
    )
    assert submitted.status_code == 200
    body = submitted.json()
    assert body["status"] == "awaiting_payment"
    assert body["referral_applied"] is True
    assert get_referral_credit_cents(referrer_email) == 0

    checkout = _checkout(body, "visit")
    paid = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "checkout.session.completed",
            "data": {
                "object": {
                    "id": checkout["session_id"],
                    "payment_status": "paid",
                    "payment_intent": checkout["payment"]["stripe_payment_intent_id"],
                    "metadata": {"intake_id": body["intake_id"]},
                }
            },
        }
    )
    assert paid.status_code == 200
    confirm = client.get(f"/api/intake/confirm/{body['lookup_token']}")
    assert confirm.json()["status"] == "pending_review"
    assert confirm.json()["payment_status"] == "paid"
    assert get_referral_credit_cents(referrer_email) == 1500


def test_unpaid_discounted_intake_blocks_another_first_visit_discount(monkeypatch):
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    referrer_email = f"reuse-referrer-{uuid.uuid4().hex[:8]}@example.com"
    referrer = client.post("/api/intake/submit", json=intake_payload(referrer_email))
    referrer_code = referrer.json()["your_referral_code"]
    patient_email = f"reuse-patient-{uuid.uuid4().hex[:8]}@example.com"
    first = client.post(
        "/api/intake/submit",
        json={**intake_payload(patient_email), "referral_code": referrer_code},
    )
    assert first.json()["referral_applied"] is True
    assert first.json()["discount_cents"] == 1500
    second = client.post(
        "/api/intake/submit",
        json={**intake_payload(patient_email, "refill"), "referral_code": referrer_code},
    )
    assert second.status_code == 200
    assert second.json()["referral_applied"] is False
    assert second.json()["discount_cents"] == 0
    assert second.json()["final_price_cents"] == 3900


def test_retry_checkout_blocks_when_prior_session_is_complete_unpaid(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)
    submitted = _submit("glp1")
    first = _checkout(submitted, "visit")
    session = fake.v1.checkout.sessions.retrieve(first["session_id"])
    session.status = "complete"
    session.payment_status = "unpaid"
    retry = client.post(
        "/api/payments/checkout",
        json={
            "intake_id": submitted["intake_id"],
            "lookup_token": submitted["lookup_token"],
            "product_type": "visit",
        },
    )
    assert retry.status_code == 409
    assert len(fake.v1.checkout.sessions.created) == 1
    first_status = _session_status(first["session_id"], submitted["lookup_token"])
    assert first_status.json()["payment_status"] == "pending"


def test_retry_checkout_does_not_open_new_session_when_stripe_retrieve_fails(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)
    submitted = _submit("refill")
    first = _checkout(submitted, "refill")
    fake.v1.checkout.sessions.fail_retrieve = True
    retry = client.post(
        "/api/payments/checkout",
        json={
            "intake_id": submitted["intake_id"],
            "lookup_token": submitted["lookup_token"],
            "product_type": "refill",
        },
    )
    assert retry.status_code == 400
    assert len(fake.v1.checkout.sessions.created) == 1
    fake.v1.checkout.sessions.fail_retrieve = False
    first_status = _session_status(first["session_id"], submitted["lookup_token"])
    assert first_status.json()["payment_status"] == "pending"


def test_retry_checkout_does_not_open_new_session_when_stripe_expire_fails(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)
    submitted = _submit("glp1")
    first = _checkout(submitted, "visit")
    fake.v1.checkout.sessions.fail_expire = True
    retry = client.post(
        "/api/payments/checkout",
        json={
            "intake_id": submitted["intake_id"],
            "lookup_token": submitted["lookup_token"],
            "product_type": "visit",
        },
    )
    assert retry.status_code == 400
    assert len(fake.v1.checkout.sessions.created) == 1
    fake.v1.checkout.sessions.fail_expire = False
    first_status = _session_status(first["session_id"], submitted["lookup_token"])
    assert first_status.json()["payment_status"] == "pending"


def test_other_session_failure_does_not_unpay_paid_intake(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)
    submitted = _submit("glp1")
    first = _checkout(submitted, "visit")
    second = _checkout(submitted, "visit")
    paid = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "checkout.session.completed",
            "data": {
                "object": {
                    "id": second["session_id"],
                    "payment_status": "paid",
                    "payment_intent": second["payment"]["stripe_payment_intent_id"],
                    "metadata": {"intake_id": submitted["intake_id"]},
                }
            },
        }
    )
    assert paid.status_code == 200
    failed = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "payment_intent.payment_failed",
            "data": {
                "object": {
                    "id": first["payment"]["stripe_payment_intent_id"],
                    "metadata": {
                        "intake_id": submitted["intake_id"],
                        "checkout_session_id": first["session_id"],
                    },
                }
            },
        }
    )
    assert failed.status_code == 200
    confirm = client.get(f"/api/intake/confirm/{submitted['lookup_token']}")
    assert confirm.json()["payment_status"] == "paid"
    retry = client.post(
        "/api/payments/checkout",
        json={
            "intake_id": submitted["intake_id"],
            "lookup_token": submitted["lookup_token"],
            "product_type": "visit",
        },
    )
    assert retry.status_code == 200
    assert retry.json()["already_paid"] is True
    assert retry.json()["payment"]["stripe_checkout_session_id"] == second["session_id"]


def test_failed_referral_grant_is_retried_on_webhook_redelivery(monkeypatch):
    from async_rx_store import get_referral_credit_cents, grant_referral_reward_for_paid_intake

    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)

    referrer_email = f"grant-referrer-{uuid.uuid4().hex[:8]}@example.com"
    referrer = client.post("/api/intake/submit", json=intake_payload(referrer_email))
    referrer_code = referrer.json()["your_referral_code"]
    patient_email = f"grant-patient-{uuid.uuid4().hex[:8]}@example.com"
    submitted = client.post(
        "/api/intake/submit",
        json={**intake_payload(patient_email), "referral_code": referrer_code},
    )
    body = submitted.json()
    checkout = _checkout(body, "visit")
    attempts = {"count": 0}

    def flaky_grant(intake_id):
        attempts["count"] += 1
        if attempts["count"] == 1:
            raise RuntimeError("temporary referral grant failure")
        return grant_referral_reward_for_paid_intake(intake_id)

    monkeypatch.setattr("async_rx_payments.grant_referral_reward_for_paid_intake", flaky_grant)
    event = {
        "id": f"evt_{uuid.uuid4().hex}",
        "type": "checkout.session.completed",
        "data": {
            "object": {
                "id": checkout["session_id"],
                "payment_status": "paid",
                "payment_intent": checkout["payment"]["stripe_payment_intent_id"],
                "metadata": {"intake_id": body["intake_id"]},
            }
        },
    }
    quiet = TestClient(app, raise_server_exceptions=False)
    payload = json.dumps(event, separators=(",", ":"))
    header = WebhookSignature.generate_signature_header(payload, WEBHOOK_SECRET)
    first = quiet.post(
        "/api/stripe/webhook",
        content=payload.encode("utf-8"),
        headers={"stripe-signature": header, "content-type": "application/json"},
    )
    assert first.status_code == 500
    assert get_referral_credit_cents(referrer_email) == 0
    second = quiet.post(
        "/api/stripe/webhook",
        content=payload.encode("utf-8"),
        headers={"stripe-signature": header, "content-type": "application/json"},
    )
    assert second.status_code == 200
    assert get_referral_credit_cents(referrer_email) == 1500


def test_stale_payment_recompute_does_not_overwrite_paid_intake(monkeypatch):
    from async_rx_payments import _get_conn, _sync_intake_payment_from_rows
    from async_rx_store import _execute

    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)
    submitted = _submit("glp1")
    checkout = _checkout(submitted, "visit")
    paid = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "checkout.session.completed",
            "data": {
                "object": {
                    "id": checkout["session_id"],
                    "payment_status": "paid",
                    "payment_intent": checkout["payment"]["stripe_payment_intent_id"],
                    "metadata": {"intake_id": submitted["intake_id"]},
                }
            },
        }
    )
    assert paid.status_code == 200
    conn = _get_conn()
    try:
        _execute(
            conn,
            "UPDATE async_rx_payments SET status = ? WHERE stripe_checkout_session_id = ?",
            ("pending", checkout["session_id"]),
        )
        _sync_intake_payment_from_rows(conn, submitted["intake_id"])
        conn.commit()
    finally:
        conn.close()
    confirm = client.get(f"/api/intake/confirm/{submitted['lookup_token']}")
    assert confirm.json()["payment_status"] == "paid"


def test_failed_async_payment_allows_checkout_retry(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)
    submitted = _submit("glp1")
    first = _checkout(submitted, "visit")
    session = fake.v1.checkout.sessions.retrieve(first["session_id"])
    session.status = "complete"
    session.payment_status = "unpaid"
    payment_intent_id = first["payment"]["stripe_payment_intent_id"]
    intent = fake.v1.payment_intents.retrieve(payment_intent_id)
    intent["status"] = "requires_payment_method"
    fake.v1.payment_intents.intents[payment_intent_id] = intent
    failed = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "checkout.session.async_payment_failed",
            "data": {
                "object": {
                    "id": first["session_id"],
                    "payment_status": "unpaid",
                    "metadata": {"intake_id": submitted["intake_id"]},
                }
            },
        }
    )
    assert failed.status_code == 200
    retry = _checkout(submitted, "visit")
    assert retry["session_id"] != first["session_id"]
    assert retry["already_paid"] is False
    first_status = _session_status(first["session_id"], submitted["lookup_token"])
    assert first_status.json()["payment_status"] == "failed"


def test_failed_local_payment_still_blocks_retry_while_intent_is_processing(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)
    submitted = _submit("glp1")
    first = _checkout(submitted, "visit")
    session = fake.v1.checkout.sessions.retrieve(first["session_id"])
    session.status = "complete"
    session.payment_status = "unpaid"
    payment_intent_id = first["payment"]["stripe_payment_intent_id"]
    intent = fake.v1.payment_intents.retrieve(payment_intent_id)
    intent["status"] = "processing"
    fake.v1.payment_intents.intents[payment_intent_id] = intent
    failed = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "payment_intent.payment_failed",
            "data": {
                "object": {
                    "id": payment_intent_id,
                    "metadata": {
                        "intake_id": submitted["intake_id"],
                        "checkout_session_id": first["session_id"],
                    },
                }
            },
        }
    )
    assert failed.status_code == 200
    first_status = _session_status(first["session_id"], submitted["lookup_token"])
    assert first_status.json()["payment_status"] == "failed"
    retry = client.post(
        "/api/payments/checkout",
        json={
            "intake_id": submitted["intake_id"],
            "lookup_token": submitted["lookup_token"],
            "product_type": "visit",
        },
    )
    assert retry.status_code == 409
    assert len(fake.v1.checkout.sessions.created) == 1


def test_grant_failure_does_not_break_paid_session_confirmation(monkeypatch):
    from async_rx_store import get_referral_credit_cents, grant_referral_reward_for_paid_intake

    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)

    referrer_email = f"poll-referrer-{uuid.uuid4().hex[:8]}@example.com"
    referrer = client.post("/api/intake/submit", json=intake_payload(referrer_email))
    referrer_code = referrer.json()["your_referral_code"]
    patient_email = f"poll-patient-{uuid.uuid4().hex[:8]}@example.com"
    submitted = client.post(
        "/api/intake/submit",
        json={**intake_payload(patient_email), "referral_code": referrer_code},
    )
    body = submitted.json()
    checkout = _checkout(body, "visit")
    session = fake.v1.checkout.sessions.retrieve(checkout["session_id"])
    session.payment_status = "paid"
    attempts = {"count": 0}

    def flaky_grant(intake_id):
        attempts["count"] += 1
        if attempts["count"] <= 2:
            raise RuntimeError("temporary referral grant failure")
        return grant_referral_reward_for_paid_intake(intake_id)

    monkeypatch.setattr("async_rx_payments.grant_referral_reward_for_paid_intake", flaky_grant)
    first = _session_status(checkout["session_id"], body["lookup_token"])
    assert first.status_code == 200
    assert first.json()["paid"] is True
    assert get_referral_credit_cents(referrer_email) == 0
    second = _session_status(checkout["session_id"], body["lookup_token"])
    assert second.status_code == 200
    assert second.json()["paid"] is True
    assert get_referral_credit_cents(referrer_email) == 1500


def test_session_status_requires_lookup_token(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)
    submitted = _submit("glp1")
    checkout = _checkout(submitted, "visit")
    session_id = checkout["session_id"]

    missing = client.get(f"/api/payments/session/{session_id}")
    assert missing.status_code == 404

    query_only = client.get(
        f"/api/payments/session/{session_id}",
        params={"token": submitted["lookup_token"]},
    )
    assert query_only.status_code == 404

    wrong = _session_status(session_id, "not-the-lookup-token")
    assert wrong.status_code == 404

    ok = _session_status(session_id, submitted["lookup_token"])
    assert ok.status_code == 200
    assert ok.json()["intake_id"] == submitted["intake_id"]
    assert ok.json()["amount_cents"] == 4900


def test_retry_checkout_keeps_first_visit_discount_on_same_intake(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)

    referrer_email = f"keep-referrer-{uuid.uuid4().hex[:8]}@example.com"
    referrer = client.post("/api/intake/submit", json=intake_payload(referrer_email))
    referrer_code = referrer.json()["your_referral_code"]
    patient_email = f"keep-patient-{uuid.uuid4().hex[:8]}@example.com"
    submitted = client.post(
        "/api/intake/submit",
        json={**intake_payload(patient_email), "referral_code": referrer_code},
    ).json()
    assert submitted["discount_cents"] == 1500

    first = _checkout(submitted, "visit")
    second = _checkout(submitted, "visit")
    assert first["amount_cents"] == 3400
    assert second["amount_cents"] == 3400
    created = fake.v1.checkout.sessions.created[-1]
    assert created["line_items"][0]["price_data"]["unit_amount"] == 3400


def test_checkout_revalidates_discount_after_another_paid_visit(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)

    referrer_email = f"reval-referrer-{uuid.uuid4().hex[:8]}@example.com"
    referrer = client.post("/api/intake/submit", json=intake_payload(referrer_email))
    referrer_code = referrer.json()["your_referral_code"]
    patient_email = f"reval-patient-{uuid.uuid4().hex[:8]}@example.com"
    discounted = client.post(
        "/api/intake/submit",
        json={**intake_payload(patient_email), "referral_code": referrer_code},
    ).json()
    assert discounted["discount_cents"] == 1500
    first_checkout = _checkout(discounted, "visit")
    assert first_checkout["amount_cents"] == 3400

    later = client.post("/api/intake/submit", json=intake_payload(patient_email, "refill")).json()
    later_checkout = _checkout(later, "refill")
    paid = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "checkout.session.completed",
            "data": {
                "object": {
                    "id": later_checkout["session_id"],
                    "payment_status": "paid",
                    "payment_intent": later_checkout["payment"]["stripe_payment_intent_id"],
                    "metadata": {"intake_id": later["intake_id"]},
                }
            },
        }
    )
    assert paid.status_code == 200, paid.text

    revalidated = _checkout(discounted, "visit")
    assert revalidated["amount_cents"] == 4900
    created = fake.v1.checkout.sessions.created[-1]
    assert created["line_items"] == [{"price": "price_1UrSPiPEEKm3504OBKsNNCVp", "quantity": 1}]
    confirm = client.get(f"/api/intake/confirm/{discounted['lookup_token']}")
    assert confirm.json()["final_price_cents"] == 4900


def test_paid_stripe_session_keeps_discount_when_revalidation_runs_late(monkeypatch):
    from async_rx_store import get_referral_credit_cents

    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)

    referrer_email = f"late-referrer-{uuid.uuid4().hex[:8]}@example.com"
    referrer = client.post("/api/intake/submit", json=intake_payload(referrer_email))
    referrer_code = referrer.json()["your_referral_code"]
    patient_email = f"late-patient-{uuid.uuid4().hex[:8]}@example.com"
    discounted = client.post(
        "/api/intake/submit",
        json={**intake_payload(patient_email), "referral_code": referrer_code},
    ).json()
    first_checkout = _checkout(discounted, "visit")
    assert first_checkout["amount_cents"] == 3400
    session = fake.v1.checkout.sessions.retrieve(first_checkout["session_id"])
    session.payment_status = "paid"
    session.status = "complete"

    later = client.post("/api/intake/submit", json=intake_payload(patient_email, "refill")).json()
    later_checkout = _checkout(later, "refill")
    paid = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "checkout.session.completed",
            "data": {
                "object": {
                    "id": later_checkout["session_id"],
                    "payment_status": "paid",
                    "payment_intent": later_checkout["payment"]["stripe_payment_intent_id"],
                    "metadata": {"intake_id": later["intake_id"]},
                }
            },
        }
    )
    assert paid.status_code == 200, paid.text

    settled = client.post(
        "/api/payments/checkout",
        json={
            "intake_id": discounted["intake_id"],
            "lookup_token": discounted["lookup_token"],
            "product_type": "visit",
        },
    )
    assert settled.status_code == 200, settled.text
    assert settled.json()["already_paid"] is True
    confirm = client.get(f"/api/intake/confirm/{discounted['lookup_token']}")
    assert confirm.json()["final_price_cents"] == 3400
    assert confirm.json()["payment_status"] == "paid"
    assert get_referral_credit_cents(referrer_email) == 1500


def test_processing_checkout_does_not_strip_discount_before_settlement(monkeypatch):
    fake = _FakeStripeClient()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_checkout")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    monkeypatch.setattr("async_rx_payments.get_stripe_client", lambda: fake)

    referrer_email = f"hold-referrer-{uuid.uuid4().hex[:8]}@example.com"
    referrer = client.post("/api/intake/submit", json=intake_payload(referrer_email))
    referrer_code = referrer.json()["your_referral_code"]
    patient_email = f"hold-patient-{uuid.uuid4().hex[:8]}@example.com"
    discounted = client.post(
        "/api/intake/submit",
        json={**intake_payload(patient_email), "referral_code": referrer_code},
    ).json()
    first_checkout = _checkout(discounted, "visit")
    session = fake.v1.checkout.sessions.retrieve(first_checkout["session_id"])
    session.status = "complete"
    session.payment_status = "unpaid"

    later = client.post("/api/intake/submit", json=intake_payload(patient_email, "refill")).json()
    later_checkout = _checkout(later, "refill")
    paid = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "checkout.session.completed",
            "data": {
                "object": {
                    "id": later_checkout["session_id"],
                    "payment_status": "paid",
                    "payment_intent": later_checkout["payment"]["stripe_payment_intent_id"],
                    "metadata": {"intake_id": later["intake_id"]},
                }
            },
        }
    )
    assert paid.status_code == 200, paid.text

    blocked = client.post(
        "/api/payments/checkout",
        json={
            "intake_id": discounted["intake_id"],
            "lookup_token": discounted["lookup_token"],
            "product_type": "visit",
        },
    )
    assert blocked.status_code == 409, blocked.text
    confirm = client.get(f"/api/intake/confirm/{discounted['lookup_token']}")
    assert confirm.json()["final_price_cents"] == 3400
