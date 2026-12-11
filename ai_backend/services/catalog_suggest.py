"""Rule-based lab and scan bundle suggestions.

Reasons stay short and are returned only to the signed-in member. Callers must
not write the health summary or the reasons to logs.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional, Sequence, Tuple


def _has(goals: Sequence[str], *needles: str) -> bool:
    blob = " ".join(goals)
    return any(needle in blob for needle in needles)


def suggest_catalog(
    items: Sequence[Dict[str, Any]],
    *,
    age: Optional[int],
    sex: Optional[str],
    goals: Sequence[str],
    condition_names: Sequence[str] = (),
) -> Tuple[List[Dict[str, Any]], List[str]]:
    sex_value = (sex or "").lower()
    if "female" in sex_value:
        sex_value = "female"
    elif "male" in sex_value:
        sex_value = "male"
    else:
        sex_value = "any"
    goal_text = [str(goal).strip().lower() for goal in goals if str(goal).strip()]
    conditions = " ".join(condition_names).lower()
    years = age if isinstance(age, int) else None

    picks: List[Tuple[str, str]] = [
        ("essentials-baseline", "Essentials is a starting blood panel for preventive checkups."),
    ]
    if sex_value == "female":
        picks.append(("hormones-female", "Hormone panel uses female reference context."))
    elif sex_value == "male":
        picks.append(("hormones-male", "Hormone panel uses male reference context."))
    elif _has(goal_text, "hormone"):
        picks.append(("hormones-female", "A hormone goal was selected and sex was not set, so both hormone panels are listed."))
        picks.append(("hormones-male", "A hormone goal was selected and sex was not set, so both hormone panels are listed."))
    if (years is not None and years >= 40) or _has(goal_text, "heart", "cholesterol", "metabolic"):
        picks.append(("heart-metabolic", "Heart and metabolic bloodwork matches this age or goal."))
        picks.append(("advanced-lipids", "ApoB and Lp(a) add lipid detail beyond a basic cholesterol test."))
    if _has(goal_text, "thyroid") or "thyroid" in conditions:
        picks.append(("thyroid", "Thyroid bloodwork matches a thyroid goal or a condition on file."))
    if _has(goal_text, "nutrient", "vitamin", "energy", "fatigue"):
        picks.append(("nutrients-vitamins", "Nutrient panel matches an energy or vitamin goal."))
    if _has(goal_text, "inflammation", "crp"):
        picks.append(("inflammation", "Inflammation panel matches that goal."))
    if _has(goal_text, "liver", "kidney"):
        picks.append(("liver-kidney", "Liver and kidney panel matches that goal."))
    if _has(goal_text, "cancer", "screening"):
        picks.append(("cancer-markers", "Cancer-marker bloodwork is optional and needs a clinician to interpret."))
    if _has(goal_text, "autoimmune"):
        picks.append(("autoimmune", "Autoimmune panel matches that goal."))
    if _has(goal_text, "sti", "sexual"):
        picks.append(("sti-screen", "STI bloodwork matches that goal."))
    if (years is not None and years >= 45) or _has(goal_text, "heart", "imaging", "scan"):
        picks.append(("coronary-calcium-ct", "Coronary calcium CT is a common heart-imaging choice from midlife."))
    if _has(goal_text, "body composition", "composition", "dexa", "muscle"):
        picks.append(("dexa-body-composition", "DEXA matches a body-composition goal."))
    if _has(goal_text, "brain", "head", "migraine"):
        picks.append(("head-brain-mri", "Head MRI matches a brain or headache goal."))
    if _has(goal_text, "torso", "chest", "abdomen"):
        picks.append(("torso-mri", "Torso MRI matches a chest or abdomen imaging goal."))
    if _has(goal_text, "full", "whole body"):
        picks.append(("full-body-mri", "Full-body MRI matches a whole-body imaging goal."))

    available = {item["slug"]: item for item in items if item.get("available")}
    chosen: List[Dict[str, Any]] = []
    reasons: List[str] = []
    seen = set()
    for slug, reason in picks:
        if slug in seen or slug not in available:
            continue
        seen.add(slug)
        chosen.append(available[slug])
        reasons.append(reason)
    return chosen, reasons
