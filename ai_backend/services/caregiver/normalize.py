"""Normalize medication names for organizational list comparison.

This is string matching only and is not a clinical identity check.
"""
from __future__ import annotations

import re

_NON_ALNUM = re.compile(r"[^a-z0-9]+")
_DOSE_TOKEN = re.compile(r"\b\d+(\.\d+)?\s*(mg|mcg|g|ml|units?)\b")
_FORM_WORDS = re.compile(
    r"\b(tablet|tablets|capsule|capsules|oral|tab|tabs|cap|caps|solution|suspension)\b"
)


def normalize(name: str | None) -> str:
    if not name:
        return ""
    value = name.lower().strip()
    value = _DOSE_TOKEN.sub(" ", value)
    value = _FORM_WORDS.sub(" ", value)
    value = _NON_ALNUM.sub(" ", value).strip()
    return re.sub(r"\s+", " ", value)


def normalize_dosage(dosage: str | None) -> str:
    if not dosage:
        return ""
    return re.sub(r"\s+", "", dosage.lower()).strip()


def similarity(left: str | None, right: str | None) -> float:
    a = normalize(left)
    b = normalize(right)
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    distance = levenshtein(a, b)
    longest = max(len(a), len(b))
    return 1.0 - (distance / longest)


def levenshtein(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    curr = [0] * (len(b) + 1)
    for i, left_ch in enumerate(a, start=1):
        curr[0] = i
        for j, right_ch in enumerate(b, start=1):
            cost = 0 if left_ch == right_ch else 1
            curr[j] = min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost)
        prev, curr = curr, prev
    return prev[len(b)]
