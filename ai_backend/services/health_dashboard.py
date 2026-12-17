"""Group a stored Apple Health summary the way the Health dashboard renders it."""
from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

_CAMEL = re.compile(r"([a-z0-9])([A-Z])")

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
    ("HKQuantityTypeIdentifierBodyMass", "Weight", "kg"),
    ("HKQuantityTypeIdentifierBodyMassIndex", "BMI", "count"),
    ("HKQuantityTypeIdentifierBodyFatPercentage", "Body fat", "%"),
    ("HKQuantityTypeIdentifierLeanBodyMass", "Lean body mass", "kg"),
    ("HKQuantityTypeIdentifierWaistCircumference", "Waist circumference", "m"),
    ("HKQuantityTypeIdentifierHeight", "Height", "m"),
    ("HKQuantityTypeIdentifierBodyTemperature", "Body temperature", "degC"),
    ("HKQuantityTypeIdentifierBasalBodyTemperature", "Basal body temperature", "degC"),
    ("HKQuantityTypeIdentifierAppleSleepingWristTemperature", "Sleeping wrist temperature", "degC"),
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
    for group in ("labs", "conditions", "medications", "immunizations", "allergies", "vitals", "procedures", "coverage", "notes"):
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

    heart = rows(HEART)
    blood = rows(BLOOD)
    body = rows(BODY)
    used = set(CANONICAL_IDS)
    used.update(
        {
            "HKWorkoutTypeIdentifier",
            "HKCategoryTypeIdentifierSleepAnalysis",
            "HKCategoryTypeIdentifierMindfulSession",
            "HKClinicalTypeIdentifier",
        }
    )
    buckets: Dict[str, List[Dict[str, Any]]] = {
        "activity": [],
        "heart": [],
        "blood": [],
        "body": [],
        "mobility": [],
        "respiratory": [],
        "hearing": [],
        "nutrition": [],
        "reproductive": [],
        "symptoms": [],
        "other": [],
    }

    def add_extra(identifier: str, item: Dict[str, Any]) -> None:
        if identifier in used:
            return
        used.add(identifier)
        buckets[_bucket(identifier)].append(item)

    for metric in context.get("metrics") or []:
        if not isinstance(metric, dict):
            continue
        identifier = metric.get("id")
        if not isinstance(identifier, str):
            continue
        add_extra(identifier, _metric_item(identifier, _pretty(identifier), metric.get("unit") or "", metric))

    for source in (context.get("cycle") or [], context.get("categories") or []):
        if not isinstance(source, list):
            continue
        for row in source:
            if not isinstance(row, dict):
                continue
            identifier = row.get("id") or row.get("name")
            if not isinstance(identifier, str) or not identifier:
                continue
            latest = row.get("latest")
            add_extra(
                identifier,
                _special(
                    identifier,
                    _pretty(identifier),
                    "",
                    None,
                    None,
                    row.get("count_30d"),
                    "unknown",
                    str(latest) if latest else None,
                ),
            )

    for item in workouts.get("activities") or []:
        if not isinstance(item, dict):
            continue
        activity_name = item.get("activity")
        if not isinstance(activity_name, str) or not activity_name:
            continue
        activity_id = f"workout-activity-{activity_name}"
        if activity_id in used:
            continue
        used.add(activity_id)
        minutes = item.get("minutes")
        count = item.get("count")
        buckets["activity"].append(
            _special(
                activity_id,
                activity_name,
                "min",
                minutes,
                item.get("minutes_7d"),
                minutes,
                "unknown",
                f"{count} sessions in 30 days" if count is not None else None,
            )
        )

    activity.extend(buckets["activity"])
    heart.extend(buckets["heart"])
    blood.extend(buckets["blood"])
    body.extend(buckets["body"])
    other.extend(buckets["other"])

    groups = [
        {"id": "activity", "title": "Activity", "items": activity},
        {"id": "heart", "title": "Heart", "items": heart},
        {"id": "blood", "title": "Blood", "items": blood},
        {"id": "body", "title": "Body Measurements", "items": body},
    ]
    for group_id, title in (
        ("mobility", "Mobility"),
        ("respiratory", "Respiratory"),
        ("hearing", "Hearing"),
        ("nutrition", "Nutrition"),
        ("reproductive", "Reproductive Health"),
        ("symptoms", "Symptoms"),
    ):
        if buckets[group_id]:
            groups.append({"id": group_id, "title": title, "items": buckets[group_id]})
    groups.append({"id": "other", "title": "Other", "items": other})
    return {"groups": groups}


def _pretty(identifier: str) -> str:
    name = identifier
    for prefix in (
        "HKQuantityTypeIdentifier",
        "HKCategoryTypeIdentifier",
        "HKClinicalTypeIdentifier",
        "HKCorrelationTypeIdentifier",
    ):
        if name.startswith(prefix):
            name = name[len(prefix):]
            break
    return _CAMEL.sub(r"\1 \2", name).replace("_", " ").strip() or identifier


def _bucket(identifier: str) -> str:
    if "Dietary" in identifier or identifier.endswith("NumberOfAlcoholicBeverages"):
        return "nutrition"
    if any(
        token in identifier
        for token in (
            "HeartRate",
            "AtrialFibrillation",
            "PeripheralPerfusion",
            "Electrodermal",
            "HighHeartRate",
            "LowHeartRate",
            "IrregularHeart",
            "Hypertension",
        )
    ):
        return "heart"
    if any(token in identifier for token in ("BloodPressure", "BloodGlucose", "Insulin", "BloodAlcohol")):
        return "blood"
    if any(
        token in identifier
        for token in ("BodyMass", "BodyFat", "LeanBody", "Height", "Waist", "BodyTemperature", "BasalBody")
    ):
        return "body"
    if "Audio" in identifier:
        return "hearing"
    if any(
        token in identifier
        for token in (
            "Respiratory",
            "OxygenSaturation",
            "VO2Max",
            "Inhaler",
            "ForcedExpiratory",
            "ForcedVital",
            "PeakExpiratory",
        )
    ):
        return "respiratory"
    if "HeartRate" not in identifier and any(
        token in identifier for token in ("Walking", "Stair", "Steadiness", "SixMinute")
    ):
        return "mobility"
    if any(
        token in identifier
        for token in (
            "Step",
            "Distance",
            "Energy",
            "Flights",
            "Exercise",
            "Stand",
            "MoveTime",
            "Swim",
            "Cycling",
            "Running",
            "NikeFuel",
            "PushCount",
            "Rowing",
            "Paddle",
            "Skating",
            "Skiing",
        )
    ):
        return "activity"
    if any(
        token in identifier
        for token in (
            "Menstrual",
            "Pregnancy",
            "Ovulation",
            "Cervical",
            "Contraceptive",
            "Lactation",
            "Menopause",
            "Progesterone",
            "Intermenstrual",
            "Bleeding",
            "Sexual",
            "Vaginal",
        )
    ):
        return "reproductive"
    if identifier.startswith("HKCategoryTypeIdentifier"):
        return "symptoms"
    return "other"
