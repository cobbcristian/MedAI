"""Sanitize Apple Health summaries before they are stored or placed in a prompt.

The stored object is a compact summary. Birth dates, coordinates, waveforms, and
raw clinical documents are dropped so they are not written to the database,
audit log, or model prompt.
"""
from __future__ import annotations

import math
import re
from typing import Any, Dict, List, Optional

MAX_BRIEF_CHARS = 4500
MAX_DEPTH = 6
MAX_LIST = 24
MAX_METRICS = 80
MAX_STRING = 180
MAX_KEYS = 40

ALLOWED_TOP = {
    "generated_at",
    "types_requested",
    "characteristics",
    "metrics",
    "sleep",
    "workouts",
    "cycle",
    "categories",
    "activity_rings",
    "clinical",
    "medications",
    "ecg",
    "state_of_mind",
}

FORBIDDEN_KEYS = {
    "date_of_birth",
    "dateofbirth",
    "dob",
    "birthdate",
    "latitude",
    "longitude",
    "lat",
    "lng",
    "altitude",
    "voltages",
    "voltage",
    "locations",
    "location",
    "route",
    "routes",
    "waveform",
    "waveforms",
    "samples",
    "fhir",
    "fhirresource",
    "fhir_resource",
    "sourceurl",
    "source_url",
    "identifier",
    "raw",
    "payload",
    "ecgvoltage",
}

CHARACTERISTIC_KEYS = {
    "age_years",
    "biological_sex",
    "blood_type",
    "fitzpatrick_skin_type",
    "wheelchair_use",
}

CLINICAL_GROUPS = {
    "allergies",
    "conditions",
    "immunizations",
    "labs",
    "medications",
    "procedures",
    "vitals",
    "coverage",
}

TRENDS = {"up", "down", "flat", "unknown"}

_CAMEL = re.compile(r"([a-z0-9])([A-Z])")
_PREFIXES = (
    "HKQuantityTypeIdentifier",
    "HKCategoryTypeIdentifier",
    "HKCharacteristicTypeIdentifier",
    "HKClinicalTypeIdentifier",
    "HKCorrelationTypeIdentifier",
    "HK",
)


def _key_name(key: str) -> str:
    return re.sub(r"[^a-z0-9]", "", key.lower())


def _number(value: Any) -> Optional[float]:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
        return None
    if abs(value) > 1e8:
        return None
    rounded = round(float(value), 2)
    if rounded.is_integer():
        return int(rounded)
    return rounded


def _text(value: Any, limit: int = MAX_STRING) -> Optional[str]:
    if not isinstance(value, str):
        return None
    cleaned = " ".join(value.split())
    if not cleaned:
        return None
    return cleaned[:limit]


def _list_limit(key: str) -> int:
    if key == "metrics":
        return MAX_METRICS
    return MAX_LIST


def _sanitize_value(value: Any, depth: int, list_limit: int = MAX_LIST) -> Any:
    if depth > MAX_DEPTH:
        return None
    if isinstance(value, dict):
        out: Dict[str, Any] = {}
        for key, item in list(value.items())[:MAX_KEYS]:
            if not isinstance(key, str):
                continue
            if _key_name(key) in FORBIDDEN_KEYS:
                continue
            cleaned = _sanitize_value(item, depth + 1, _list_limit(key))
            if cleaned is None:
                continue
            out[key] = cleaned
        return out
    if isinstance(value, list):
        items = []
        for item in value[:list_limit]:
            cleaned = _sanitize_value(item, depth + 1, MAX_LIST)
            if cleaned is not None:
                items.append(cleaned)
        return items
    if isinstance(value, str):
        return _text(value)
    if isinstance(value, bool):
        return value
    return _number(value)


def _metric(item: Any) -> Optional[Dict[str, Any]]:
    if not isinstance(item, dict):
        return None
    identifier = _text(item.get("id"), 80)
    if not identifier or not identifier.startswith("HK"):
        return None
    metric = {
        "id": identifier,
        "unit": _text(item.get("unit"), 32) or "",
        "latest": _number(item.get("latest")),
        "avg_7d": _number(item.get("avg_7d")),
        "avg_30d": _number(item.get("avg_30d")),
        "trend": item.get("trend") if item.get("trend") in TRENDS else "unknown",
    }
    if metric["latest"] is None and metric["avg_7d"] is None and metric["avg_30d"] is None:
        return None
    return metric


