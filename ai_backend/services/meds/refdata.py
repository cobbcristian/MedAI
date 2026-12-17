"""Lookups against the public reference DB built by scripts/meds_etl.py.

Covers Medicare Part D / MA-PD (CMS monthly formulary files) and ACA Marketplace plans
(CMS PUFs + issuer machine-readable drugs.json). Commercial/employer plans are NOT here.
"""
from __future__ import annotations

import difflib
import os
import re
import sqlite3
from typing import Any, Dict, Iterable, List, Optional

from .paths import meds_ref_db_path

PARTD_TIER_LABELS = {
    1: "Tier 1 (preferred generic)", 2: "Tier 2 (generic)", 3: "Tier 3 (preferred brand)",
    4: "Tier 4 (non-preferred drug)", 5: "Tier 5 (specialty)", 6: "Tier 6 (select care / $0 drugs)",
}
DAYS_SUPPLY_CODE = {30: 1, 90: 2, 60: 4}
# ACA drugs.json tier -> benefit names in the benefits-and-cost-sharing PUF (first match wins)
ACA_TIER_BENEFITS = {
    "ZERO-COST-SHARE-PREVENTIVE": ["Zero Cost Share Preventive Drugs", "Preventive Drugs", "Preventative Drugs"],
    "PREFERRED-GENERIC": ["Preferred Generic Drugs", "Generic Drugs"],
    "GENERIC": ["Generic Drugs"],
    "NON-PREFERRED-GENERIC": ["Non-Preferred Generic Drugs", "Tier 2 Generic Drugs", "Generic Drugs"],
    "PREFERRED-BRAND": ["Preferred Brand Drugs"],
    "NON-PREFERRED-BRAND": ["Non-Preferred Brand Drugs"],
    "SPECIALTY": ["Specialty Drugs"],
    "NON-PREFERRED-SPECIALTY": ["Non-Preferred Specialty Drugs", "Non Preferred Specialty Drugs", "Specialty Drugs Tier 2", "Specialty Drugs"],
    "MEDICAL-SERVICE": ["Medical Service Drugs", "Medical Service Drug"],
}
ACA_TIER_RANK = ["ZERO-COST-SHARE-PREVENTIVE", "PREFERRED-GENERIC", "GENERIC", "NON-PREFERRED-GENERIC",
                 "PREFERRED-BRAND", "NON-PREFERRED-BRAND", "SPECIALTY", "NON-PREFERRED-SPECIALTY", "MEDICAL-SERVICE"]

ACA_TIER_LABELS = {
    "ZERO-COST-SHARE-PREVENTIVE": "$0 preventive drug", "PREFERRED-GENERIC": "Preferred generic", "GENERIC": "Generic",
    "NON-PREFERRED-GENERIC": "Non-preferred generic", "PREFERRED-BRAND": "Preferred brand",
    "NON-PREFERRED-BRAND": "Non-preferred brand", "SPECIALTY": "Specialty", "NON-PREFERRED-SPECIALTY": "Non-preferred specialty",
    "MEDICAL-SERVICE": "Covered under medical benefit",
}


def normalize_aca_tier(raw: str) -> str:
    """Issuers spell tiers many ways (GENERICS, TIER-ONE, SPECIALTYDRUGS, BRAND-NON-PREFERRED...)."""
    s = (raw or "").upper().replace(" ", "").replace("-", "").replace("_", "")
    if not s:
        return ""
    if "ZERO" in s or "PREVENTIVE" in s or "PREVENTATIVE" in s:
        return "ZERO-COST-SHARE-PREVENTIVE"
    if "MEDICAL" in s:
        return "MEDICAL-SERVICE"
    tiers = {"TIERONE": "GENERIC", "TIERTWO": "PREFERRED-BRAND", "TIERTHREE": "NON-PREFERRED-BRAND",
             "TIERFOUR": "SPECIALTY", "TIERFIVE": "SPECIALTY"}
    if s in tiers:
        return tiers[s]
    nonpref = "NONPREFERRED" in s
    if "SPECIALTY" in s:
        return "NON-PREFERRED-SPECIALTY" if nonpref else "SPECIALTY"
    if "BRAND" in s:
        return "NON-PREFERRED-BRAND" if nonpref else "PREFERRED-BRAND"
    if "GENERIC" in s:
        if nonpref or "HIGHCOST" in s:
            return "NON-PREFERRED-GENERIC"
        return "PREFERRED-GENERIC" if "PREFERRED" in s else "GENERIC"
    return s


