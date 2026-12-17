# MedAI meds finder (insurance-aware) — `/api/meds/*`

All endpoints need `Authorization: Bearer <JWT>` (same auth as the rest of the API).

| Method | Path | What |
|---|---|---|
| GET | `/api/meds/status` | Which data sources are loaded (reference DB row counts, Marketplace API key present, vision configured) |
| GET | `/api/meds/search?q=` | RxNorm normalization (brand/generic/strength), products, marketed generic equivalents |
| GET | `/api/meds/drug/{rxcui}` | RxNorm details for one concept |
| GET | `/api/meds/prices?drug=&quantity=` | Cost Plus Drugs mail-order cash price + CMS NADAC benchmark |
| GET | `/api/meds/plans/match?payer=&plan_name=&state=&kind=&contract_plan=&hios_plan_id=` | Candidate Medicare Part D / ACA plans |
| POST | `/api/meds/insurance/scan` (multipart `front`, optional `back`) | gpt-4o-mini vision → card fields + plan candidates (image not stored) |
| POST/GET | `/api/meds/insurance` | Save / list cards (member & group IDs encrypted at rest, returned masked) |
| PUT | `/api/meds/insurance/{id}/plan` | Pick the matched plan (`plan_key`) |
| DELETE | `/api/meds/insurance/{id}` | Delete a card |
| GET | `/api/meds/coverage?drug=&card_id=\|plan_key=` | Covered? tier, prior auth, step therapy, quantity limit, cost share |
| GET | `/api/meds/alternatives?drug=&card_id=` | Generic equivalents + same-class options (covered/tier/cash) |
| POST | `/api/meds/answer` `{drug, card_id?, plan_key?, quantity?, days_supply?}` | Combined answer + plain-English `summary` |
| POST | `/api/meds/claims/scan` (multipart `file`, optional `page2`, `save`, `card_id`) | Receipt/EOB photo → structured claims, stored per user |
| POST/GET | `/api/meds/claims` | Add claims manually / list with spend summary |
| DELETE | `/api/meds/claims/{id}` | Delete a claim |

`plan_key` format: `partd:H1036-025-000` (contract-plan-segment) or `aca:16842FL0070073:2026` (HIOS id:year).
Employer/commercial plans have no public formulary → answers set `estimate_only: true` and say so.

## Data sources ($0)
- **Live**: NLM RxNav (RxNorm, RxClass), Cost Plus Drugs `api.costplusdrugs.com/pricelist/search`, NADAC on data.medicaid.gov.
  Responses cached in SQLite (`api_cache` in `MEDS_DB_PATH`).
- **Reference DB** (`MEDS_REF_DB_PATH`, default `<dir of CONSUMER_DB_PATH>/meds_ref.db`, i.e. `/home/site/medai_data/meds_ref.db` on Azure),
  built offline by `scripts/meds_etl.py`:
  - CMS Part D monthly formulary zip (plan info, basic formulary, beneficiary cost, geographic locator)
  - CMS Marketplace PUFs (plan attributes, benefits & cost sharing, machine-readable URL PUF) + issuer `drugs.json` (streamed with ijson)
- **Optional**: CMS Marketplace API (`CMS_MARKETPLACE_API_KEY`) — used as a fallback for ACA plans whose issuer file isn't loaded.

## Env vars
`MEDS_DB_PATH`, `MEDS_REF_DB_PATH`, `MEDS_ENCRYPTION_KEY` (optional; default derived from `JWT_SECRET`),
`CMS_MARKETPLACE_API_KEY` (optional), `NADAC_DATASET_ID` (optional override), `MEDS_VISION_LIMIT_PER_HOUR` (default 30).

## Refresh the reference DB
```
pip install -r scripts/requirements-etl.txt
# Part D: download the latest "Monthly Prescription Drug Plan Formulary and Pharmacy Network Information" zip
# from data.cms.gov, extract the plan information / basic drugs formulary / beneficiary cost / geographic locator .txt files.
# ACA: download plan-attributes-puf.zip, benefits-and-cost-sharing-puf.zip, machine-readable-url-puf.zip
# from https://www.cms.gov/marketplace/resources/data/public-use-files and extract.
python scripts/meds_etl.py --out meds_ref.db --partd-dir partd --aca-dir aca --aca-formulary-states FL --download-first
```
Then upload `meds_ref.db` to `/home/site/medai_data/meds_ref.db` (Kudu VFS API or the SCM file manager). The app opens it read-only.
