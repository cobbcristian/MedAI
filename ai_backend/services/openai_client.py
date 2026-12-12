"""Shared OpenAI client helpers for the MedAI FastAPI backend.

Reads OPENAI_API_KEY and OPENAI_MODEL from the environment. A missing API key
does not raise on import; callers get None and should degrade gracefully.
"""
from __future__ import annotations

import os
from typing import Optional

from openai import AsyncOpenAI, OpenAI

DEFAULT_MODEL = "gpt-4o-mini"
DEFAULT_EMBEDDING_MODEL = "text-embedding-3-small"


def get_openai_api_key() -> Optional[str]:
    key = os.getenv("OPENAI_API_KEY")
    if key is None:
        return None
    key = key.strip()
    return key or None


def get_openai_model() -> str:
    model = os.getenv("OPENAI_MODEL")
    if model is None:
        return DEFAULT_MODEL
    model = model.strip()
    return model or DEFAULT_MODEL


def get_openai_embedding_model() -> str:
    model = os.getenv("OPENAI_EMBEDDING_MODEL")
    if model is None:
        return DEFAULT_EMBEDDING_MODEL
    model = model.strip()
    return model or DEFAULT_EMBEDDING_MODEL


def is_openai_configured() -> bool:
    return get_openai_api_key() is not None


def get_openai_client() -> Optional[OpenAI]:
    key = get_openai_api_key()
    if not key:
        return None
    return OpenAI(api_key=key)


def get_async_openai_client() -> Optional[AsyncOpenAI]:
    key = get_openai_api_key()
    if not key:
        return None
    return AsyncOpenAI(api_key=key)


async def require_chat_completion(client: Optional[AsyncOpenAI], **kwargs):
    """Call chat completions, or fail with a clear error when the key is unset."""
    if client is None:
        raise RuntimeError("OPENAI_API_KEY is not configured")
    return await client.chat.completions.create(**kwargs)