def _named_rows(value: Any) -> List[Dict[str, Any]]:
    if not isinstance(value, list):
        return []
    rows = []
    for item in value[:MAX_LIST]:
        if not isinstance(item, dict):
            continue
        name = _text(item.get("name") or item.get("activity") or item.get("id"), 80)
        if not name:
            continue
        row = {"name": name}
        for key in ("detail", "date", "latest", "latest_at", "status", "at", "id"):
            text = _text(item.get(key), 120)
            if text:
                row[key] = text
        for key in ("count_30d", "minutes", "energy_kcal", "distance_m"):
            number = _number(item.get(key))
            if number is not None:
                row[key] = number
        rows.append(row)
    return rows


def sanitize_health_context(payload: Any) -> Dict[str, Any]:
    if not isinstance(payload, dict):
        return {}
    raw = _sanitize_value(payload, 0)
    if not isinstance(raw, dict):
        return {}

    clean: Dict[str, Any] = {}
    generated = _text(raw.get("generated_at"), 40)
    if generated:
        clean["generated_at"] = generated
    types_requested = _number(raw.get("types_requested"))
    if types_requested is not None:
        clean["types_requested"] = int(types_requested)

    characteristics = raw.get("characteristics")
    if isinstance(characteristics, dict):
        kept = {}
        age = _number(characteristics.get("age_years"))
        if age is not None and 0 <= age <= 130:
            kept["age_years"] = int(age)
        for key in ("biological_sex", "blood_type", "fitzpatrick_skin_type", "wheelchair_use"):
            text = _text(characteristics.get(key), 40)
            if text:
                kept[key] = text
        if kept:
            clean["characteristics"] = {k: kept[k] for k in CHARACTERISTIC_KEYS if k in kept}

    metrics = [_metric(item) for item in raw.get("metrics") or []]
    metrics = [item for item in metrics if item][:80]
    if metrics:
        clean["metrics"] = metrics

    sleep = raw.get("sleep")
    if isinstance(sleep, dict):
        clean["sleep"] = {
            "last_hours": _number(sleep.get("last_hours")),
            "avg_7d": _number(sleep.get("avg_7d")),
            "avg_30d": _number(sleep.get("avg_30d")),
            "trend": sleep.get("trend") if sleep.get("trend") in TRENDS else "unknown",
        }

    workouts = raw.get("workouts")
    if isinstance(workouts, dict):
        recent = []
        for item in (workouts.get("recent") or [])[:6]:
            if not isinstance(item, dict):
                continue
            activity = _text(item.get("activity"), 60)
            if not activity:
                continue
            recent.append(
                {
                    "activity": activity,
                    "minutes": _number(item.get("minutes")),
                    "energy_kcal": _number(item.get("energy_kcal")),
                    "distance_m": _number(item.get("distance_m")),
                    "date": _text(item.get("date"), 20) or "",
                }
            )
        clean["workouts"] = {
            "count_7d": int(_number(workouts.get("count_7d")) or 0),
            "count_30d": int(_number(workouts.get("count_30d")) or 0),
            "minutes_7d": _number(workouts.get("minutes_7d")) or 0,
            "minutes_30d": _number(workouts.get("minutes_30d")) or 0,
            "recent": recent,
        }

    for key in ("cycle", "categories"):
        rows = _named_rows(raw.get(key))
        if rows:
            clean[key] = rows

    rings = raw.get("activity_rings")
    if isinstance(rings, dict):
        clean["activity_rings"] = {
            "move_kcal_7d_avg": _number(rings.get("move_kcal_7d_avg")),
            "exercise_min_7d_avg": _number(rings.get("exercise_min_7d_avg")),
            "stand_hours_7d_avg": _number(rings.get("stand_hours_7d_avg")),
        }

    clinical = raw.get("clinical")
    if isinstance(clinical, dict):
        groups = {}
        for group in CLINICAL_GROUPS:
            rows = _named_rows(clinical.get(group))
            if rows:
                groups[group] = rows[:8]
        if groups:
            clean["clinical"] = groups

    medications = raw.get("medications")
    if isinstance(medications, dict):
        names = []
        for name in medications.get("names") or []:
            text = _text(name, 80)
            if text:
                names.append(text)
        doses = _named_rows(medications.get("recent_doses"))
        if names or doses:
            clean["medications"] = {"names": names[:20], "recent_doses": doses[:12]}

    ecg = raw.get("ecg")
    if isinstance(ecg, dict):
        clean["ecg"] = {
            "classification": _text(ecg.get("classification"), 40),
            "average_heart_rate_bpm": _number(ecg.get("average_heart_rate_bpm")),
            "symptoms": _text(ecg.get("symptoms"), 80),
            "date": _text(ecg.get("date"), 20),
        }

    mood = raw.get("state_of_mind")
    if isinstance(mood, dict):
        labels = [_text(label, 40) for label in (mood.get("labels") or [])[:4]]
        clean["state_of_mind"] = {
            "valence": _text(mood.get("valence"), 40),
            "labels": [label for label in labels if label],
            "date": _text(mood.get("date"), 20),
        }

    return {key: clean[key] for key in ALLOWED_TOP if key in clean}


