"""Extract organizational medication lines from uploaded text, CSV, or PDF text.

Does not interpret clinical meaning and does not call external EHR or lab systems.
Photos are stored as source documents; this parser does not invent OCR results.
"""
from __future__ import annotations

import io
import re
from typing import List, Optional, Tuple

DOSAGE = re.compile(r"(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|units?)", re.IGNORECASE)
PRESCRIBER = re.compile(
    r"(?:dr\.?\s+[A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+)?|prescribed by\s+[^,;]+)",
    re.IGNORECASE,
)
TIMING = re.compile(
    r"\b(once daily|twice daily|three times daily|every morning|every evening|at bedtime|"
    r"with breakfast|with dinner|with meals|morning|evening|nightly|daily|bid|tid|qid)\b",
    re.IGNORECASE,
)
PDF_STRING = re.compile(r"\((?:\\.|[^\\)])*\)")


def extract_text(data: bytes, content_type: Optional[str], filename: Optional[str]) -> str:
    if not data:
        return ""
    mime = (content_type or "").lower()
    name = (filename or "").lower()
    if "pdf" in mime or name.endswith(".pdf"):
        extracted = _extract_pdf_with_pdfplumber(data)
        if extracted.strip():
            return extracted
        return _extract_pdf_strings(data)
    if mime.startswith("text/") or "csv" in mime or name.endswith(".txt") or name.endswith(".csv"):
        return data.decode("utf-8", errors="replace")
    as_text = data.decode("utf-8", errors="replace")
    if _looks_like_text(as_text):
        return as_text
    return ""


def parse(text: Optional[str]) -> List[dict]:
    parsed: List[dict] = []
    if not text or not text.strip():
        return parsed
    for raw in text.replace("\r", "\n").split("\n"):
        item = parse_line(raw)
        if item:
            parsed.append(item)
    return parsed


def parse_line(raw: Optional[str]) -> Optional[dict]:
    if raw is None:
        return None
    line = raw.strip()
    if not line or _is_header(line):
        return None

    csv = _split_csv(line)
    if len(csv) >= 2 and not DOSAGE.search(csv[0]):
        name = csv[0].strip()
        if len(name) < 2:
            return None
        return {
            "name": name,
            "dosage": _blank_to_none(csv[1] if len(csv) > 1 else None),
            "timing": _blank_to_none(csv[2] if len(csv) > 2 else None),
            "prescriber": _blank_to_none(csv[3] if len(csv) > 3 else None),
        }

    dosage_match = DOSAGE.search(line)
    if not dosage_match and not _looks_like_medication_line(line):
        return None

    dosage = None
    name_part = line
    if dosage_match:
        dosage = dosage_match.group().strip()
        name_part = line[: dosage_match.start()].strip()
    name_part = re.sub(r"[,;:\-]+$", "", name_part).strip()
    if len(name_part) < 2:
        return None

    return {
        "name": name_part,
        "dosage": dosage,
        "timing": _first_match(TIMING, line),
        "prescriber": _first_match(PRESCRIBER, line),
    }


def _extract_pdf_with_pdfplumber(data: bytes) -> str:
    try:
        import pdfplumber
    except Exception:
        return ""
    try:
        pages: List[str] = []
        with pdfplumber.open(io.BytesIO(data)) as pdf:
            for page in pdf.pages:
                text = page.extract_text() or ""
                if text.strip():
                    pages.append(text)
        return "\n".join(pages).strip()
    except Exception:
        return ""


def _extract_pdf_strings(data: bytes) -> str:
    raw = data.decode("latin-1", errors="replace")
    tokens: List[str] = []
    for match in PDF_STRING.finditer(raw):
        token = match.group()[1:-1]
        token = (
            token.replace("\\n", "\n")
            .replace("\\r", "")
            .replace("\\(", "(")
            .replace("\\)", ")")
            .replace("\\\\", "\\")
        )
        if token.strip():
            tokens.append(token)
    return re.sub(r"[ \t]{2,}", " ", "\n".join(tokens)).strip()


def _looks_like_text(value: str) -> bool:
    sample = min(len(value), 400)
    if sample == 0:
        return False
    printable = 0
    for char in value[:sample]:
        code = ord(char)
        if char in "\n\r\t" or 32 <= code < 127:
            printable += 1
    return printable > sample * 0.85


def _looks_like_medication_line(line: str) -> bool:
    lower = line.lower()
    return "tablet" in lower or "capsule" in lower or bool(TIMING.search(line))


def _is_header(line: str) -> bool:
    lower = line.lower()
    return (
        (lower.startswith("medication") and ("dose" in lower or "dosage" in lower))
        or lower == "name,dosage,timing,prescriber"
        or lower.startswith("discharge")
        or lower.startswith("pharmacy list")
    )


def _split_csv(line: str) -> List[str]:
    if "," not in line:
        return [line]
    return line.split(",")


def _first_match(pattern: re.Pattern, line: str) -> Optional[str]:
    match = pattern.search(line)
    return match.group().strip() if match else None


def _blank_to_none(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    trimmed = value.strip()
    return trimmed or None
