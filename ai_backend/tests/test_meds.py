"""Tests for the insurance-aware medication finder (/api/meds/*). All network is mocked."""
import io
import json
import os
import sqlite3
import sys
import uuid

import httpx
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from fastapi.testclient import TestClient  # noqa: E402

from main_simple import app  # noqa: E402
from services.meds import fetch, refdata, rxnorm, pricing, vision  # noqa: E402
from scripts import meds_etl  # noqa: E402

client = TestClient(app)

# ------------------------------------------------------------------ fake upstream APIs
RX = {
    # concept properties
    "83367": ("atorvastatin", "IN"), "153165": ("Lipitor", "BN"),
    "617310": ("atorvastatin 20 MG Oral Tablet", "SCD"), "617318": ("atorvastatin 20 MG Oral Tablet [Lipitor]", "SBD"),
    "617311": ("atorvastatin 40 MG Oral Tablet", "SCD"),
    "1422088": ("atorvastatin 20 MG / ezetimibe 10 MG Oral Tablet", "SCD"),
    "36567": ("simvastatin", "IN"), "312961": ("simvastatin 20 MG Oral Tablet", "SCD"),
    "301542": ("rosuvastatin", "IN"), "859747": ("rosuvastatin 20 MG Oral Tablet", "SCD"),
}
RELATED = {
    "83367": {"BN": ["153165"], "SCD": ["617310", "617311", "1422088"], "SBD": ["617318"]},
    "153165": {"IN": ["83367"], "SBD": ["617318"], "SCD": ["617310"]},
    "617318": {"IN": ["83367"], "BN": ["153165"], "SCD": ["617310"]},
    "617310": {"IN": ["83367"], "SBD": ["617318"]},
    "36567": {"SCD": ["312961"]},
    "301542": {"SCD": ["859747"]},
}
NDCS = {"617310": ["00093505998", "75834025601"], "617318": ["00071015523"]}
CALLS = []


def _props(r):
    n, t = RX[r]
    return {"rxcui": r, "name": n, "tty": t, "synonym": "", "language": "ENG", "suppress": "N", "umlscui": ""}