MEDICARE_ID_RE = re.compile(r"\b([HSR]\d{4})[\s\-–]?(\d{3})(?:[\s\-–]?(\d{3}))?\b", re.I)
HIOS_RE = re.compile(r"\b(\d{5}[A-Z]{2}\d{7})(?:-\d{2})?\b")


def available() -> bool:
    return os.path.exists(meds_ref_db_path())


def _conn() -> Optional[sqlite3.Connection]:
    path = meds_ref_db_path()
    if not os.path.exists(path):
        return None
    conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=10)
    conn.row_factory = sqlite3.Row
    return conn


def status() -> Dict[str, Any]:
    conn = _conn()
    if not conn:
        return {"available": False}
    try:
        meta = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM meta")}
        out = {"available": True, **meta}
        for t in ("partd_plans", "partd_formulary", "aca_plans", "aca_plan_formulary", "aca_formulary"):
            try:
                out[f"{t}_rows"] = conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            except Exception:
                out[f"{t}_rows"] = 0
        try:
            out["aca_formulary_issuers"] = [dict(r) for r in conn.execute(
                "SELECT issuer_id, state, status, drugs_files FROM aca_issuers ORDER BY state, issuer_id")]
        except Exception:
            pass
        return out
    finally:
        conn.close()


# ---------------------------------------------------------------- plan matching

def parse_plan_ids(*texts: Optional[str]) -> Dict[str, Optional[str]]:
    blob = " ".join(t for t in texts if t)
    m = MEDICARE_ID_RE.search(blob)
    h = HIOS_RE.search(blob.upper())
    return {
        "medicare_contract_plan": f"{m.group(1).upper()}-{m.group(2)}" + (f"-{m.group(3)}" if m and m.group(3) else "") if m else None,
        "hios_plan_id": h.group(1) if h else None,
    }


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9 ]+", " ", (s or "").lower()).strip()


def _score(a: str, b: str) -> float:
    a, b = _norm(a), _norm(b)
    if not a or not b:
        return 0.0
    ratio = difflib.SequenceMatcher(None, a, b).ratio()
    ta, tb = set(a.split()), set(b.split())
    overlap = len(ta & tb) / max(1, len(ta))
    return round(0.5 * ratio + 0.5 * overlap, 3)


def get_partd_plan(contract_plan: str) -> Optional[Dict[str, Any]]:
    parts = contract_plan.upper().replace("–", "-").split("-")
    if len(parts) < 2:
        return None
    seg = parts[2] if len(parts) > 2 else "000"
    conn = _conn()
    if not conn:
        return None
    try:
        r = conn.execute("SELECT * FROM partd_plans WHERE contract_id=? AND plan_id=? ORDER BY (segment_id=?) DESC LIMIT 1",
                         (parts[0], parts[1], seg)).fetchone()
        return _partd_plan_dict(r) if r else None
    finally:
        conn.close()


def _partd_plan_dict(r) -> Dict[str, Any]:
    return {
        "plan_key": f"partd:{r['contract_id']}-{r['plan_id']}-{r['segment_id']}",
        "kind": "medicare_ma" if r["contract_id"].startswith(("H", "R")) else "medicare_pdp",
        "contract_plan": f"{r['contract_id']}-{r['plan_id']}" + ("" if r["segment_id"] == "000" else f"-{r['segment_id']}"),
        "name": r["plan_name"], "issuer": r["contract_name"], "formulary_id": r["formulary_id"],
        "premium": r["premium"], "deductible": r["deductible"], "states": (r["states"] or "").split(","),
        "source": "CMS Part D formulary files",
    }


def get_aca_plan(hios: str, year: Optional[int] = None) -> Optional[Dict[str, Any]]:
    conn = _conn()
    if not conn:
        return None
    try:
        q = "SELECT * FROM aca_plans WHERE plan_id=?" + (" AND year=?" if year else "") + " ORDER BY year DESC LIMIT 1"
        r = conn.execute(q, (hios[:14], year) if year else (hios[:14],)).fetchone()
        return _aca_plan_dict(conn, r) if r else None
    finally:
        conn.close()


def _aca_plan_dict(conn, r) -> Dict[str, Any]:
    has_form = conn.execute("SELECT 1 FROM aca_plan_formulary WHERE plan_id=? LIMIT 1", (r["plan_id"],)).fetchone()
    return {
        "plan_key": f"aca:{r['plan_id']}:{r['year']}", "kind": "aca", "hios_plan_id": r["plan_id"], "year": r["year"],
        "name": r["plan_name"], "issuer": r["issuer_name"], "state": r["state"], "metal": r["metal"],
        "plan_type": r["plan_type"], "formulary_url": r["formulary_url"], "formulary_loaded": bool(has_form),
        "source": "CMS Marketplace PUF + issuer machine-readable formulary",
    }


