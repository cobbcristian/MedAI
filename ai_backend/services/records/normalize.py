"""Normalize FHIR and Junction lab payloads into one observation shape.

Every function returns a list and swallows malformed input. Callers can store
the rows without guarding against a bad upstream document.
"""
from __future__ import annotations

import math
from typing import Any, Dict, List, Optional

MAX_ROWS = 200

LOINC_HINTS = ("loinc.org", "loinc")


def _text(value: Any, limit: int = 120) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, str):
        cleaned = " ".join(value.split())
        return cleaned[:limit] or None
    return None


def _number_text(value: Any) -> Optional[str]:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
            return None
        if float(value).is_integer():
            return str(int(float(value)))
        return f"{float(value):.4f}".rstrip("0").rstrip(".")
    return _text(value, 80)


def _date(value: Any) -> Optional[str]:
    text = _text(value, 40)
    if not text:
        return None
    return text[:10]


def _loinc_from_codeable(codeable: Any) -> Optional[str]:
    if not isinstance(codeable, dict):
        return None
    for coding in codeable.get("coding") or []:
        if not isinstance(coding, dict):
            continue
        system = str(coding.get("system") or "").lower()
        code = _text(coding.get("code"), 32)
        if code and any(hint in system for hint in LOINC_HINTS):
            return code
    return None


def _name_from_codeable(codeable: Any) -> Optional[str]:
    if not isinstance(codeable, dict):
        return None
    text = _text(codeable.get("text"), 120)
    if text:
        return text
    for coding in codeable.get("coding") or []:
        if not isinstance(coding, dict):
            continue
        display = _text(coding.get("display"), 120)
        if display:
            return display
    return None


def _range_text(ranges: Any) -> Optional[str]:
    if isinstance(ranges, str):
        return _text(ranges, 80)
    if isinstance(ranges, dict):
        ranges = [ranges]
    if not isinstance(ranges, list):
        return None
    for item in ranges:
        if not isinstance(item, dict):
            continue
        text = _text(item.get("text"), 80)
        if text:
            return text
        low = item.get("low") if isinstance(item.get("low"), dict) else {}
        high = item.get("high") if isinstance(item.get("high"), dict) else {}
        low_v = _number_text(low.get("value"))
        high_v = _number_text(high.get("value"))
        if low_v and high_v:
            return f"{low_v}-{high_v}"
        if high_v:
            return f"<{high_v}" if not str(high_v).startswith("<") else high_v
        if low_v:
            return f">{low_v}"
    return None


def _observation_row(
    *,
    name: Optional[str],
    loinc: Optional[str],
    value: Optional[str],
    unit: Optional[str],
    reference_range: Optional[str],
    observed_at: Optional[str],
    status: Optional[str],
    source: str,
) -> Optional[Dict[str, Any]]:
    if not value:
        return None
    label = name or loinc
    if not label:
        return None
    return {
        "loinc": loinc,
        "name": label,
        "value": value,
        "unit": unit or "",
        "reference_range": reference_range or "",
        "observed_at": observed_at or "",
        "status": status or "",
        "source": source,
        "sample": False,
    }


def _value_from_observation(resource: Dict[str, Any]) -> tuple[Optional[str], Optional[str]]:
    quantity = resource.get("valueQuantity")
    if isinstance(quantity, dict):
        return _number_text(quantity.get("value")), _text(quantity.get("unit") or quantity.get("code"), 32)
    for key in ("valueString", "valueDateTime"):
        text = _text(resource.get(key), 80)
        if text:
            return text, None
    concept = resource.get("valueCodeableConcept")
    if isinstance(concept, dict):
        return _name_from_codeable(concept), None
    if isinstance(resource.get("valueInteger"), int):
        return _number_text(resource.get("valueInteger")), None
    return None, None


def _fhir_observation(resource: Dict[str, Any], source: str) -> List[Dict[str, Any]]:
    status = _text(resource.get("status"), 32)
    period = resource.get("effectivePeriod") if isinstance(resource.get("effectivePeriod"), dict) else {}
    observed = _date(resource.get("effectiveDateTime") or resource.get("issued") or period.get("start"))
    reference = _range_text(resource.get("referenceRange"))
    rows: List[Dict[str, Any]] = []
    value, unit = _value_from_observation(resource)
    parent = _observation_row(
        name=_name_from_codeable(resource.get("code")),
        loinc=_loinc_from_codeable(resource.get("code")),
        value=value,
        unit=unit,
        reference_range=reference,
        observed_at=observed,
        status=status,
        source=source,
    )
    if parent:
        rows.append(parent)
    for component in (resource.get("component") or [])[:12]:
        if not isinstance(component, dict):
            continue
        component_value, component_unit = _value_from_observation(component)
        row = _observation_row(
            name=_name_from_codeable(component.get("code")),
            loinc=_loinc_from_codeable(component.get("code")),
            value=component_value,
            unit=component_unit,
            reference_range=_range_text(component.get("referenceRange")) or reference,
            observed_at=observed,
            status=status,
            source=source,
        )
        if row:
            rows.append(row)
    return rows


def _walk_fhir(payload: Any, source: str, rows: List[Dict[str, Any]]) -> None:
    if len(rows) >= MAX_ROWS or not isinstance(payload, dict):
        return
    kind = payload.get("resourceType")
    if kind == "Bundle":
        for entry in (payload.get("entry") or [])[:MAX_ROWS]:
            if isinstance(entry, dict):
                _walk_fhir(entry.get("resource"), source, rows)
        return
    if kind == "Observation":
        rows.extend(_fhir_observation(payload, source))
        return
    if kind == "DiagnosticReport":
        for contained in (payload.get("contained") or [])[:40]:
            _walk_fhir(contained, source, rows)
        for result in (payload.get("result") or [])[:40]:
            if isinstance(result, dict) and result.get("resourceType") == "Observation":
                _walk_fhir(result, source, rows)