def _handler(request: httpx.Request) -> httpx.Response:
    url = request.url
    CALLS.append(str(url))
    host, path, q = url.host, url.path, dict(url.params)
    if host == "rxnav.nlm.nih.gov":
        if path == "/REST/rxcui.json":
            name = q.get("name", "").lower()
            ids = {"atorvastatin": ["83367"], "lipitor": ["153165"], "simvastatin": ["36567"]}.get(name, [])
            return httpx.Response(200, json={"idGroup": {"name": name, "rxnormId": ids} if ids else {"name": name}})
        if path == "/REST/drugs.json":
            return httpx.Response(200, json={"drugGroup": {"name": q.get("name")}})
        if path == "/REST/approximateTerm.json":
            term = q.get("term", "").lower()
            cand = [{"rxcui": "83367", "score": "7", "rank": "1"}] if term.startswith("atorva") else []
            return httpx.Response(200, json={"approximateGroup": {"candidate": cand}})
        parts = path.split("/")
        if len(parts) >= 5 and parts[2] == "rxcui":
            rx, what = parts[3], parts[4]
            if what == "properties.json":
                return httpx.Response(200, json={"properties": _props(rx)} if rx in RX else {})
            if what == "related.json":
                ttys = q.get("tty", "").split()
                groups = [{"tty": t, "conceptProperties": [_props(x) for x in RELATED.get(rx, {}).get(t, [])]}
                          for t in ttys]
                return httpx.Response(200, json={"relatedGroup": {"rxcui": None, "conceptGroup": groups}})
            if what == "ndcs.json":
                lst = NDCS.get(rx, [])
                return httpx.Response(200, json={"ndcGroup": {"ndcList": {"ndc": lst} if lst else {}}})
        if path == "/REST/rxclass/class/byRxcui.json":
            return httpx.Response(200, json={"rxclassDrugInfoList": {"rxclassDrugInfo": [
                {"minConcept": {"rxcui": q.get("rxcui"), "name": "atorvastatin", "tty": "IN"},
                 "rxclassMinConceptItem": {"classId": "C10AA", "className": "HMG CoA reductase inhibitors", "classType": "ATC1-4"},
                 "relaSource": "ATC"}]}})
        if path == "/REST/rxclass/classMembers.json":
            return httpx.Response(200, json={"drugMemberGroup": {"drugMember": [
                {"minConcept": {"rxcui": "83367", "name": "atorvastatin", "tty": "IN"}},
                {"minConcept": {"rxcui": "36567", "name": "simvastatin", "tty": "IN"}},
                {"minConcept": {"rxcui": "301542", "name": "rosuvastatin", "tty": "IN"}}]}})
    if host == "api.costplusdrugs.com":
        term = q.get("term", "").lower()
        units = int(q.get("units", 30))
        items = {
            "atorvastatin": [("Atorvastatin", "20mg", "617310", 0.41), ("Atorvastatin", "40mg", "617311", 0.67)],
            "simvastatin": [("Simvastatin", "20mg", "312961", 0.30)],
            "rosuvastatin": [("Rosuvastatin", "20mg", "859747", 0.50)],
        }.get(term, [])
        out = []
        for name, st, rx, price in items:
            out.append({"medication_name": name, "strength": st, "form": "Tablet", "brand_generic": "Generic",
                        "brand_name": "", "unit": "ea", "rxnorm_id": rx, "url": f"https://www.costplusdrugs.com/medications/{name.lower()}-{st}/",
                        "cpd_channel": {"in_stock": True, "insurance_eligible": True, "requested_quantity_pricing": {
                            "units": units, "price": f"{price:.2f}", "price_total_to_patient_without_shipping": f"{price + 5:.2f}",
                            "price_w_shipping_dispensing": f"{price + 10.25:.2f}"}}})
        return httpx.Response(200, json=out)
    if host == "data.medicaid.gov":
        if path.endswith("/search"):
            return httpx.Response(200, json={"results": {"x": {"identifier": "nadac-test", "title": "NADAC (National Average Drug Acquisition Cost) 2026"}}})
        if "/datastore/query/" in path:
            ndcs = [v for k, v in q.items() if k.startswith("conditions[0][value]")]
            rows = []
            if "00093505998" in ndcs:
                rows.append({"ndc": "00093505998", "ndc_description": "ATORVASTATIN 20 MG TABLET", "nadac_per_unit": "0.02841",
                             "effective_date": "2026-11-18", "pricing_unit": "EA", "classification_for_rate_setting": "G"})
            if "00071015523" in ndcs:
                rows.append({"ndc": "00071015523", "ndc_description": "LIPITOR 20 MG TABLET", "nadac_per_unit": "12.10",
                             "effective_date": "2026-11-18", "pricing_unit": "EA", "classification_for_rate_setting": "B"})
            return httpx.Response(200, json={"results": rows, "count": len(rows)})
    if host == "marketplace.api.healthcare.gov":
        if path.endswith("/drugs/covered"):
            rx = q.get("drugs", "").split(",")
            return httpx.Response(200, json={"coverage": [{"rxcui": r, "plan_id": q.get("planids"), "coverage": "Covered"} for r in rx[:1]]})
    return httpx.Response(404, json={"error": "not mocked", "url": str(url)})


