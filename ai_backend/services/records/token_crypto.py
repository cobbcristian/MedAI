"""Encrypt OAuth tokens before they are written to the consumer database.

The key is TOKEN_ENCRYPTION_KEY when set, otherwise an HKDF-style SHA-256 of
JWT_SECRET. Ciphertext is prefixed so a plaintext legacy value can still be
read once and rewritten on the next save.
"""
from __future__ import annotations

import base64
import hashlib
import os

_PREFIX = "enc:v1:"


def _fernet():
    from cryptography.fernet import Fernet

    secret = (os.environ.get("TOKEN_ENCRYPTION_KEY") or "").strip()
    if not secret:
        from auth import get_jwt_secret

        secret = get_jwt_secret()
    if len(secret) < 16:
        raise RuntimeError("Token encryption requires TOKEN_ENCRYPTION_KEY or a strong JWT_SECRET.")
    key = base64.urlsafe_b64encode(hashlib.sha256(("medai-oauth-tokens-v1:" + secret).encode()).digest())
    return Fernet(key)


def encrypt_secret(value: str) -> str:
    if not value or value.startswith(_PREFIX):
        return value
    return _PREFIX + _fernet().encrypt(value.encode("utf-8")).decode("ascii")


def decrypt_secret(value: str) -> str:
    if not value or not value.startswith(_PREFIX):
        return value
    return _fernet().decrypt(value[len(_PREFIX):].encode("ascii")).decode("utf-8")