def match_plans(payer: Optional[str] = None, plan_name: Optional[str] = None, state: Optional[str] = None,
                kind: Optional[str] = None, ids_text: Optional[str] = None, limit: int = 5) -> List[Dict[str, Any]]:
    """Candidate plans for card fields. Exact IDs win; otherwise fuzzy name match within the state."""
    ids = parse_plan_ids(ids_text, plan_name)
    out: List[Dict[str, Any]] = []
    if ids["medicare_contract_plan"]:
        p = get_partd_plan(ids["medicare_contract_plan"])
        if p:
            out.append({**p, "match_score": 1.0, "match_reason": "Medicare contract-plan ID on card"})
    if ids["hios_plan_id"]:
        p = get_aca_plan(ids["hios_plan_id"])
        if p:
            out.append({**p, "match_score": 1.0, "match_reason": "HIOS plan ID on card"})
    if out:
        return out
    conn = _conn()
    if not conn or not (payer or plan_name):
        return out
    target = f"{payer or ''} {plan_name or ''}".strip()
    st = (state or "").upper() or None
    try:
        cands: List[Any] = []
        if kind in (None, "", "aca", "unknown", "marketplace"):
            q = "SELECT * FROM aca_plans" + (" WHERE state=?" if st else "")
            for r in conn.execute(q, (st,) if st else ()):
                s = max(_score(plan_name or "", r["plan_name"]) * 0.7 + _score(payer or "", r["issuer_name"]) * 0.3,
                        _score(target, f"{r['issuer_name']} {r['plan_name']}"))
                cands.append((s, "aca", r))
        if kind in (None, "", "medicare", "medicare_pdp", "medicare_ma", "unknown"):
            q = "SELECT * FROM partd_plans" + (" WHERE states LIKE ?" if st else "")
            for r in conn.execute(q, (f"%{st}%",) if st else ()):
                s = max(_score(plan_name or "", r["plan_name"]) * 0.7 + _score(payer or "", r["contract_name"]) * 0.3,
                        _score(target, f"{r['contract_name']} {r['plan_name']}"))
                cands.append((s, "partd", r))
        cands.sort(key=lambda x: -x[0])
        seen = set()
        for s, typ, r in cands:
            d = _aca_plan_dict(conn, r) if typ == "aca" else _partd_plan_dict(r)
            if d["plan_key"].rsplit(":", 1)[0] in seen:
                continue
            seen.add(d["plan_key"].rsplit(":", 1)[0])
            out.append({**d, "match_score": s, "match_reason": "name similarity"})
            if len(out) >= limit:
                break
        return [o for o in out if o["match_score"] >= 0.35]
    finally:
        conn.close()


# ---------------------------------------------------------------- coverage

def parse_stored_plan_key(plan_key: str) -> Optional[Dict[str, Any]]:
    """Accept the stored two-part Part D card form and a year-less ACA key."""
    if not isinstance(plan_key, str) or ":" not in plan_key:
        return None
    kind, body = plan_key.split(":", 1)
    if kind == "partd":
        parts = body.replace("–", "-").split("-")
        if len(parts) < 2 or not parts[0] or not parts[1]:
            return None
        segment = parts[2] if len(parts) > 2 and parts[2] else "000"
        return {
            "kind": "partd",
            "contract_id": parts[0],
            "plan_id": parts[1],
            "segment_id": segment,
            "normalized": f"partd:{parts[0]}-{parts[1]}-{segment}",
        }
    if kind == "aca":
        parts = body.split(":")
        if not parts or not parts[0]:
            return None
        year = None
        if len(parts) > 1:
            if not parts[1].isdigit():
                return None
            year = int(parts[1])
        return {"kind": "aca", "hios": parts[0][:14], "year": year, "normalized": plan_key}
    return None