# ------------------------------------------------------------------ fixtures
PARTD_PLANS = """CONTRACT_ID|PLAN_ID|SEGMENT_ID|CONTRACT_NAME|PLAN_NAME|FORMULARY_ID|PREMIUM|DEDUCTIBLE|MA_REGION_CODE|PDP_REGION_CODE|STATE|COUNTY_CODE|SNP|PLAN_SUPPRESSED_YN
S4802|083|000|WELLCARE PRESCRIPTION INSURANCE, INC.|Wellcare Classic (PDP)|00026191|6.70|615| |14| | |0|N
H1036|025|000|HUMANA MEDICAL PLAN, INC.|Humana Gold Plus H1036-025 (HMO)|00026408|0|0|11| |FL|10000|0|N
"""
PARTD_FORM = """FORMULARY_ID|FORMULARY_VERSION|CONTRACT_YEAR|RXCUI|NDC|TIER_LEVEL_VALUE|QUANTITY_LIMIT_YN|QUANTITY_LIMIT_AMOUNT|QUANTITY_LIMIT_DAYS|PRIOR_AUTHORIZATION_YN|STEP_THERAPY_YN|SELECTED_DRUG_YN
00026191|23|2026|617310|00093505998|1|Y|30|30|N|N|N
00026191|23|2026|617310|75834025601|1|Y|30|30|N|N|N
00026191|23|2026|617318|00071015523|4|N|0|0|Y|N|N
00026191|23|2026|312961|00000000001|1|N|0|0|N|N|N
00026408|23|2026|617310|00093505998|2|N|0|0|N|Y|N
"""
PARTD_COST = """CONTRACT_ID|PLAN_ID|SEGMENT_ID|COVERAGE_LEVEL|TIER|DAYS_SUPPLY|COST_TYPE_PREF|COST_AMT_PREF|COST_MIN_AMT_PREF|COST_MAX_AMT_PREF|COST_TYPE_NONPREF|COST_AMT_NONPREF|COST_MIN_AMT_NONPREF|COST_MAX_AMT_NONPREF|COST_TYPE_MAIL_PREF|COST_AMT_MAIL_PREF|COST_MIN_AMT_MAIL_PREF|COST_MAX_AMT_MAIL_PREF|COST_TYPE_MAIL_NONPREF|COST_AMT_MAIL_NONPREF|COST_MIN_AMT_MAIL_NONPREF|COST_MAX_AMT_MAIL_NONPREF|TIER_SPECIALTY_YN|DED_APPLIES_YN
S4802|083|000|1|1|1|1|0|0|0|1|10|0|0|0|0|0|0|1|10|0|0|N|N
S4802|083|000|1|4|1|2|0.40|0|0|2|0.45|0|0|0|0|0|0|2|0.45|0|0|N|Y
S4802|083|000|0|1|1|1|5|0|0|1|15|0|0|0|0|0|0|1|10|0|0|N|N
H1036|025|000|1|2|1|1|4|0|0|1|12|0|0|0|0|0|0|1|10|0|0|N|N
"""
GEO = """COUNTY_CODE|STATENAME|COUNTY|MA_REGION_CODE|MA_REGION|PDP_REGION_CODE|PDP_REGION
10000|Florida|Alachua|11|Florida|14|Florida
"""
ACA_ATTR_HDR = "BusinessYear,StateCode,IssuerId,IssuerMarketPlaceMarketingName,SourceName,ImportDate,MarketCoverage,DentalOnlyPlan,StandardComponentId,PlanMarketingName,MetalLevel,PlanType,FormularyId,FormularyURL,PlanId,CSRVariationType\n"
ACA_ATTR = ACA_ATTR_HDR + (
    "2026,FL,16842,Florida Blue (BlueCross BlueShield FL),HIOS,x,Individual,No,16842FL0070073,BlueSelect Gold 1406,Gold,PPO,FLF1,https://fb/formulary,16842FL0070073-00,Standard Gold Off Exchange Plan\n"
    "2026,FL,16842,Florida Blue (BlueCross BlueShield FL),HIOS,x,Individual,No,16842FL0070073,BlueSelect Gold 1406,Gold,PPO,FLF1,https://fb/formulary,16842FL0070073-01,Standard Gold On Exchange Plan\n"
    "2026,FL,99999,Dental Co,HIOS,x,Individual,Yes,99999FL0010001,Dental Plan,Low,PPO,,,99999FL0010001-01,Standard\n")
ACA_BEN = ("BusinessYear,StateCode,IssuerId,SourceName,ImportDate,StandardComponentId,PlanId,BenefitName,CopayInnTier1,CopayInnTier2,CopayOutofNet,CoinsInnTier1\n"
           "2026,FL,16842,HIOS,x,16842FL0070073,16842FL0070073-01,Generic Drugs,$5.00,,,No Charge\n"
           "2026,FL,16842,HIOS,x,16842FL0070073,16842FL0070073-01,Preferred Brand Drugs,$50.00 Copay after deductible,,,No Charge\n"
           "2026,FL,16842,HIOS,x,16842FL0070073,16842FL0070073-00,Generic Drugs,$99.00,,,No Charge\n")
