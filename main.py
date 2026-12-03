from fastapi import FastAPI, File, UploadFile, HTTPException, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import uvicorn
import os
import uuid
import base64
from datetime import datetime
from typing import Optional, Dict, Any, List
import json

app = FastAPI(
    title="AI Telemedicine Analysis API",
    description="AI-powered medical scan analysis, bloodwork parsing, and recovery prediction",
    version="1.0.0"
)

# CORS middleware for React frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allow all origins for deployment
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
async def root():
    return {
        "message": "AI Telemedicine Analysis API", 
        "status": "running",
        "features": [
            "Bloodwork Analysis with Cancer Risk Assessment",
            "X-ray AI Analysis with Doctor Notes", 
            "Medication Tracking and Life Impact Analysis",
            "Vaccination Records and Missing Vaccines",
            "Surgical Procedure Guides for Doctors"
        ]
    }

@app.get("/health")
async def health_check():
    return {"status": "healthy", "timestamp": datetime.now().isoformat()}

@app.get("/test")
async def test_endpoint():
    return {
        "message": "Test endpoint working", 
        "features": [
            "Bloodwork Analysis with Cancer Risk Assessment",
            "X-ray AI Analysis with Doctor Notes",
            "Medication Tracking and Life Impact Analysis", 
            "Vaccination Records and Missing Vaccines",
            "Surgical Procedure Guides for Doctors"
        ]
    }

