"""Group a stored Apple Health summary the way the Health dashboard renders it."""
from __future__ import annotations

from typing import Any, Dict, List, Optional

# Quantity identifiers the dashboard always lists, even when Apple Health has no sample yet.
ACTIVITY = (
    ("HKQuantityTypeIdentifierActiveEnergyBurned", "Active energy", "kcal"),
    ("HKQuantityTypeIdentifierStepCount", "Steps", "count"),
    ("HKQuantityTypeIdentifierDistanceWalkingRunning", "Walking + running distance", "m"),
    ("HKQuantityTypeIdentifierDistanceCycling", "Cycling distance", "m"),
    ("HKQuantityTypeIdentifierFlightsClimbed", "Flights climbed", "count"),
    ("HKQuantityTypeIdentifierAppleExerciseTime", "Exercise time", "min"),
    ("HKQuantityTypeIdentifierSixMinuteWalkTestDistance", "Six-minute walk distance", "m"),
    ("HKQuantityTypeIdentifierWalkingAsymmetryPercentage", "Walking asymmetry", "%"),
    ("HKQuantityTypeIdentifierWalkingDoubleSupportPercentage", "Double support", "%"),
    ("HKQuantityTypeIdentifierWalkingStepLength", "Step length", "m"),
    ("HKQuantityTypeIdentifierWalkingSpeed", "Walking speed", "m/s"),
)
HEART = (
    ("HKQuantityTypeIdentifierHeartRate", "Heart rate", "count/min"),
    ("HKQuantityTypeIdentifierRestingHeartRate", "Resting heart rate", "count/min"),
    ("HKQuantityTypeIdentifierWalkingHeartRateAverage", "Walking heart rate average", "count/min"),
    ("HKQuantityTypeIdentifierHeartRateVariabilitySDNN", "Heart rate variability (SDNN)", "ms"),
    ("HKQuantityTypeIdentifierRespiratoryRate", "Respiratory rate", "count/min"),
    ("HKQuantityTypeIdentifierOxygenSaturation", "Oxygen saturation", "%"),
    ("HKQuantityTypeIdentifierVO2Max", "VO2 max", "ml/(kg*min)"),
)
BLOOD = (
    ("HKQuantityTypeIdentifierBloodPressureSystolic", "Blood pressure systolic", "mmHg"),
    ("HKQuantityTypeIdentifierBloodPressureDiastolic", "Blood pressure diastolic", "mmHg"),
    ("HKQuantityTypeIdentifierBloodGlucose", "Blood glucose", "mg/dL"),
)
BODY = (
    ("HKQuantityTypeIdentifierBodyFatPercentage", "Body fat", "%"),
    ("HKQuantityTypeIdentifierBodyMass", "Weight", "kg"),
    ("HKQuantityTypeIdentifierBodyMassIndex", "BMI", "count"),
    ("HKQuantityTypeIdentifierLeanBodyMass", "Lean body mass", "kg"),
    ("HKQuantityTypeIdentifierHeight", "Height", "m"),
    ("HKQuantityTypeIdentifierBodyTemperature", "Body temperature", "degC"),
)
OTHER_METRICS = (
    ("HKQuantityTypeIdentifierEnvironmentalAudioExposure", "Environmental audio exposure", "dBASPL"),
    ("HKQuantityTypeIdentifierHeadphoneAudioExposure", "Headphone audio exposure", "dBASPL"),
)

CANONICAL_IDS = [item[0] for item in (*ACTIVITY, *HEART, *BLOOD, *BODY, *OTHER_METRICS)]


