# MedAI Platform Reference

## Environment Variables

### Frontend
| Variable | Purpose |
|----------|----------|
| `REACT_APP_API_URL` | Backend base URL (e.g. `https://xxx.railway.app` or `http://localhost:8000`) |

### Backend (ai_backend)
| Variable | Purpose |
|----------|----------|
| `OPENAI_API_KEY` | Required for AI features (GPT-4, symptom analysis, etc.) |
| `HUGGINGFACE_API_KEY` | Optional (BioGPT, medical models) |
| `GOOGLE_CLOUD_API_KEY` | Optional (speech, voice analysis) |

## Backend Ports

- **8000**: ai_backend (FastAPI) – primary backend
- **8080**: Spring Boot (if used) – legacy
- **3000**: React frontend

## Key API Response Shapes

### Scan Analysis (`POST /analyze/scan`)
```json
{
  "success": true,
  "file_id": "uuid",
  "analysis": { "findings": [], "recommendations": [] },
  "timestamp": "ISO8601"
}
```

### Bloodwork Enhanced (`POST /analyze/bloodwork/enhanced`)
```json
{
  "success": true,
  "analysis": {
    "lab_values": [],
    "abnormalities": [],
    "recommendations": [],
    "cancer_risk": {},
    "life_expectancy": {}
  }
}
```

### Surgical Guide (`GET /medical-records/surgical-guide/{name}`)
```json
{
  "success": true,
  "procedure": { "preOp": [], "procedure": [], "postOp": [], "complications": [] }
}
```

## Frontend API Usage

```javascript
import api from './services/api';

// GET
const { data } = await api.get('/medical-records/surgical-procedures');

// POST with FormData
const formData = new FormData();
formData.append('file', file);
formData.append('patient_id', patientId);
const { data } = await api.post('/analyze/scan', formData);
```

## Running Locally

```bash
# Backend
cd ai_backend && python main.py   # or: uvicorn main:app --reload

# Frontend
cd frontend && npm start
```

Ensure `REACT_APP_API_URL=http://localhost:8000` when using ai_backend locally.