@app.post("/analyze/bloodwork/enhanced")
async def analyze_bloodwork_enhanced(
    file: UploadFile = File(...),
    patient_id: Optional[str] = Form(None),
    patient_age: Optional[int] = Form(50),
    patient_gender: Optional[str] = Form("unknown")
):
    """
    Enhanced bloodwork analysis with cancer risk and life expectancy assessment
    """
    try:
        # Simulate processing time
        import time
        time.sleep(1)
        
        # Mock analysis results
        analysis_result = {
            "lab_values": [
                {
                    "name": "Hemoglobin",
                    "value": 14.2,
                    "unit": "g/dL",
                    "reference_range": "13.5-17.5",
                    "status": "normal",
                    "significance": "Normal hemoglobin levels"
                },
                {
                    "name": "White Blood Cell Count",
                    "value": 11.5,
                    "unit": "K/μL",
                    "reference_range": "4.5-11.0",
                    "status": "high",
                    "significance": "Elevated WBC count may indicate infection"
                }
            ],
            "abnormalities": ["Elevated WBC count"],
            "recommendations": [
                "Monitor for signs of infection",
                "Consider follow-up CBC in 2 weeks",
                "Review recent medical history"
            ],
            "urgency_level": "medium",
            "suggested_tests": ["CBC with differential", "CRP", "ESR"],
            "cancer_risk": {
                "risk_level": "low",
                "probability": 0.05,
                "factors": ["Age", "Normal hemoglobin"],
                "recommendations": ["Continue routine screening"]
            },
            "life_expectancy": {
                "current_estimate": 78,
                "factors_affecting": ["Good overall health", "Normal hemoglobin"],
                "interventions": ["Regular exercise", "Balanced diet"],
                "confidence": 0.85
            },
            "interventions": ["Monitor WBC", "Regular checkups"],
            "medications": ["None recommended at this time"],
            "processing_time": 1.2
        }
        
        return {
            "success": True,
            "file_id": str(uuid.uuid4()),
            "analysis": analysis_result,
            "timestamp": datetime.now().isoformat()
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/medical-records/medication-analysis")
async def analyze_medication_history(
    medication_data: str = Form(...),
    patient_id: Optional[str] = Form(None)
):
    """
    Analyze medication history and provide recommendations
    """
    try:
        # Mock medication analysis
        analysis_result = {
            "medications": [
                {
                    "medication_name": "Lisinopril",
                    "dosage": "10mg daily",
                    "start_date": "2023-01-15",
                    "reason": "Hypertension management",
                    "effectiveness": "Good blood pressure control",
                    "side_effects": ["Dry cough", "Dizziness"],
                    "ai_recommendation": "Continue current dosage",
                    "life_impact": "Positive - reduces cardiovascular risk",
                    "dosage_recommendation": "maintain",
                    "long_term_effects": ["Reduced stroke risk", "Kidney protection"]
                }
            ],
            "overall_assessment": "Medication regimen appears appropriate",
            "recommendations": [
                "Continue current medications",
                "Monitor blood pressure regularly",
                "Report any new side effects"
            ]
        }
        
    return {
            "success": True,
            "analysis": analysis_result,
            "timestamp": datetime.now().isoformat()
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/medical-records/vaccination-analysis")
async def analyze_vaccination_records(
    vaccination_data: str = Form(...),
    patient_age: int = Form(...),
    patient_conditions: Optional[str] = Form(None)
):
    """
    Analyze vaccination records and identify missing vaccines
    """
    try:
        # Mock vaccination analysis
        analysis_result = {
            "completed_vaccinations": [
                {
                    "name": "COVID-19",
                    "date": "2023-03-15",
                    "type": "mRNA",
                    "reaction": "Mild arm soreness",
                    "ai_analysis": "Good immune response",
                    "risk_if_missed": "High risk of severe COVID",
                    "risk_if_taken": "Minimal risk"
                }
            ],
            "missing_vaccinations": [
                {
                    "name": "Influenza",
                    "recommended_age": "Annual",
                    "risk_level": "medium",
                    "ai_analysis": "Recommended for all adults",
                    "urgency": "Schedule within 30 days"
                }
            ],
            "recommendations": [
                "Get annual flu shot",
                "Consider pneumococcal vaccine",
                "Stay up to date with COVID boosters"
            ]
        }
        
    return {
            "success": True,
            "analysis": analysis_result,
            "timestamp": datetime.now().isoformat()
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/medical-records/surgical-guide/{procedure_name}")
async def get_surgical_procedure_guide(procedure_name: str):
    """
    Get detailed surgical procedure guide
    """
    try:
        # Mock surgical guide
        guide = {
            "procedure_name": procedure_name,
            "aiGuide": {
                "preOp": [
                    "Complete blood work and imaging",
                    "Stop blood thinners 7 days prior",
                    "Fast for 8 hours before surgery",
                    "Arrange post-operative care",
                    "Complete pre-operative assessment"
                ],
                "procedure": [
                    "Administer anesthesia",
                    "Make surgical incision",
                    "Perform surgical procedure",
                    "Close incision with sutures",
                    "Apply sterile dressing"
                ],
                "postOp": [
                    "Monitor vital signs",
                    "Manage pain with prescribed medications",
                    "Encourage early ambulation",
                    "Monitor for complications",
                    "Schedule follow-up appointment"
                ],
                "complications": [
                    "Infection at surgical site",
                    "Bleeding or hematoma",
                    "Blood clots (DVT)",
                    "Anesthesia complications",
                    "Delayed wound healing"
                ]
            }
        }
        
        return {
            "success": True,
            **guide
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/medical-records/surgical-procedures")
async def get_available_surgical_procedures():
    """
    Get list of available surgical procedures
    """
    procedures = [
        "Appendectomy",
        "Cholecystectomy", 
        "Hernia Repair",
        "Cataract Surgery",
        "Knee Arthroscopy",
        "Cardiac Bypass",
        "Hip Replacement"
    ]
    
    return {
        "success": True,
        "procedures": procedures,
        "timestamp": datetime.now().isoformat()
    }

@app.post("/medical-records/comprehensive-analysis")
async def get_comprehensive_medical_analysis(
    patient_id: str = Form(...),
    bloodwork_file: Optional[UploadFile] = File(None),
    medication_data: Optional[str] = Form(None),
    vaccination_data: Optional[str] = Form(None),
    patient_age: Optional[int] = Form(50),
    patient_gender: Optional[str] = Form("unknown"),
    patient_conditions: Optional[str] = Form(None)
):
    """
    Comprehensive medical analysis combining all data sources
    """
    try:
        # Mock comprehensive analysis
        comprehensive_analysis = {
            "patient_id": patient_id,
            "bloodwork_analysis": {
                "hemoglobin": {"value": 12.5, "unit": "g/dL", "normal": "12.0-15.5", "status": "normal"},
                "whiteBloodCells": {"value": 11.2, "unit": "K/µL", "normal": "4.5-11.0", "status": "high"},
                "platelets": {"value": 250, "unit": "K/µL", "normal": "150-450", "status": "normal"},
                "glucose": {"value": 95, "unit": "mg/dL", "normal": "70-100", "status": "normal"},
                "cholesterol": {"value": 220, "unit": "mg/dL", "normal": "<200", "status": "high"},
                "creatinine": {"value": 1.2, "unit": "mg/dL", "normal": "0.6-1.2", "status": "borderline"}
            },
            "medication_analysis": [
                {
                    "medication_name": "Lisinopril",
                    "dosage": "10mg daily",
                    "reason": "Hypertension",
                    "effectiveness": "Good - BP reduced from 150/95 to 125/80",
                    "side_effects": ["Mild dry cough"],
                    "ai_recommendation": "Continue current dosage, monitor kidney function",
                    "life_impact": "Positive - reduces cardiovascular risk"
                },
                {
                    "medication_name": "Metformin",
                    "dosage": "500mg twice daily",
                    "reason": "Type 2 Diabetes",
                    "effectiveness": "Excellent - A1C reduced from 7.2% to 6.1%",
                    "side_effects": ["Mild gastrointestinal upset"],
                    "ai_recommendation": "Continue current dosage, consider adding exercise",
                    "life_impact": "Positive - significantly reduces diabetes complications"
                }
            ],
            "vaccination_analysis": {
                "completed_vaccines": [
                    {"name": "COVID-19", "date": "2023-12-15", "type": "Booster", "reaction": "Mild arm soreness"},
                    {"name": "Flu Shot", "date": "2023-10-20", "type": "Annual", "reaction": "None"}
                ],
                "missing_vaccines": [
                    {"name": "Tetanus", "due_date": "2024-06-15", "importance": "High"},
                    {"name": "Pneumonia", "due_date": "2024-09-20", "importance": "Medium"}
                ],
                "overall_risk": "Low"
            },
            "overall_health_assessment": {
                "risk_level": "low",
                "recommendations": ["Continue current medications", "Monitor cholesterol levels"],
                "priority_actions": ["Schedule annual physical"],
                "health_score": 85
            }
        }
        
        return {
            "success": True,
            "comprehensive_analysis": comprehensive_analysis,
            "timestamp": datetime.now().isoformat()
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run(app, host="0.0.0.0", port=port)