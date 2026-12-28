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

    def to_dict(self):
        return {
            "id": self.id,
            "url": self.url,
            "payment_intent": self.payment_intent,
            "payment_status": self.payment_status,
        }


class _FakeSessions:
    def __init__(self):
        self.created = []

    def create(self, params):
        self.created.append(params)
        session_id = f"cs_test_{uuid.uuid4().hex[:12]}"
        session = _FakeSession(session_id, f"https://checkout.stripe.com/c/pay/{session_id}")
        self.created[-1]["_session"] = session
        return session

    def retrieve(self, session_id):
        for params in self.created:
            session = params.get("_session")
            if session and session.id == session_id:
                session.payment_status = "unpaid"
                return session
        session = _FakeSession(session_id, f"https://checkout.stripe.com/c/pay/{session_id}")
        session.payment_status = "unpaid"
        return session


class _FakeCheckout:
    def __init__(self):
        self.sessions = _FakeSessions()


class _FakeV1:
    def __init__(self):
        self.checkout = _FakeCheckout()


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
        assert "https://medai-rho.vercel.app/intake/payment/cancel" in created["cancel_url"]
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

    status = client.get(
        f"/api/payments/session/{session_id}",
        params={"token": submitted["lookup_token"]},
    )
    assert status.status_code == 200, status.text
    assert status.json()["paid"] is True
    assert status.json()["payment_status"] == "paid"

    confirm = client.get(f"/api/intake/confirm/{submitted['lookup_token']}")
    assert confirm.status_code == 200
    assert confirm.json()["payment_status"] == "paid"

    second = _post_webhook(event)
    assert second.status_code == 200
    assert second.json()["duplicate"] is True

    status_again = client.get(
        f"/api/payments/session/{session_id}",
        params={"token": submitted["lookup_token"]},
    )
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
    status = client.get(
        f"/api/payments/session/{session_id}",
        params={"token": submitted["lookup_token"]},
    )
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
    status = client.get(
        f"/api/payments/session/{session_id}",
        params={"token": submitted["lookup_token"]},
    )
    assert status.json()["payment_status"] == "paid"

    refunded = _post_webhook(
        {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "charge.refunded",
            "data": {
                "object": {
                    "id": charge_id,
                    "payment_intent": payment_intent_id,
                    "metadata": {"intake_id": submitted["intake_id"]},
                }
            },
        }
    )
    assert refunded.status_code == 200
    status = client.get(
        f"/api/payments/session/{session_id}",
        params={"token": submitted["lookup_token"]},
    )
    assert status.json()["payment_status"] == "refunded"


def test_create_checkout_session_helper_requires_token():
    result = create_checkout_session("missing", "missing-token")
    assert result["success"] is False
    assert result["error"] == "not_found"