def normalize_fhir_payload(payload: Any, source: str = "epic") -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    try:
        _walk_fhir(payload, source, rows)
    except Exception:
        return []
    return rows[:MAX_ROWS]


def _junction_range(item: Dict[str, Any]) -> Optional[str]:
    text = _text(item.get("reference_range") or item.get("referenceRange"), 80)
    if text:
        return text
    low = _number_text(item.get("min_range_value"))
    high = _number_text(item.get("max_range_value"))
    if low and high:
        return f"{low}-{high}"
    if high:
        return f"<{high}"
    if low:
        return f">{low}"
    return None


def _junction_result(item: Any, source: str) -> Optional[Dict[str, Any]]:
    if not isinstance(item, dict):
        return None
    loinc = _text(item.get("loinc") or item.get("loinc_code"), 32)
    if not loinc:
        loinc = _loinc_from_codeable(item.get("code"))
    value = _number_text(item.get("value"))
    if value is None:
        value = _text(item.get("result"), 80)
    return _observation_row(
        name=_text(item.get("name") or item.get("slug"), 120) or _name_from_codeable(item.get("code")),
        loinc=loinc,
        value=value,
        unit=_text(item.get("unit"), 32),
        reference_range=_junction_range(item),
        observed_at=_date(item.get("timestamp") or item.get("date") or item.get("observed_at")),
        status=_text(item.get("status") or item.get("interpretation"), 32),
        source=source,
    )


def _collect_junction(payload: Any, source: str, rows: List[Dict[str, Any]]) -> None:
    if len(rows) >= MAX_ROWS:
        return
    if isinstance(payload, list):
        for item in payload[:MAX_ROWS]:
            _collect_junction(item, source, rows)
        return
    if not isinstance(payload, dict):
        return
    result_lists = []
    for key in ("results", "markers", "observations"):
        if isinstance(payload.get(key), list):
            result_lists.append(payload[key])
    if result_lists:
        for group in result_lists:
            _collect_junction(group, source, rows)
    else:
        row = _junction_result(payload, source)
        if row:
            rows.append(row)
    for key in ("orders", "order", "data"):
        nested = payload.get(key)
        if isinstance(nested, (list, dict)):
            _collect_junction(nested, source, rows)


def normalize_junction_payload(payload: Any, source: str = "junction") -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    try:
        _collect_junction(payload, source, rows)
    except Exception:
        return []
    deduped: List[Dict[str, Any]] = []
    seen = set()
    for row in rows:
        key = (row.get("loinc"), row.get("name"), row.get("observed_at"), row.get("value"))
        if key in seen:
            continue
        seen.add(key)
        deduped.append(row)
        if len(deduped) >= MAX_ROWS:
            break
    return deduped


def fhir_display_names(payload: Any, code_keys: tuple[str, ...]) -> List[str]:
    """Names from Condition, AllergyIntolerance, Immunization, or MedicationRequest resources."""
    names: List[str] = []
    try:
        entries = []
        if isinstance(payload, dict) and payload.get("resourceType") == "Bundle":
            entries = [entry.get("resource") for entry in (payload.get("entry") or []) if isinstance(entry, dict)]
        elif isinstance(payload, dict):
            entries = [payload]
        for resource in entries[:24]:
            if not isinstance(resource, dict):
                continue
            codeable = None
            for key in code_keys:
                if isinstance(resource.get(key), dict):
                    codeable = resource[key]
                    break
            name = _name_from_codeable(codeable)
            if name and name not in names:
                names.append(name)
            if len(names) >= 12:
                break
    except Exception:
        return []
    return names


def render_records_brief(observations: List[Dict[str, Any]], accounts: Optional[List[Dict[str, Any]]] = None) -> str:
    """Compact lines for the model prompt. Sandbox rows are labeled as samples."""
    lines: List[str] = []
    for account in accounts or []:
        detail = account.get("detail") if isinstance(account.get("detail"), dict) else {}
        summary = detail.get("clinical_summary") if isinstance(detail.get("clinical_summary"), dict) else {}
        for key, title in (
            ("conditions", "Conditions"),
            ("medications", "Medications"),
            ("allergies", "Allergies"),
            ("immunizations", "Immunizations"),
        ):
            names = [str(name) for name in (summary.get(key) or []) if name][:8]
            if names:
                lines.append(f"{account.get('provider', 'records')} {title}: " + ", ".join(names))
    lab_lines = []
    for row in observations[:16]:
        if not isinstance(row, dict) or not row.get("name"):
            continue
        bits = [f"{row['name']}"]
        if row.get("loinc"):
            bits[0] += f" (LOINC {row['loinc']})"
        bits[0] += f": {row.get('value', '')}"
        if row.get("unit"):
            bits[0] += f" {row['unit']}"
        if row.get("reference_range"):
            bits.append(f"ref {row['reference_range']}")
        if row.get("observed_at"):
            bits.append(str(row["observed_at"]))
        prefix = "SANDBOX SAMPLE (not this person's result) " if row.get("sample") else ""
        lab_lines.append(prefix + ", ".join(bits))
    if lab_lines:
        lines.append("External lab observations:")
        lines.extend(f"- {line}" for line in lab_lines)
    return "\n".join(lines[:24])
