"""Seal Epic OAuth tokens before they are written to the database.

RECORDS_TOKEN_KEY is a Fernet key (url-safe base64, 32 bytes). When it is
missing or invalid, token fields are dropped. They are never stored as
plaintext.
"""
from __future__ import annotations

import os
from typing import Any, Dict, Optional

TOKEN_FIELDS = ("access_token", "refresh_token", "id_token")


def _fernet() -> Optional[Any]:
    raw = (os.environ.get("RECORDS_TOKEN_KEY") or "").strip()
    if not raw:
        return None
    try:
        from cryptography.fernet import Fernet

        return Fernet(raw.encode("utf-8"))
    except Exception:
        return None


def seal_detail(detail: Dict[str, Any]) -> Dict[str, Any]:
    """Return a copy safe to persist. Plaintext tokens are removed."""
    out = {key: value for key, value in detail.items() if key not in TOKEN_FIELDS}
    box = _fernet()
    for field in TOKEN_FIELDS:
        value = detail.get(field)
        enc_key = f"{field}_enc"
        if not isinstance(value, str) or not value:
            continue
        if box is None:
            out.pop(enc_key, None)
            continue
        out[enc_key] = box.encrypt(value.encode("utf-8")).decode("ascii")
    return out


def open_detail(detail: Dict[str, Any]) -> Dict[str, Any]:
    """Decrypt token fields for server-side use. Ciphertext stays out of the copy."""
    out = {
        key: value
        for key, value in detail.items()
        if key not in TOKEN_FIELDS and not str(key).endswith("_enc")
    }
    box = _fernet()
    if box is None:
        return out
    for field in TOKEN_FIELDS:
        enc = detail.get(f"{field}_enc")
        if isinstance(enc, str) and enc:
            try:
                out[field] = box.decrypt(enc.encode("utf-8")).decode("utf-8")
                continue
            except Exception:
                pass
        legacy = detail.get(field)
        if isinstance(legacy, str) and legacy:
            out[field] = legacy
    return out


def has_plaintext_tokens(detail: Dict[str, Any]) -> bool:
    return any(isinstance(detail.get(field), str) and detail.get(field) for field in TOKEN_FIELDS)
