"""Build a plain-English family update from caregiver-entered visit and list data.

The text is organizational. It does not give medical advice and includes no ads
or donation prompts.
"""
from __future__ import annotations

from datetime import datetime
from typing import List, Optional

DISCLAIMER = (
    "This note is an organizational summary for the family. It is not medical advice "
    "and does not replace the clinician."
)


def compose(
    profile_name: Optional[str],
    prepared_at: Optional[datetime],
    visit: Optional[dict],
    confirmed_medications: Optional[List[dict]],
    items_waiting_for_review: int,
) -> dict:
    name = _blank_to(profile_name, "this family member")
    lines: List[str] = [
        f"Family update for {name}",
        f"Prepared on {_format_prepared(prepared_at)}",
        "",
    ]

    if visit:
        lines.append("Upcoming visit")
        when = _format_when(visit.get("scheduledAt"))
        sentence = when or "A visit is on the shared calendar"
        if _not_blank(visit.get("providerName")):
            sentence += f" with {str(visit.get('providerName')).strip()}"
        if _not_blank(visit.get("location")):
            sentence += f" at {str(visit.get('location')).strip()}"
        lines.append(sentence + ".")
        if _not_blank(visit.get("title")):
            lines.append(f"Visit title: {str(visit.get('title')).strip()}")
        if _not_blank(visit.get("reason")):
            lines.append(f"Reason noted by the family: {str(visit.get('reason')).strip()}")
        lines.append("")
        lines.append("Questions the family wants to ask")
        questions = split_questions(visit.get("questionsToAsk"))
        if not questions:
            lines.append("- No questions have been added yet.")
        else:
            lines.extend(f"- {question}" for question in questions)
        lines.append("")
    else:
        lines.append("No upcoming visit was selected for this update.")
        lines.append("")

    lines.append("Medications on the confirmed list")
    meds = confirmed_medications or []
    if not meds:
        lines.append("- No confirmed medications are on the list yet.")
    else:
        lines.extend(f"- {format_medication(med)}" for med in meds)
    lines.append("")

    if items_waiting_for_review > 0:
        noun = "item" if items_waiting_for_review == 1 else "items"
        lines.append(f"Items still waiting for caregiver review: {items_waiting_for_review} {noun}.")
        lines.append("")

    lines.append(DISCLAIMER)
    title = f"Family update for {name}"
    return {"title": title, "body": "\n".join(lines)}


def format_medication(medication: dict) -> str:
    parts = [_blank_to(medication.get("name"), "Unnamed entry")]
    if _not_blank(medication.get("dosage")):
        parts.append(str(medication.get("dosage")).strip())
    if _not_blank(medication.get("timing")):
        parts.append(str(medication.get("timing")).strip())
    line = ", ".join(parts)
    if _not_blank(medication.get("prescriber")):
        line += f", source: {str(medication.get('prescriber')).strip()}"
    return line


def split_questions(questions: Optional[str]) -> List[str]:
    result: List[str] = []
    if not questions or not str(questions).strip():
        return result
    for line in str(questions).replace("\r", "\n").split("\n"):
        trimmed = line.lstrip("-* ").strip() if line.strip().startswith(("-", "*")) else line.strip()
        if trimmed:
            result.append(trimmed)
    return result


def _format_prepared(value: Optional[datetime]) -> str:
    if value is None:
        return "the day this was created"
    return value.strftime("%B %-d, %Y") if hasattr(value, "strftime") else str(value)


def _format_when(value) -> Optional[str]:
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value.strftime("%A, %B %-d, %Y at %-I:%M %p")
    text = str(value).strip()
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
        return parsed.strftime("%A, %B %-d, %Y at %-I:%M %p")
    except Exception:
        return text


def _not_blank(value) -> bool:
    return value is not None and str(value).strip() != ""


def _blank_to(value, fallback: str) -> str:
    return str(value).strip() if _not_blank(value) else fallback
