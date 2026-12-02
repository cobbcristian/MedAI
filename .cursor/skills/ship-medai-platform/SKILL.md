---
name: ship-medai-platform
description: Guides development of the MedAI AI Telemedicine platform toward production. Use when working on AI_Telemedicine, MedAI, healthcare features, deployment, replacing mock data, integrating APIs, or making the software production-ready.
---

# Ship MedAI Platform

This skill guides the agent when developing the MedAI (AI Telemedicine) platform. The goal is to **make the software real**: ship working features, connect real APIs, and deploy successfully.

## Project Overview

**MedAI** is pivoting to a consumer preventive healthcare company (Function Health + Hims & Hers + Prenuvo model) with:
- Marketing site, memberships, Diagnostics / Imaging / Men / Women / Longevity services
- Patient health hub, bloodwork & imaging journey, AI assistant, telemedicine
- Provider/admin tools retained: doctor copilot, records, video, Stripe subscriptions

**Stack**: React 18 + Material-UI (frontend), FastAPI (Python backend), OpenAI for AI features.

**Brand**: "Know more. Live better. Stay ahead." Consumer routes live under `/`, `/memberships`, `/services/*`; clinical app under `/login` and dashboards.

## Project Structure

| Path | Purpose |
|------|---------|
| `frontend/` | React app (port 3000) |
| `ai_backend/` | Full FastAPI backend with AI services (port 8000) |
| `main.py` | Simpler root API (port 8000) – fallback or quick deploy |
| `frontend/src/services/api.js` | Axios client; uses `REACT_APP_API_URL` or Railway URL; falls back to mock on error |

**Primary backend**: `ai_backend/main.py` – scan analysis, bloodwork, surgical guide, medication/vaccination, doctor copilot, security, etc.

## Making Features Real

### 1. Replace Mock Data

When a feature uses mock data or `setTimeout` placeholders:

1. **Identify the real API**: Check `ai_backend/main.py` for the endpoint.
2. **Update frontend**: Call the real API via `api` from `frontend/src/services/api.js`.
3. **Handle loading/error states**: Show loading, handle failures, optionally fall back to mock only when backend is unreachable.
4. **Match response shape**: Ensure frontend expects the same structure as the backend returns.

### 2. API Base URL

- **Local**: `http://localhost:8000` (ai_backend) or `http://localhost:8080` (if using Spring Boot)
- **Production**: `REACT_APP_API_URL` env var (e.g. Railway URL)
- **Proxy**: Root `package.json` may proxy to 8080; ai_backend runs on 8000.

Ensure frontend points to the correct backend. For ai_backend: `REACT_APP_API_URL=http://localhost:8000`.

### 3. Medical AI Disclaimers

For any AI health advice, symptom analysis, or diagnosis suggestions:

- Add a disclaimer: "This is not medical advice. Consult a healthcare provider."
- Do not present AI output as definitive diagnosis.
- Prefer "suggested" / "possible" language over "diagnosis" / "certain".

## Deployment Checklist

Before deploying:

- [ ] `REACT_APP_API_URL` set to production backend URL
- [ ] Backend CORS includes frontend origin
- [ ] `OPENAI_API_KEY` in backend env for AI features
- [ ] JWT/security keys configured (see `API_KEYS_GUIDE.md`)
- [ ] Health checks: `/health` (backend), frontend loads
- [ ] No hardcoded localhost in production builds

**Deploy targets**: Vercel (frontend), Railway (backend). See `LIVE_DEPLOYMENT_GUIDE.md`.

## Conventions

- **Frontend**: Material-UI components, React Router, `frontend/src/components/` for pages
- **Backend**: FastAPI, `Form()` and `File()` for multipart, JSON for structured data
- **Paths**: Use forward slashes (`frontend/src/...`), not backslashes
- **API responses**: Prefer `{ "success": true, ... }` for consistency

## Common Endpoints

| Feature | Endpoint | Method |
|---------|----------|--------|
| Scan analysis | `/analyze/scan` | POST |
| Bloodwork | `/analyze/bloodwork`, `/analyze/bloodwork/enhanced` | POST |
| Surgical guide | `/medical-records/surgical-guide/{name}` | GET |
| Surgical procedures | `/medical-records/surgical-procedures` | GET |
| Medication analysis | `/medical-records/medication-analysis` | POST |
| Vaccination analysis | `/medical-records/vaccination-analysis` | POST |
| Comprehensive analysis | `/medical-records/comprehensive-analysis` | POST |
| Health check | `/health` | GET |

## When Adding New Features

1. **Backend first**: Add FastAPI route in `ai_backend/main.py` and service in `ai_backend/services/`.
2. **Frontend**: Create/update component, call API via `api` from `api.js`.
3. **Error handling**: Show user-friendly messages; avoid exposing raw errors.
4. **Disclaimers**: Add medical disclaimers for AI health outputs.

## Reference

- API details and env vars: [API_KEYS_GUIDE.md](../../../API_KEYS_GUIDE.md)
- Deployment steps: [LIVE_DEPLOYMENT_GUIDE.md](../../../LIVE_DEPLOYMENT_GUIDE.md)
- Detailed API reference: [reference.md](reference.md)
- Full backend routes: `ai_backend/main.py`