def _metric_item(identifier: str, label: str, unit: str, metric: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    metric = metric or {}
    present = any(metric.get(key) is not None for key in ("latest", "avg_7d", "avg_30d"))
    return {
        "id": identifier,
        "label": label,
        "unit": metric.get("unit") or unit,
        "latest": metric.get("latest"),
        "avg_7d": metric.get("avg_7d"),
        "avg_30d": metric.get("avg_30d"),
        "trend": metric.get("trend") if metric.get("trend") in {"up", "down", "flat", "unknown"} else "unknown",
        "present": present,
        "detail": None,
    }


def _special(identifier: str, label: str, unit: str, latest: Any, avg_7d: Any, avg_30d: Any, trend: Any, detail: Optional[str]) -> Dict[str, Any]:
    present = any(value is not None for value in (latest, avg_7d, avg_30d, detail))
    return {
        "id": identifier,
        "label": label,
        "unit": unit,
        "latest": latest,
        "avg_7d": avg_7d,
        "avg_30d": avg_30d,
        "trend": trend if trend in {"up", "down", "flat", "unknown"} else "unknown",
        "present": present,
        "detail": detail,
    }


def group_health_context(context: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    context = context if isinstance(context, dict) else {}
    by_id = {}
    for metric in context.get("metrics") or []:
        if isinstance(metric, dict) and isinstance(metric.get("id"), str):
            by_id[metric["id"]] = metric

    def rows(specs):
        return [_metric_item(identifier, label, unit, by_id.get(identifier)) for identifier, label, unit in specs]

    sleep = context.get("sleep") if isinstance(context.get("sleep"), dict) else {}
    workouts = context.get("workouts") if isinstance(context.get("workouts"), dict) else {}
    mindful = context.get("mindful") if isinstance(context.get("mindful"), dict) else {}
    clinical = context.get("clinical") if isinstance(context.get("clinical"), dict) else {}
    clinical_bits = []
    for group in ("labs", "conditions", "medications", "immunizations", "allergies", "vitals", "procedures", "coverage"):
        count = len(clinical.get(group) or [])
        if count:
            clinical_bits.append(f"{group} {count}")
    clinical_detail = ", ".join(clinical_bits) if clinical_bits else None

    workout_detail = None
    if workouts.get("minutes_7d") is not None:
        workout_detail = f"{workouts.get('minutes_7d')} min in 7 days"

    activity = rows(ACTIVITY)
    activity.insert(
        6,
        _special(
            "HKWorkoutTypeIdentifier",
            "Workouts",
            "sessions",
            workouts.get("count_7d"),
            workouts.get("count_7d"),
            workouts.get("count_30d"),
            "unknown",
            workout_detail,
        ),
    )
    other = [
        _special(
            "HKCategoryTypeIdentifierSleepAnalysis",
            "Sleep",
            "h",
            sleep.get("last_hours"),
            sleep.get("avg_7d"),
            sleep.get("avg_30d"),
            sleep.get("trend"),
            None,
        ),
        *rows(OTHER_METRICS),
        _special(
            "HKCategoryTypeIdentifierMindfulSession",
            "Mindful minutes",
            "min",
            mindful.get("minutes_30d"),
            mindful.get("minutes_7d"),
            mindful.get("minutes_30d"),
            mindful.get("trend"),
            None,
        ),
        _special(
            "HKClinicalTypeIdentifier",
            "Apple Health Records",
            "",
            None,
            None,
            None,
            "unknown",
            clinical_detail,
        ),
    ]

    used = set(CANONICAL_IDS)
    extras = []
    for metric in context.get("metrics") or []:
        if not isinstance(metric, dict):
            continue
        identifier = metric.get("id")
        if not isinstance(identifier, str) or identifier in used:
            continue
        extras.append(_metric_item(identifier, identifier, metric.get("unit") or "", metric))
        if len(extras) >= 24:
            break
    other.extend(extras)

    groups = [
        {"id": "activity", "title": "Activity", "items": activity},
        {"id": "heart", "title": "Heart", "items": rows(HEART)},
        {"id": "blood", "title": "Blood", "items": rows(BLOOD)},
        {"id": "body", "title": "Body Measurements", "items": rows(BODY)},
        {"id": "other", "title": "Other", "items": other},
    ]
    return {"groups": groups}
