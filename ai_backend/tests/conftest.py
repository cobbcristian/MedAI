"""Pytest configuration for ai_backend tests."""
import os

# Use SQLite for tests (no PostgreSQL)
os.environ.pop("DATABASE_URL", None)

# Use a dedicated test auth DB so demo users are seeded reliably
_test_auth_db = os.path.join(os.path.dirname(__file__), "test_auth.db")
os.environ["AUTH_DB_PATH"] = _test_auth_db