def _partd_cost(conn, plan_key: str, tier: int, days_supply: int) -> Optional[Dict[str, Any]]:
    parsed = parse_stored_plan_key(plan_key)
    if not parsed or parsed["kind"] != "partd":
        return None
    cid, pid, seg = parsed["contract_id"], parsed["plan_id"], parsed["segment_id"]
    code = DAYS_SUPPLY_CODE.get(days_supply, 1)
    r = conn.execute("""SELECT * FROM partd_cost WHERE contract_id=? AND plan_id=? AND segment_id=? AND tier=?
                        AND days_supply=? ORDER BY (coverage_level=1) DESC, coverage_level LIMIT 1""",
                     (cid, pid, seg, tier, code)).fetchone()
    if not r:
        return None

    def one(t, a):
        if t == 1:
            return {"type": "copay", "amount": a}
        if t == 2:
            return {"type": "coinsurance", "rate": a}
        return None
    return {
        "preferred_retail": one(r["cost_type_pref"], r["cost_amt_pref"]),
        "standard_retail": one(r["cost_type_nonpref"], r["cost_amt_nonpref"]),
        "preferred_mail": one(r["cost_type_mail_pref"], r["cost_amt_mail_pref"]),
        "deductible_applies": bool(r["ded_applies"]),
        "specialty_tier": bool(r["tier_specialty"]),
        "days_supply": days_supply,
        "phase": "initial coverage" if r["coverage_level"] == 1 else ("deductible" if r["coverage_level"] == 0 else "catastrophic"),
    }


def parse_aca_cost(copay: str, coins: str) -> Dict[str, Any]:
    c, k = (copay or "").strip(), (coins or "").strip()
    after_ded = "after deductible" in (c + " " + k).lower()
    out: Dict[str, Any] = {"raw": {"copay": c, "coinsurance": k}, "deductible_applies": after_ded}
    m = re.search(r"\$\s*([\d,]+(?:\.\d+)?)", c)
    if m:
        out["copay"] = float(m.group(1).replace(",", ""))
    elif c.lower().startswith("no charge"):
        out["copay"] = 0.0
    m = re.search(r"([\d.]+)\s*%", k)
    if m and float(m.group(1)) > 0:
        out["coinsurance_rate"] = float(m.group(1)) / 100
    elif k.lower().startswith("no charge") and "copay" not in out:
        out["copay"] = 0.0
    return out


def _aca_cost(conn, hios: str, year: int, tier: str) -> Optional[Dict[str, Any]]:
    names = ACA_TIER_BENEFITS.get(tier) or []
    if not names:
        t = tier.lower()
        names = ["Specialty Drugs"] if "specialty" in t else (["Generic Drugs"] if "generic" in t else ["Preferred Brand Drugs"])
    for n in names:
        r = conn.execute("SELECT copay, coinsurance FROM aca_cost WHERE plan_id=? AND year=? AND benefit=?",
                         (hios, year, n)).fetchone()
        if r:
            return {"benefit": n, **parse_aca_cost(r["copay"], r["coinsurance"])}
    if tier == "ZERO-COST-SHARE-PREVENTIVE":
        return {"benefit": "Zero cost-share preventive", "copay": 0.0, "deductible_applies": False}
    return None