def _label(identifier: str) -> str:
    name = identifier
    for prefix in _PREFIXES:
        if name.startswith(prefix) and prefix != "HK":
            name = name[len(prefix):]
            break
    spaced = _CAMEL.sub(r"\1 \2", name).replace("_", " ")
    return spaced.strip() or identifier


def _fmt(value: Any) -> str:
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def render_entered_labs(results: List[Dict[str, Any]]) -> str:
    """Short lines from labs the member entered. No raw documents."""
    lines: List[str] = []
    for panel in results[:6]:
        bits = []
        for marker in (panel.get("biomarkers") or [])[:8]:
            if not isinstance(marker, dict):
                continue
            name = _text(marker.get("name"), 80)
            value = _text(str(marker.get("value")), 40) if marker.get("value") is not None else None
            unit = _text(marker.get("unit"), 20) or ""
            if name and value:
                bits.append(f"{name} {value} {unit}".strip())
        panel_name = _text(panel.get("panel_name"), 80) or "Lab panel"
        if bits:
            lines.append(f"Entered lab {panel_name}: " + "; ".join(bits))
    text = "\n".join(lines)
    return text[:1500]


def render_health_brief(context: Dict[str, Any]) -> str:
    lines: List[str] = []
    characteristics = context.get("characteristics") or {}
    if characteristics.get("age_years") is not None:
        lines.append(f"Age: {characteristics['age_years']} years")
    for key, title in (
        ("biological_sex", "Sex"),
        ("blood_type", "Blood type"),
        ("fitzpatrick_skin_type", "Skin type"),
        ("wheelchair_use", "Wheelchair use"),
    ):
        if characteristics.get(key):
            lines.append(f"{title}: {characteristics[key]}")

    for metric in context.get("metrics") or []:
        parts = []
        if metric.get("latest") is not None:
            parts.append(f"latest {_fmt(metric['latest'])}")
        if metric.get("avg_7d") is not None:
            parts.append(f"7-day average {_fmt(metric['avg_7d'])}")
        if metric.get("avg_30d") is not None:
            parts.append(f"30-day average {_fmt(metric['avg_30d'])}")
        if metric.get("trend"):
            parts.append(f"trend {metric['trend']}")
        unit = f" {metric['unit']}" if metric.get("unit") else ""
        lines.append(f"{_label(metric.get('id', 'Metric'))}:{unit} " + ", ".join(parts))

    sleep = context.get("sleep") or {}
    if any(sleep.get(key) is not None for key in ("last_hours", "avg_7d", "avg_30d")):
        lines.append(
            "Sleep hours: "
            f"last {sleep.get('last_hours')}, 7-day {sleep.get('avg_7d')}, 30-day {sleep.get('avg_30d')}"
        )

    workouts = context.get("workouts") or {}
    if workouts:
        lines.append(
            "Workouts: "
            f"{workouts.get('count_7d', 0)} in 7 days, {workouts.get('count_30d', 0)} in 30 days"
        )
        for item in workouts.get("recent") or []:
            lines.append(f"Workout {item.get('activity')} on {item.get('date')} ({item.get('minutes')} min)")

    for key, title in (("cycle", "Cycle"), ("categories", "Category")):
        for item in context.get(key) or []:
            lines.append(f"{title} {item.get('name') or item.get('id')}: {item.get('latest') or item.get('count_30d')}")

    clinical = context.get("clinical") or {}
    for group, rows in clinical.items():
        names = ", ".join(row.get("name", "") for row in rows if row.get("name"))
        if names:
            lines.append(f"Clinical {group}: {names}")

    medications = context.get("medications") or {}
    if medications.get("names"):
        lines.append("Medications: " + ", ".join(medications["names"][:12]))

    ecg = context.get("ecg") or {}
    if ecg.get("classification"):
        lines.append(f"ECG classification: {ecg['classification']}")

    mood = context.get("state_of_mind") or {}
    if mood.get("valence") or mood.get("labels"):
        lines.append(f"State of mind: {mood.get('valence') or ''} {', '.join(mood.get('labels') or [])}".strip())

    if context.get("types_requested"):
        lines.append(f"Apple Health types included in the last read request: {context['types_requested']}")

    text = "\n".join(line for line in lines if line.strip())
    if len(text) > MAX_BRIEF_CHARS:
        return text[: MAX_BRIEF_CHARS - 3] + "..."
    return text
