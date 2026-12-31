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

from auth import seed_demo_users
from main_simple import _login_failures, limiter
from async_rx_store import init_async_rx_schema
from async_rx_router import limiter as async_rx_limiter
from async_rx_payments_router import limiter as async_rx_payments_limiter
from journal_store import init_journal_schema
from meds_router import limiter as meds_limiter


@pytest.fixture(scope="session", autouse=True)
def _seed_test_users():
    """Seed demo accounts explicitly (dev/test only) so tests do not depend on a pre-existing DB."""
    seed_demo_users()
    init_async_rx_schema()
    init_journal_schema()


def _clear_limiter(lim):
    """Clear a slowapi limiter's primary window and fallback storage."""
    lim.reset()
    fallback = getattr(lim, "_fallback_storage", None)
    if fallback is not None and hasattr(fallback, "reset"):
        fallback.reset()
    lim._storage_dead = False


def _clear_rate_limits() -> None:
    """Clear both the primary window and slowapi's in-memory fallback.

    After a header-injection error, slowapi marks storage dead and counts on
    the fallback. ``Limiter.reset`` does not touch that fallback, so later
    tests would share one 10/minute register budget.
    """
    _clear_limiter(limiter)
    _clear_limiter(async_rx_limiter)
    _clear_limiter(async_rx_payments_limiter)
    _clear_limiter(meds_limiter)
    _login_failures.clear()


@pytest.fixture(autouse=True)
def _reset_shared_rate_limits():
    """The suite shares one TestClient address. Clear the window between tests.

    Limits still apply inside a single test, which is what the lockout test checks.
    """
    _clear_rate_limits()
    yield
    _clear_rate_limits()
