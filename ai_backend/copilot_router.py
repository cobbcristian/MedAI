"""Doctor Copilot routes (shared by main.py deployment variants)."""
import json
from typing import Optional

from fastapi import APIRouter, Depends, Form, Header, HTTPException
from typing import Dict

from auth import get_user_by_token
from services.doctor_copilot import DoctorCopilotService, NoteContext


async def _require_clinician_user(authorization: Optional[str] = Header(None)) -> Dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    token = authorization.replace("Bearer ", "").strip()
    result = get_user_by_token(token)
    if not result:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    user = result["user"]
    role = (user.get("role") or "").lower()
    if role not in ("doctor", "admin"):
        raise HTTPException(status_code=403, detail="Clinician or admin access required")
    return user


router = APIRouter(tags=["copilot"], dependencies=[Depends(_require_clinician_user)])
_copilot_svc: DoctorCopilotService | None = None


def _get_copilot() -> DoctorCopilotService:
    global _copilot_svc
    if _copilot_svc is None:
        _copilot_svc = DoctorCopilotService()
    return _copilot_svc


@router.post("/copilot/generate-soap")
async def generate_soap_note(
    context: str = Form(...),
    doctor_notes: Optional[str] = Form(None),
    style_preference: str = Form("comprehensive"),
):
    try:
        context_data = json.loads(context)
        note_context = NoteContext(**context_data)
        result = await _get_copilot().generate_soap_note(
            context=note_context,
            doctor_notes=doctor_notes,
            style_preference=style_preference,
        )
        return {
            "suggestion_type": result.suggestion_type,
            "content": result.content,
            "confidence": result.confidence,
            "reasoning": result.reasoning,
            "alternatives": result.alternatives,
            "references": result.references,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/copilot/suggest-labs")
async def suggest_lab_tests(
    context: str = Form(...),
    suspected_conditions: Optional[str] = Form(None),
):
    try:
        context_data = json.loads(context)
        note_context = NoteContext(**context_data)
        suspected_conditions_list = json.loads(suspected_conditions) if suspected_conditions else None
        result = await _get_copilot().suggest_lab_tests(
            context=note_context,
            suspected_conditions=suspected_conditions_list,
        )
        return {
            "suggestion_type": result.suggestion_type,
            "content": result.content,
            "confidence": result.confidence,
            "reasoning": result.reasoning,
            "alternatives": result.alternatives,
            "references": result.references,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/copilot/suggest-diagnosis")
async def suggest_diagnosis(
    context: str = Form(...),
    include_differential: bool = Form(True),
    include_confidence: bool = Form(True),
):
    try:
        context_data = json.loads(context)
        note_context = NoteContext(**context_data)
        result = await _get_copilot().suggest_diagnosis(
            context=note_context,
            include_differential=include_differential,
            include_confidence=include_confidence,
        )
        return {
            "suggestion_type": result.suggestion_type,
            "content": result.content,
            "confidence": result.confidence,
            "reasoning": result.reasoning,
            "alternatives": result.alternatives,
            "references": result.references,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/copilot/explain-diagnosis")
async def explain_diagnosis_to_patient(
    diagnosis: str = Form(...),
    context: str = Form(...),
    education_level: str = Form("high_school"),
    language: str = Form("English"),
):
    try:
        context_data = json.loads(context)
        note_context = NoteContext(**context_data)
        result = await _get_copilot().explain_diagnosis_to_patient(
            diagnosis=diagnosis,
            context=note_context,
            education_level=education_level,
            language=language,
        )
        return {
            "suggestion_type": result.suggestion_type,
            "content": result.content,
            "confidence": result.confidence,
            "reasoning": result.reasoning,
            "alternatives": result.alternatives,
            "references": result.references,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/copilot/suggest-followup")
async def suggest_follow_up_plan(
    context: str = Form(...),
    diagnosis: str = Form(...),
    treatment_initiated: Optional[str] = Form(None),
):
    try:
        context_data = json.loads(context)
        note_context = NoteContext(**context_data)
        treatment_list = json.loads(treatment_initiated) if treatment_initiated else None
        result = await _get_copilot().suggest_follow_up_plan(
            context=note_context,
            diagnosis=diagnosis,
            treatment_initiated=treatment_list,
        )
        return {
            "suggestion_type": result.suggestion_type,
            "content": result.content,
            "confidence": result.confidence,
            "reasoning": result.reasoning,
            "alternatives": result.alternatives,
            "references": result.references,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/copilot/summarize-visit")
async def summarize_visit(
    context: str = Form(...),
    doctor_notes: str = Form(...),
    summary_type: str = Form("comprehensive"),
):
    try:
        context_data = json.loads(context)
        note_context = NoteContext(**context_data)
        result = await _get_copilot().summarize_visit(
            context=note_context,
            doctor_notes=doctor_notes,
            summary_type=summary_type,
        )
        return {
            "suggestion_type": result.suggestion_type,
            "content": result.content,
            "confidence": result.confidence,
            "reasoning": result.reasoning,
            "alternatives": result.alternatives,
            "references": result.references,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/copilot/suggest-cpt-codes")
async def suggest_cpt_codes(
    context: str = Form(...),
    procedures_performed: Optional[str] = Form(None),
    visit_complexity: str = Form("moderate"),
):
    try:
        context_data = json.loads(context)
        note_context = NoteContext(**context_data)
        procedures_list = json.loads(procedures_performed) if procedures_performed else None
        result = await _get_copilot().suggest_cpt_codes(
            context=note_context,
            procedures_performed=procedures_list,
            visit_complexity=visit_complexity,
        )
        return {
            "suggestion_type": result.suggestion_type,
            "content": result.content,
            "confidence": result.confidence,
            "reasoning": result.reasoning,
            "alternatives": result.alternatives,
            "references": result.references,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/copilot/summarize-long-chart")
async def summarize_long_chart(
    context: str = Form(...),
    chart_text: str = Form(...),
    focus_area: str = Form("clinical_risks"),
):
    try:
        context_data = json.loads(context)
        note_context = NoteContext(**context_data)
        result = await _get_copilot().summarize_long_chart(
            context=note_context,
            chart_text=chart_text,
            focus_area=focus_area,
        )
        return {
            "suggestion_type": result.suggestion_type,
            "content": result.content,
            "confidence": result.confidence,
            "reasoning": result.reasoning,
            "alternatives": result.alternatives,
            "references": result.references,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/copilot/generate-followup-tasks")
async def generate_follow_up_tasks(
    context: str = Form(...),
    diagnosis: str = Form(...),
    treatment_plan: str = Form(""),
):
    try:
        context_data = json.loads(context)
        note_context = NoteContext(**context_data)
        result = await _get_copilot().generate_follow_up_tasks(
            context=note_context,
            diagnosis=diagnosis,
            treatment_plan=treatment_plan,
        )
        return {
            "suggestion_type": result.suggestion_type,
            "content": result.content,
            "confidence": result.confidence,
            "reasoning": result.reasoning,
            "alternatives": result.alternatives,
            "references": result.references,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/copilot/review-medications")
async def review_medications_for_safety(
    context: str = Form(...),
    candidate_medications: str = Form("[]"),
):
    try:
        context_data = json.loads(context)
        meds = json.loads(candidate_medications) if candidate_medications else []
        note_context = NoteContext(**context_data)
        result = await _get_copilot().review_medications_for_safety(
            context=note_context,
            candidate_medications=meds if isinstance(meds, list) else [],
        )
        return {
            "suggestion_type": result.suggestion_type,
            "content": result.content,
            "confidence": result.confidence,
            "reasoning": result.reasoning,
            "alternatives": result.alternatives,
            "references": result.references,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/copilot/ambient-note-draft")
async def generate_ambient_note_draft(
    context: str = Form(...),
    visit_transcript: str = Form(...),
):
    try:
        context_data = json.loads(context)
        note_context = NoteContext(**context_data)
        result = await _get_copilot().generate_ambient_note_draft(
            context=note_context,
            visit_transcript=visit_transcript,
        )
        return {
            "suggestion_type": result.suggestion_type,
            "content": result.content,
            "confidence": result.confidence,
            "reasoning": result.reasoning,
            "alternatives": result.alternatives,
            "references": result.references,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
