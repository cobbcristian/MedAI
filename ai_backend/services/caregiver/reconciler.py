"""Flag possible duplicates, dose changes, and replacements on a caregiver list.

Results are organizational prompts for a person to confirm. They are not medical advice.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from services.caregiver.normalize import normalize, normalize_dosage, similarity

DISCLAIMER = "This check only compares names and dosages on the list. It is not medical advice."

POSSIBLE_DUPLICATE = "POSSIBLE_DUPLICATE"
DOSE_CHANGE = "DOSE_CHANGE"
POSSIBLE_REPLACEMENT = "POSSIBLE_REPLACEMENT"


def find_flags(medications: Optional[List[Dict[str, Any]]]) -> List[Dict[str, Any]]:
    flags: List[Dict[str, Any]] = []
    if not medications:
        return flags
    active = [
        med
        for med in medications
        if med and med.get("id") and (med.get("status") in (None, "", "ACTIVE") or str(med.get("status")).upper() == "ACTIVE")
    ]
    for i, left in enumerate(active):
        for right in active[i + 1 :]:
            flag = compare(left, right)
            if flag:
                flags.append(flag)
    return flags


def compare(left: Dict[str, Any], right: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    left_name = normalize(left.get("name"))
    right_name = normalize(right.get("name"))
    if not left_name or not right_name:
        return None

    left_dose = normalize_dosage(left.get("dosage"))
    right_dose = normalize_dosage(right.get("dosage"))
    same_name = left_name == right_name
    same_dose = bool(left_dose) and left_dose == right_dose
    doses_differ = bool(left_dose) and bool(right_dose) and left_dose != right_dose
    names_close = similarity(left.get("name"), right.get("name")) >= 0.85 or _contains_either(left_name, right_name)

    left_id, right_id = sorted((str(left["id"]), str(right["id"])))

    if same_name and (same_dose or not left_dose or not right_dose):
        return {
            "kind": POSSIBLE_DUPLICATE,
            "leftMedicationId": left_id,
            "rightMedicationId": right_id,
            "summary": (
                f'Two active entries both use the name "{_display_name(left, right)}". '
                f"Confirm whether they are the same medication listed twice. {DISCLAIMER}"
            ),
        }
    if same_name and doses_differ:
        return {
            "kind": DOSE_CHANGE,
            "leftMedicationId": left_id,
            "rightMedicationId": right_id,
            "summary": (
                f'Two active entries use the name "{_display_name(left, right)}" with different dosages '
                f'({_safe(left.get("dosage"))} and {_safe(right.get("dosage"))}). '
                f"Confirm whether this is a dose change. {DISCLAIMER}"
            ),
        }
    if not same_name and names_close:
        return {
            "kind": POSSIBLE_REPLACEMENT,
            "leftMedicationId": left_id,
            "rightMedicationId": right_id,
            "summary": (
                f'"{_safe(left.get("name"))}" and "{_safe(right.get("name"))}" look similar. '
                f"Confirm whether one entry replaces the other. {DISCLAIMER}"
            ),
        }
    return None


def _contains_either(left: str, right: str) -> bool:
    if len(left) < 5 or len(right) < 5:
        return False
    return left in right or right in left


def _display_name(left: Dict[str, Any], right: Dict[str, Any]) -> str:
    return _safe(left.get("name")) or _safe(right.get("name"))


def _safe(value: Any) -> str:
    return "" if value is None else str(value).strip()