ACA_DRUGS = [
    {"rxnorm_id": "617310", "drug_name": "atorvastatin 20 MG Oral Tablet", "plans": [
        {"plan_id_type": "HIOS-PLAN-ID", "plan_id": "16842FL0070073", "drug_tier": "GENERIC", "prior_authorization": False,
         "step_therapy": False, "quantity_limit": False, "years": [2026]},
        {"plan_id_type": "HIOS-PLAN-ID", "plan_id": "16842GA0010001", "drug_tier": "GENERIC", "prior_authorization": False,
         "step_therapy": False, "quantity_limit": False, "years": [2026]}]},
    {"rxnorm_id": "617318", "drug_name": "Lipitor 20 MG Oral Tablet", "plans": [
        {"plan_id": "16842FL0070073", "drug_tier": "PREFERRED-BRAND", "prior_authorization": True, "step_therapy": True,
         "quantity_limit": False, "years": [2026]}]},
]


@pytest.fixture(scope="module")
def env(tmp_path_factory):
    d = tmp_path_factory.mktemp("meds")
    partd, aca = d / "partd", d / "aca"
    partd.mkdir(); aca.mkdir()
    (partd / "plan information  20260930.txt").write_text(PARTD_PLANS)
    (partd / "basic drugs formulary file  20260930.txt").write_text(PARTD_FORM)
    (partd / "beneficiary cost file  20260930.txt").write_text(PARTD_COST)
    (partd / "geographic locator file 20260930.txt").write_text(GEO)
    (aca / "plan-attributes-puf.csv").write_text(ACA_ATTR)
    (aca / "benefits-and-cost-sharing-puf.csv").write_text(ACA_BEN)
    drugs_url = "https://issuer.example/drugs.json"
    (aca / "machine-readable-url-puf.csv").write_text(
        "State,Issuer ID,URL Submitted,Tech POC Email\nFL,16842,https://issuer.example/index.json,x@example.com\n"
        "GA,16842,https://issuer.example/index.json,x@example.com\n")
    payloads = {"https://issuer.example/index.json": json.dumps({"formulary_urls": [drugs_url]}).encode(),
                drugs_url: json.dumps(ACA_DRUGS).encode()}

    class _Resp(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            self.close()

    orig_open = meds_etl._open
    meds_etl._open = lambda url, timeout=120: _Resp(payloads[url])
    ref = str(d / "meds_ref.db")
    try:
        assert meds_etl.main(["--out", ref, "--partd-dir", str(partd), "--aca-dir", str(aca),
                              "--aca-formulary-states", "FL", "--years", "2026"]) == 0
    finally:
        meds_etl._open = orig_open

    old = {k: os.environ.get(k) for k in ("MEDS_DB_PATH", "MEDS_REF_DB_PATH", "CMS_MARKETPLACE_API_KEY", "OPENAI_API_KEY")}
    os.environ["MEDS_DB_PATH"] = str(d / "meds.db")
    os.environ["MEDS_REF_DB_PATH"] = ref
    os.environ.pop("CMS_MARKETPLACE_API_KEY", None)
    fetch.TRANSPORT = httpx.MockTransport(_handler)
    yield {"dir": d, "ref": ref}
    fetch.TRANSPORT = None
    for k, v in old.items():
        if v is None:
            os.environ.pop(k, None)
        else:
            os.environ[k] = v


def _user():
    from auth import register_user
    email = f"meds-{uuid.uuid4().hex[:8]}@example.com"
    res = register_user(email, "strongpassword123", "Meds Tester", "patient")
    assert res
    return {"Authorization": f"Bearer {res['accessToken']}"}


# ------------------------------------------------------------------ ETL / refdata
def test_etl_builds_reference_db(env):
    c = sqlite3.connect(env["ref"])
    assert c.execute("SELECT COUNT(*) FROM partd_formulary").fetchone()[0] == 4  # NDCs collapsed to RxCUI
    assert c.execute("SELECT states FROM partd_plans WHERE contract_id='S4802'").fetchone()[0] == "FL"  # PDP region -> state
    # On-exchange (-01) variant chosen; dental-only skipped
    assert c.execute("SELECT COUNT(*) FROM aca_plans").fetchone()[0] == 1
    assert c.execute("SELECT copay FROM aca_cost WHERE benefit='Generic Drugs'").fetchone()[0] == "$5.00"
    # Only FL plan rows from the issuer file
    assert c.execute("SELECT COUNT(*) FROM aca_plan_formulary").fetchone()[0] == 1
    assert c.execute("SELECT COUNT(*) FROM aca_formulary").fetchone()[0] == 2


def test_parse_plan_ids_and_costs():
    ids = refdata.parse_plan_ids("MedicareRx  H1036-025 member")
    assert ids["medicare_contract_plan"] == "H1036-025"
    assert refdata.parse_plan_ids("Plan 16842FL0070073-01")["hios_plan_id"] == "16842FL0070073"
    c = refdata.parse_aca_cost("$50.00 Copay after deductible", "No Charge")
    assert c["copay"] == 50.0 and c["deductible_applies"] is True
    c = refdata.parse_aca_cost("No Charge", "30.00% Coinsurance after deductible")
    assert c["copay"] == 0.0 and c["coinsurance_rate"] == 0.30


def test_normalize_aca_tier_spellings():
    n = refdata.normalize_aca_tier
    assert n("GENERICS") == "GENERIC" and n("PREFERREDGENERIC") == "PREFERRED-GENERIC"
    assert n("BRAND-NON-PREFERRED") == "NON-PREFERRED-BRAND" and n("BRAND-PREFERRED") == "PREFERRED-BRAND"
    assert n("SPECIALTYDRUGS") == "SPECIALTY" and n("NON-PREFERRED-SPECIALTY") == "NON-PREFERRED-SPECIALTY"
    assert n("ZERO COST SHARE PREVENTIVE DRUGS") == "ZERO-COST-SHARE-PREVENTIVE" and n("TIER-ONE") == "GENERIC"
    assert n("HIGH-COST-GENERIC") == "NON-PREFERRED-GENERIC"


def test_partd_coverage_and_estimate(env):
    cov = refdata.coverage("partd:S4802-083-000", ["617310"])
    assert cov["covered"] is True and cov["best"]["tier"] == 1
    assert cov["best"]["quantity_limit"] == "30 per 30 days"
    # initial-coverage phase row (level 1) wins over deductible-phase row
    assert cov["best"]["cost_share"]["preferred_retail"] == {"type": "copay", "amount": 0.0}
    brand = refdata.coverage("partd:S4802-083-000", ["617318"])["best"]
    est = refdata.estimate_patient_cost(brand, 363.0)
    assert brand["prior_authorization"] is True
    assert est["amount"] == 145.2 and est["deductible_applies"] is True
    none = refdata.coverage("partd:S4802-083-000", ["99999"])
    assert none["data_available"] is True and none["covered"] is False


def test_aca_coverage(env):
    cov = refdata.coverage("aca:16842FL0070073:2026", ["617318", "617310"])
    assert cov["best"]["tier"] == "GENERIC"
    assert cov["best"]["cost_share"]["copay"] == 5.0
    lip = refdata.coverage("aca:16842FL0070073:2026", ["617318"])["best"]
    assert lip["prior_authorization"] and lip["step_therapy"]
    assert refdata.estimate_patient_cost(lip, 300.0)["amount"] == 50.0


def test_plan_match_by_name_and_id(env):
    c = refdata.match_plans(payer="Florida Blue", plan_name="BlueSelect Gold 1406", state="FL")
    assert c and c[0]["plan_key"] == "aca:16842FL0070073:2026"
    c = refdata.match_plans(ids_text="H1036-025")
    assert c[0]["plan_key"] == "partd:H1036-025-000" and c[0]["match_score"] == 1.0
    c = refdata.match_plans(payer="Wellcare", plan_name="Wellcare Classic", state="FL", kind="medicare_pdp")
    assert c[0]["plan_key"] == "partd:S4802-083-000"


# ------------------------------------------------------------------ API
def test_meds_requires_auth(env):
    # Cash search/prices are public so intake can show Cost Plus estimates.
    # Insurance answers still require a signed-in member.
    assert client.post("/api/meds/answer", json={"drug": "lipitor"}).status_code == 401
    assert client.get("/api/meds/insurance").status_code == 401
    assert client.get("/api/meds/search", params={"q": "lipitor"}).status_code == 200
    assert client.get("/api/meds/prices", params={"drug": "atorvastatin 20 mg"}).status_code == 200
    stale = {"Authorization": "Bearer expired-or-invalid-token"}
    assert client.get("/api/meds/prices", params={"drug": "atorvastatin 20 mg"}, headers=stale).status_code == 200


def test_search_brand_with_strength_finds_generic(env):
    h = _user()
    r = client.get("/api/meds/search", params={"q": "Lipitor 20 mg"}, headers=h)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["concept"]["rxcui"] == "617318"
    assert [g["rxcui"] for g in body["generic_equivalents"]] == ["617310"]


def test_search_strength_prefers_single_ingredient(env):
    h = _user()
    body = client.get("/api/meds/search", params={"q": "atorvastatin 20 mg"}, headers=h).json()
    assert body["concept"]["rxcui"] == "617310"  # not the ezetimibe combo


def test_prices_costplus_and_nadac(env):
    h = _user()
    r = client.get("/api/meds/prices", params={"drug": "atorvastatin 20 mg", "quantity": 30}, headers=h)
    assert r.status_code == 200
    body = r.json()
    assert len(body["cost_plus"]) == 1 and body["cost_plus"][0]["strength"] == "20mg"
    assert body["cost_plus"][0]["price_total_with_shipping"] == 10.66
    assert body["nadac_benchmark"]["acquisition_cost"] == round(0.02841 * 30, 2)


def test_answer_partd_generic(env):
    h = _user()
    r = client.post("/api/meds/answer", json={"drug": "atorvastatin 20 mg", "plan_key": "partd:S4802-083-000"}, headers=h)
    assert r.status_code == 200, r.text
    a = r.json()
    assert a["coverage"]["covered"] is True and a["coverage"]["best"]["tier"] == 1
    assert a["estimated_copay"]["amount"] == 0.0
    assert a["cash_prices"]["best_cost_plus"]["price_total_with_shipping"] == 10.66
    assert a["estimate_only"] is False
    assert "Covered on Wellcare Classic (PDP)" in a["summary"]
    assert "insurance looks cheaper" in a["summary"]
    alts = [x["name"] for x in a["alternatives"] if x["type"] == "same_class"]
    assert "simvastatin" in alts and "atorvastatin" not in alts


def test_answer_brand_on_partd_suggests_generic(env):
    h = _user()
    a = client.post("/api/meds/answer", json={"drug": "Lipitor 20 mg", "plan_key": "partd:S4802-083-000"}, headers=h).json()
    best = a["coverage"]["best"]
    assert best["rxcui"] == "617318" and best["prior_authorization"] is True
    # 40% coinsurance x (NADAC brand cost 12.10 x 30 + $10 dispensing fee)
    assert a["estimated_copay"]["amount"] == round(0.40 * (12.10 * 30 + 10), 2)
    gen = [x for x in a["alternatives"] if x["type"] == "generic_equivalent"][0]
    assert gen["covered"] is True and gen["coverage"]["tier"] == 1
    # Cost Plus only sells the generic here: it must not be presented as the brand's cash price
    assert a["cash_prices"]["best_cost_plus"] is None
    assert gen["cash_price"]["price_total_with_shipping"] == 10.66
    assert "needs prior authorization" in a["summary"] and "Generic option" in a["summary"]


def test_card_save_mask_and_employer_estimate(env):
    h = _user()
    r = client.post("/api/meds/insurance", json={
        "kind": "employer", "payer_name": "Aetna", "plan_name": "Open Access Aetna Select",
        "member_id": "W123456789", "group_number": "0123456", "copays_printed": {"generic": "$10", "brand": "$40"}}, headers=h)
    assert r.status_code == 200, r.text
    card = r.json()["card"]
    assert card["member_id_masked"] == "•••• 6789" and "member_id" not in card
    assert card["plan_key"] is None
    # stored encrypted
    raw = sqlite3.connect(os.environ["MEDS_DB_PATH"]).execute("SELECT member_id_enc FROM insurance_cards WHERE id=?", (card["id"],)).fetchone()[0]
    assert "W123456789" not in raw
    a = client.post("/api/meds/answer", json={"drug": "atorvastatin 20 mg", "card_id": card["id"]}, headers=h).json()
    assert a["estimate_only"] is True
    assert a["estimated_copay"]["amount"] == 10.0
    assert "ESTIMATE ONLY" in a["summary"] and "employer" in a["summary"]
    # Other users can't use the card
    other = _user()
    assert client.post("/api/meds/answer", json={"drug": "atorvastatin", "card_id": card["id"]}, headers=other).status_code == 404
    assert client.get("/api/meds/insurance", headers=other).json()["cards"] == []


def test_card_with_medicare_id_auto_matches(env):
    h = _user()
    card = client.post("/api/meds/insurance", json={"kind": "medicare_ma", "payer_name": "Humana",
                                                    "plan_name": "Humana Gold Plus", "medicare_contract_plan": "H1036-025"},
                       headers=h).json()["card"]
    assert card["plan_key"] == "partd:H1036-025-000"
    cov = client.get("/api/meds/coverage", params={"drug": "atorvastatin 20 mg", "card_id": card["id"]}, headers=h).json()
    assert cov["covered"] is True and cov["best"]["step_therapy"] is True
    assert client.delete(f"/api/meds/insurance/{card['id']}", headers=h).json()["deleted"] is True


def test_set_plan_rejects_unknown(env):
    h = _user()
    card = client.post("/api/meds/insurance", json={"kind": "aca", "payer_name": "X"}, headers=h).json()["card"]
    assert client.put(f"/api/meds/insurance/{card['id']}/plan", json={"plan_key": "aca:00000XX0000000:2026"}, headers=h).status_code == 400
    ok = client.put(f"/api/meds/insurance/{card['id']}/plan", json={"plan_key": "aca:16842FL0070073:2026"}, headers=h)
    assert ok.status_code == 200 and ok.json()["card"]["plan_label"] == "BlueSelect Gold 1406"


def test_marketplace_api_fallback_when_key_set(env, monkeypatch):
    monkeypatch.setenv("CMS_MARKETPLACE_API_KEY", "test-key")
    from services.meds import answer as ans
    import asyncio
    # plan in ACA PUF but formulary not ingested
    cov = asyncio.run(ans._coverage_for("aca:16842FL0099999:2026", ["617310"], 30))
    assert cov["source"] == "CMS Marketplace API" and cov["covered"] is True
    assert any("apikey=test-key" in c for c in CALLS)


def test_marketplace_disabled_without_key(env):
    from services.meds import answer as ans
    import asyncio
    cov = asyncio.run(ans._coverage_for("aca:16842FL0099999:2026", ["617310"], 30))
    assert cov["data_available"] is False and cov["covered"] is None


class _FakeCompletions:
    def __init__(self, payload):
        self.payload = payload
        self.last = None

    async def create(self, **kw):
        self.last = kw
        msg = type("M", (), {"content": json.dumps(self.payload)})
        return type("R", (), {"choices": [type("C", (), {"message": msg})]})


class _FakeClient:
    def __init__(self, payload):
        self.chat = type("Chat", (), {"completions": _FakeCompletions(payload)})()


def _png():
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", (40, 25), "white").save(buf, format="PNG")
    return buf.getvalue()


def test_insurance_card_scan(env, monkeypatch):
    fake = _FakeClient({"payer_name": "Humana", "plan_name": "Humana Gold Plus H1036-025 (HMO)", "plan_type": "medicare_ma",
                        "member_id": "H12345678", "rx_bin": "610649", "rx_pcn": "03200000", "rx_group": "XYZ",
                        "medicare_contract_plan": "H1036-025", "state": "fl", "confidence": 0.9})
    monkeypatch.setattr(vision, "get_async_openai_client", lambda: fake)
    h = _user()
    r = client.post("/api/meds/insurance/scan", files={"front": ("card.png", _png(), "image/png")}, headers=h)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["extracted"]["rx_bin"] == "610649" and body["extracted"]["state"] == "FL"
    assert body["plan_candidates"][0]["plan_key"] == "partd:H1036-025-000"
    assert body["image_stored"] is False
    sent = fake.chat.completions.last
    assert sent["model"] == "gpt-4o-mini" or sent["model"]
    img = sent["messages"][1]["content"][1]
    assert img["type"] == "image_url" and img["image_url"]["url"].startswith("data:image/jpeg;base64,")
    assert sent["response_format"] == {"type": "json_object"}


def test_scan_without_openai_returns_503(env, monkeypatch):
    monkeypatch.setattr(vision, "get_async_openai_client", lambda: None)
    h = _user()
    r = client.post("/api/meds/insurance/scan", files={"front": ("card.png", _png(), "image/png")}, headers=h)
    assert r.status_code == 503


def test_claims_scan_store_list_and_account_delete(env, monkeypatch):
    fake = _FakeClient({"document_type": "pharmacy_receipt", "pharmacy_name": "CVS #123", "claims": [
        {"drug_name": "Atorvastatin", "strength": "20 mg", "service_date": "2026-11-20", "quantity": 30,
         "days_supply": 30, "billed_amount": "$45.99", "plan_paid": 40.99, "patient_paid": 5.0},
        {"drug_name": "", "patient_paid": 1}]})
    monkeypatch.setattr(vision, "get_async_openai_client", lambda: fake)
    h = _user()
    r = client.post("/api/meds/claims/scan", files={"file": ("r.png", _png(), "image/png")}, headers=h)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["saved"] is True and len(body["claims"]) == 1
    cl = body["claims"][0]
    assert cl["rxcui"] == "617310" and cl["billed_amount"] == 45.99 and cl["patient_paid"] == 5.0
    assert cl["pharmacy_name"] == "CVS #123"
    client.post("/api/meds/claims", json=[{"drug_name": "Simvastatin 20 mg", "service_date": "2026-10-01", "patient_paid": 3.5}], headers=h)
    lst = client.get("/api/meds/claims", headers=h).json()
    assert lst["summary"]["claims"] == 2 and lst["summary"]["total_patient_paid"] == 8.5
    assert lst["claims"][0]["service_date"] == "2026-11-20"
    client.post("/api/meds/insurance", json={"kind": "employer", "payer_name": "Aetna", "member_id": "A1"}, headers=h)
    d = client.request("DELETE", "/api/auth/account", json={"confirm": True}, headers=h)
    assert d.status_code == 200 and d.json()["removed"]["rx_claims"] == 2 and d.json()["removed"]["insurance_cards"] == 1
    conn = sqlite3.connect(os.environ["MEDS_DB_PATH"])
    assert conn.execute("SELECT COUNT(*) FROM rx_claims WHERE card_id IS NULL AND drug_name='Simvastatin 20 mg'").fetchone()[0] == 0


def test_status_and_ready_flags(env):
    h = _user()
    s = client.get("/api/meds/status", headers=h).json()
    assert s["reference_data"]["available"] is True and s["cms_marketplace_api"] is False
    ready = client.get("/health/ready").json()["features"]
    assert ready["meds_reference_data"] is True and ready["cms_marketplace_api"] is False


def test_missing_reference_db_degrades(env, monkeypatch):
    monkeypatch.setenv("MEDS_REF_DB_PATH", str(env["dir"] / "nope.db"))
    h = _user()
    a = client.post("/api/meds/answer", json={"drug": "atorvastatin 20 mg", "plan_key": "partd:S4802-083-000"}, headers=h).json()
    assert a["coverage"]["data_available"] is False and a["estimate_only"] is True
    assert a["cash_prices"]["best_cost_plus"] is not None
    assert "ESTIMATE ONLY" in a["summary"]


def test_upstream_failure_is_graceful(env, monkeypatch):
    def boom(request):
        raise httpx.ConnectError("down")
    monkeypatch.setattr(fetch, "TRANSPORT", httpx.MockTransport(boom))
    monkeypatch.setenv("MEDS_DB_PATH", str(env["dir"] / "empty_cache.db"))
    h = _user()
    r = client.get("/api/meds/search", params={"q": "zzzunknowndrug"}, headers=h)
    assert r.status_code == 502
    a = client.post("/api/meds/answer", json={"drug": "zzzunknowndrug"}, headers=h).json()
    assert a["found"] is False
