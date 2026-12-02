"""Unit tests for the shared OpenAI helper (no live API calls)."""
import importlib
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))


def _reload_helper():
    import services.openai_client as mod
    return importlib.reload(mod)


def test_default_model_is_gpt_4o_mini(monkeypatch):
    monkeypatch.delenv("OPENAI_MODEL", raising=False)
    helper = _reload_helper()
    assert helper.get_openai_model() == "gpt-4o-mini"


def test_model_from_env(monkeypatch):
    monkeypatch.setenv("OPENAI_MODEL", "gpt-4o")
    helper = _reload_helper()
    assert helper.get_openai_model() == "gpt-4o"
    monkeypatch.setenv("OPENAI_MODEL", "   ")
    helper = _reload_helper()
    assert helper.get_openai_model() == "gpt-4o-mini"


def test_missing_api_key_does_not_crash(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    helper = _reload_helper()
    assert helper.is_openai_configured() is False
    assert helper.get_openai_api_key() is None
    assert helper.get_openai_client() is None
    assert helper.get_async_openai_client() is None


def test_blank_api_key_is_treated_as_missing(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "   ")
    helper = _reload_helper()
    assert helper.is_openai_configured() is False
    assert helper.get_openai_client() is None


def test_configured_key_builds_clients(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test-not-real")
    helper = _reload_helper()
    assert helper.is_openai_configured() is True
    assert helper.get_openai_client() is not None
    assert helper.get_async_openai_client() is not None


def test_main_simple_imports_without_api_key(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    # Already imported by other tests; re-import should not raise.
    import main_simple
    importlib.reload(main_simple)
    assert main_simple.app.title
