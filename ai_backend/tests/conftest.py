"""Pytest configuration for ai_backend tests."""
import os

# Use SQLite for tests (no PostgreSQL)
os.environ.pop("DATABASE_URL", None)

# Use a dedicated test auth DB so demo users are seeded reliably
_test_auth_db = os.path.join(os.path.dirname(__file__), "test_auth.db")
os.environ["AUTH_DB_PATH"] = _test_auth_db

# Demo accounts are only seeded when MEDAI_ENV is dev/test.
os.environ["MEDAI_ENV"] = "test"


import sys
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))


@pytest.fixture(scope="session", autouse=True)
def _seed_test_users():
    """Seed demo accounts explicitly (dev/test only) so tests do not depend on a pre-existing DB."""
    from auth import seed_demo_users
    seed_demo_users()


@pytest.fixture(autouse=True)
def _reset_shared_rate_limits():
    """The suite shares one TestClient address. Clear the window between tests.

    Limits still apply inside a single test, which is what the lockout test checks.
    """
    from main_simple import _login_failures, limiter

    limiter.reset()
    _login_failures.clear()
    yield
    limiter.reset()
    _login_failures.clear()