def coverage(plan_key: str, rxcuis: Iterable[str], days_supply: int = 30) -> Dict[str, Any]:
    """Formulary status for any of the given product RxCUIs on a plan.

    Returns {data_available, covered, entries:[...], best:{...}}. ``covered`` is None when we
    have no formulary data for the plan (caller must say it's an estimate)."""
    rx = [str(r) for r in rxcuis if r]
    base = {"plan_key": plan_key, "data_available": False, "covered": None, "entries": [], "best": None}
    parsed = parse_stored_plan_key(plan_key)
    if not parsed:
        return base
    conn = _conn()
    if not conn or not rx:
        return base
    try:
        qmarks = ",".join("?" * len(rx))
        if parsed["kind"] == "partd":
            cid, pid, seg = parsed["contract_id"], parsed["plan_id"], parsed["segment_id"]
            p = conn.execute("SELECT formulary_id FROM partd_plans WHERE contract_id=? AND plan_id=? AND segment_id=?",
                             (cid, pid, seg)).fetchone()
            if not p:
                return base
            rows = conn.execute(f"SELECT * FROM partd_formulary WHERE formulary_id=? AND rxcui IN ({qmarks})",
                                (p["formulary_id"], *rx)).fetchall()
            entries = [{
                "rxcui": r["rxcui"], "tier": r["tier"], "tier_label": PARTD_TIER_LABELS.get(r["tier"], f"Tier {r['tier']}"),
                "prior_authorization": bool(r["prior_auth"]), "step_therapy": bool(r["step_therapy"]),
                "quantity_limit": (f"{int(r['ql_amount']) if r['ql_amount'] else ''} per {r['ql_days']} days"
                                   if r["quantity_limit"] else None),
                "cost_share": _partd_cost(conn, plan_key, r["tier"], days_supply),
            } for r in rows]
            entries.sort(key=lambda e: (e["tier"], e["prior_authorization"], e["step_therapy"]))
            return {**base, "data_available": True, "covered": bool(entries), "entries": entries,
                    "best": entries[0] if entries else None, "source": "CMS Part D formulary file",
                    "formulary_id": p["formulary_id"]}
        if parsed["kind"] == "aca":
            hios = parsed["hios"]
            year = parsed["year"]
            if year is None:
                plan = get_aca_plan(hios)
                if not plan or not plan.get("year"):
                    return base
                year = plan["year"]
            g = conn.execute("SELECT group_id FROM aca_plan_formulary WHERE plan_id=? AND year=?", (hios, int(year))).fetchone()
            if not g:
                return base
            rows = conn.execute(f"SELECT * FROM aca_formulary WHERE group_id=? AND rxcui IN ({qmarks})",
                                (g["group_id"], *rx)).fetchall()
            entries = []
            for r in rows:
                if r["tier"] in ("NOT-COVERED", "EXCLUDED", "NOTCOVERED"):
                    continue
                tier = normalize_aca_tier(r["tier"])
                entries.append({
                    "rxcui": r["rxcui"], "tier": tier, "raw_tier": r["tier"],
                    "tier_label": ACA_TIER_LABELS.get(tier, r["tier"].replace("-", " ").title()),
                    "prior_authorization": bool(r["prior_auth"]), "step_therapy": bool(r["step_therapy"]),
                    "quantity_limit": "yes" if r["quantity_limit"] else None,
                    "cost_share": _aca_cost(conn, hios, int(year), tier),
                })
            rank = {t: i for i, t in enumerate(ACA_TIER_RANK)}
            entries.sort(key=lambda e: (rank.get(e["tier"], 50), e["prior_authorization"], e["step_therapy"]))
            return {**base, "data_available": True, "covered": bool(entries), "entries": entries,
                    "best": entries[0] if entries else None, "source": "Issuer machine-readable formulary (CMS-required)"}
        return base
    finally:
        conn.close()


def estimate_patient_cost(entry: Optional[Dict[str, Any]], drug_cost: Optional[float]) -> Optional[Dict[str, Any]]:
    """Turn a cost-share row into a dollar estimate. ``drug_cost`` (NADAC/cash) is used for coinsurance."""
    if not entry or not entry.get("cost_share"):
        return None
    cs = entry["cost_share"]
    if "preferred_retail" in cs:  # Part D
        opt = cs.get("preferred_retail") or cs.get("standard_retail") or cs.get("preferred_mail")
        if not opt:
            return None
        if opt["type"] == "copay":
            amt = float(opt["amount"] or 0)
            basis = f"${amt:.2f} copay ({'preferred' if cs.get('preferred_retail') else 'standard'} pharmacy, {cs['days_supply']}-day)"
        else:
            if drug_cost is None:
                return {"amount": None, "basis": f"{int(opt['rate'] * 100)}% coinsurance (drug cost unknown)",
                        "deductible_applies": cs.get("deductible_applies")}
            amt = round(float(opt["rate"]) * drug_cost, 2)
            basis = f"{int(round(opt['rate'] * 100))}% coinsurance x est. drug cost ${drug_cost:.2f}"
        return {"amount": round(amt, 2), "basis": basis, "deductible_applies": cs.get("deductible_applies")}
    # ACA
    if cs.get("copay") is not None:
        amt = float(cs["copay"])
        if cs.get("coinsurance_rate") and drug_cost is not None:
            amt += round(cs["coinsurance_rate"] * drug_cost, 2)
        return {"amount": round(amt, 2), "basis": f"{cs.get('benefit')}: {cs['raw'].get('copay') if cs.get('raw') else ''}".strip(),
                "deductible_applies": cs.get("deductible_applies")}
    if cs.get("coinsurance_rate") is not None:
        if drug_cost is None:
            return {"amount": None, "basis": f"{int(cs['coinsurance_rate'] * 100)}% coinsurance (drug cost unknown)",
                    "deductible_applies": cs.get("deductible_applies")}
        return {"amount": round(cs["coinsurance_rate"] * drug_cost, 2),
                "basis": f"{cs.get('benefit')}: {int(cs['coinsurance_rate'] * 100)}% coinsurance x est. drug cost ${drug_cost:.2f}",
                "deductible_applies": cs.get("deductible_applies")}
    return None
