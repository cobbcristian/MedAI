# Env & API keys checklist

If any real API key was pasted into a chat, a ticket, or a commit, **rotate it** at the provider and update only local `.env` files (never commit secrets).

## Where env is loaded

| File | Used by |
|------|--------|
| `AI_Telemedicine\.env` | Root; corp and ai_backend (when they load parent .env) |
| `frontend\.env` | React build (only `REACT_APP_*` are embedded) |
| `medai-research-agents\.env` | Corp runs (also loads parent .env) |

---

## Set (real values)

| Variable | Where | Used by |
|----------|--------|--------|
| `OPENAI_API_KEY` | Root + corp .env | ai_backend, MedAI Corp |
| `HUGGINGFACE_API_KEY` | Root .env | Optional AI models |
| `STRIPE_SECRET_KEY` | Root .env (backend only) | Backend payments |
| `REACT_APP_API_URL` | Root + frontend .env | Frontend API |
| `REACT_APP_AI_BACKEND_URL` | frontend .env | Frontend → AI backend |

---

## Still missing or placeholder

| Variable | Why it matters | Where to get |
|----------|----------------|--------------|
| **REACT_APP_STRIPE_PUBLISHABLE_KEY** | Must match Stripe mode (test `pk_test_` with `sk_test_`, live `pk_live_` with `sk_live_`) on the server. | Stripe Dashboard → API keys |
| **ENCRYPTION_KEY** | ai_backend PHI encryption; uses default if unset. | Generate a long random base64 string for production. |
| **JWT_SECRET** | Backend auth – REQUIRED for production. | Set a long random string on Railway. |
| **DATABASE_URL** (Postgres) | Persistent auth, chat, Growth hub **`crm_leads`**, and caregiver tables when URL starts with `postgresql`. | Railway Postgres plugin |
| **PUBLIC_WEB_URL** | Used in caregiver invite verification emails (`/login?verify=`). Defaults to `https://medai-rho.vercel.app`. | Vercel consumer site |
| **CAREGIVER_UPLOAD_DIR** | Optional local path for uploaded caregiver documents. Extracted text is stored in the database so Azure ephemeral disk is not required for reconciliation. | Optional |
| **STRIPE_WEBHOOK_SECRET** | Only if you use Stripe webhooks (e.g. subscription events). | Stripe Dashboard → Webhooks → Add endpoint → Signing secret |
| Twilio / Mail | Only if you use SMS or email. | Twilio, SMTP, etc. |
| **RESEND_API_KEY** | Server-side transactional email (Growth hub). | [resend.com](https://resend.com) → API keys |
| **OUTREACH_FROM_EMAIL** | Verified sender in Resend (e.g. `Outreach <onboarding@yourdomain.com>`). | Resend → Domains |
| **OUTREACH_DRY_RUN** | Set to `1` to log only (no send) while testing. | Optional |
| **OUTREACH_ENABLED** | Set to `0` to block `/api/outreach/send`. | Optional (default on) |
| **GOOGLE_CLOUD_API_KEY** | Optional (speech, etc.). | Google Cloud Console |

---

## Advanced screening vendors (Prenuvo-style MRI · Function Health-style labs)

There are **no required API keys** in this repo for Prenuvo, Function Health, or similar vendors. The product includes a **strategy playbook** at `/solutions/advanced-screening` and workflows that already support **uploaded imaging** and **uploaded lab PDFs/CSV** through your own backend.

If you later integrate a partner’s official APIs or SSO, add variables only after you have a BAA and technical spec—for example:

| Variable (example only) | When you might add it |
|---------------------------|------------------------|
| `PRENUVO_API_KEY` / OAuth client | Only if you contract with Prenuvo (or another imaging network) for programmatic booking or results—not in MedAI by default. |
| `FUNCTION_HEALTH_WEBHOOK_SECRET` | Only if you receive signed webhooks from a lab membership vendor—not in MedAI by default. |

Until then, treat imaging and labs as **your** clinical + vendor contracts; MedAI stays the workflow and documentation layer.

**Upload formats (no extra env keys):** Scan analysis accepts common rasters plus **DICOM (.dcm)** (first frame). Bloodwork accepts **PDF, CSV, TSV, XLS, XLSX** — parsing quality depends on vendor layout; abnormal values still require clinician review.

---

## Production hardening (main_simple)

| Variable | Purpose |
|---------|---------|
| **CORS_ORIGINS** | Comma-separated allowed origins (e.g. `https://your-app.vercel.app`). Default `*` for dev. |
| **FORCE_HTTPS** | Set to `1` to add HSTS header. |
| **AUDIT_LOG_PATH** | Path for PHI audit logs (default `audit_logs.jsonl`). |

---

## Summary

- **Never commit** `.env` or `frontend/.env`. Use `frontend/.env.example` as a template; keep real keys only in local files or your host’s secret store.
- **Core app + Corp:** Set `OPENAI_API_KEY` (and optional keys above) in a **local** root `.env` and/or `medai-research-agents/.env`.
- **Stripe:** Publishable key in `frontend/.env`; secret key only in server/root env, same mode (test vs live).
- **Production hardening:** Add `ENCRYPTION_KEY`, `JWT_SECRET`, `CORS_ORIGINS`, and `FORCE_HTTPS` on the server when you go live.
