#!/usr/bin/env python3
"""Build the MedAI medication reference database (SQLite) from free public CMS data.

Run offline (box / laptop), then upload the resulting file to the App Service
persistent share at /home/site/medai_data/meds_ref.db (the API reads it from
MEDS_REF_DB_PATH, default: <dir of CONSUMER_DB_PATH>/meds_ref.db).

Sources (all free, no key):
  * CMS Part D monthly "Prescription Drug Plan Formulary, Pharmacy Network and Pricing"
    zip  (plan information, basic drugs formulary, beneficiary cost files)
  * CMS Marketplace (HealthCare.gov) PUFs: plan-attributes, benefits-and-cost-sharing,
    machine-readable-url (issuer index.json -> drugs.json formulary files)

Usage:
  python scripts/meds_etl.py --out meds_ref.db \
      --partd-dir ./partd --aca-dir ./aca --aca-formulary-states FL

  --partd-dir must contain the extracted *.txt files from the Part D zip
  --aca-dir must contain plan-attributes-puf.csv, benefits-and-cost-sharing-puf.csv,
            machine-readable-url-puf.xlsx (or .csv)
ACA issuer drugs.json files can be very large (1 GB+); they are streamed with ijson
(pip install ijson; ETL-only dependency, not needed by the API).
"""
from __future__ import annotations

import argparse
import csv
import glob
import hashlib
import io
import json
import os
import sqlite3
import sys
import time
import urllib.request
from datetime import date
from typing import Optional

SCHEMA = """
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS partd_plans (
  contract_id TEXT, plan_id TEXT, segment_id TEXT, contract_name TEXT, plan_name TEXT,
  formulary_id TEXT, premium REAL, deductible REAL, snp TEXT, states TEXT,
  PRIMARY KEY (contract_id, plan_id, segment_id));
CREATE TABLE IF NOT EXISTS partd_formulary (
  formulary_id TEXT, rxcui TEXT, tier INTEGER, quantity_limit INTEGER, ql_amount REAL, ql_days INTEGER,
  prior_auth INTEGER, step_therapy INTEGER, PRIMARY KEY (formulary_id, rxcui)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS partd_cost (
  contract_id TEXT, plan_id TEXT, segment_id TEXT, coverage_level INTEGER, tier INTEGER, days_supply INTEGER,
  cost_type_pref INTEGER, cost_amt_pref REAL, cost_type_nonpref INTEGER, cost_amt_nonpref REAL,
  cost_type_mail_pref INTEGER, cost_amt_mail_pref REAL, tier_specialty INTEGER, ded_applies INTEGER,
  PRIMARY KEY (contract_id, plan_id, segment_id, coverage_level, tier, days_supply)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS aca_plans (
  plan_id TEXT, year INTEGER, state TEXT, issuer_id TEXT, issuer_name TEXT, plan_name TEXT,
  metal TEXT, plan_type TEXT, market TEXT, formulary_id TEXT, formulary_url TEXT,
  PRIMARY KEY (plan_id, year));
CREATE TABLE IF NOT EXISTS aca_cost (
  plan_id TEXT, year INTEGER, benefit TEXT, copay TEXT, coinsurance TEXT,
  PRIMARY KEY (plan_id, year, benefit));
CREATE TABLE IF NOT EXISTS aca_issuers (
  issuer_id TEXT, state TEXT, index_url TEXT, status TEXT, drugs_files INTEGER, ingested_at TEXT,
  PRIMARY KEY (issuer_id, state));
CREATE TABLE IF NOT EXISTS aca_plan_formulary (
  plan_id TEXT, year INTEGER, group_id TEXT, PRIMARY KEY (plan_id, year));
CREATE TABLE IF NOT EXISTS aca_formulary (
  group_id TEXT, rxcui TEXT, tier TEXT, prior_auth INTEGER, step_therapy INTEGER, quantity_limit INTEGER,
  PRIMARY KEY (group_id, rxcui)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_partd_plans_name ON partd_plans(plan_name);
CREATE INDEX IF NOT EXISTS idx_aca_plans_state ON aca_plans(state, year);
"""


STATE_ABBR = {
    "Alabama": "AL", "Alaska": "AK", "Arizona": "AZ", "Arkansas": "AR", "California": "CA", "Colorado": "CO",
    "Connecticut": "CT", "Delaware": "DE", "District of Columbia": "DC", "Florida": "FL", "Georgia": "GA",
    "Hawaii": "HI", "Idaho": "ID", "Illinois": "IL", "Indiana": "IN", "Iowa": "IA", "Kansas": "KS",
    "Kentucky": "KY", "Louisiana": "LA", "Maine": "ME", "Maryland": "MD", "Massachusetts": "MA", "Michigan": "MI",
    "Minnesota": "MN", "Mississippi": "MS", "Missouri": "MO", "Montana": "MT", "Nebraska": "NE", "Nevada": "NV",
    "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY", "North Carolina": "NC",
    "North Dakota": "ND", "Ohio": "OH", "Oklahoma": "OK", "Oregon": "OR", "Pennsylvania": "PA", "Rhode Island": "RI",
    "South Carolina": "SC", "South Dakota": "SD", "Tennessee": "TN", "Texas": "TX", "Utah": "UT", "Vermont": "VT",
    "Virginia": "VA", "Washington": "WA", "West Virginia": "WV", "Wisconsin": "WI", "Wyoming": "WY",
    "Puerto Rico": "PR", "Guam": "GU", "Virgin Islands": "VI", "American Samoa": "AS", "Northern Mariana Islands": "MP",
}


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def yn(v: str) -> int:
    return 1 if (v or "").strip().upper() in ("Y", "YES", "TRUE", "1") else 0


def fnum(v):
    try:
        return float(str(v).replace("$", "").replace(",", "").strip())
    except Exception:
        return None


def _find(dirpath: str, pattern: str) -> str:
    hits = sorted(glob.glob(os.path.join(dirpath, pattern)))
    if not hits:
        raise SystemExit(f"missing {pattern} in {dirpath}")
    return hits[-1]


def _pipe_rows(path: str):
    with open(path, encoding="latin-1", newline="") as f:
        r = csv.DictReader(f, delimiter="|")
        for row in r:
            yield row


def ingest_partd(conn: sqlite3.Connection, d: str) -> None:
    log("Part D: plans")
    region_states: dict = {}
    try:
        for g in _pipe_rows(_find(d, "geographic locator*.txt")):
            ab = STATE_ABBR.get((g.get("STATENAME") or "").strip())
            if ab and (g.get("PDP_REGION_CODE") or "").strip():
                region_states.setdefault(g["PDP_REGION_CODE"].strip(), set()).add(ab)
    except SystemExit:
        pass
    plans = {}
    for r in _pipe_rows(_find(d, "plan information*.txt")):
        if yn(r.get("PLAN_SUPPRESSED_YN")):
            continue
        key = (r["CONTRACT_ID"], r["PLAN_ID"], r["SEGMENT_ID"])
        p = plans.get(key)
        if not p:
            p = plans[key] = [r["CONTRACT_ID"], r["PLAN_ID"], r["SEGMENT_ID"], r["CONTRACT_NAME"], r["PLAN_NAME"],
                              r["FORMULARY_ID"], fnum(r["PREMIUM"]), fnum(r["DEDUCTIBLE"]), r.get("SNP"), set()]
        st = (r.get("STATE") or "").strip()
        if st:
            p[9].add(st)
        elif (r.get("PDP_REGION_CODE") or "").strip():
            p[9].update(region_states.get(r["PDP_REGION_CODE"].strip(), ()))
    conn.executemany("INSERT OR REPLACE INTO partd_plans VALUES (?,?,?,?,?,?,?,?,?,?)",
                     [p[:9] + [",".join(sorted(p[9]))] for p in plans.values()])
    log("Part D plans:", len(plans))

    log("Part D: formulary (collapsing NDCs to RxCUI)")
    batch, n = [], 0
    seen = set()
    for r in _pipe_rows(_find(d, "basic drugs formulary*.txt")):
        key = (r["FORMULARY_ID"], r["RXCUI"])
        if key in seen:
            continue
        seen.add(key)
        batch.append((r["FORMULARY_ID"], r["RXCUI"], int(r["TIER_LEVEL_VALUE"] or 0), yn(r["QUANTITY_LIMIT_YN"]),
                      fnum(r["QUANTITY_LIMIT_AMOUNT"]), int(fnum(r["QUANTITY_LIMIT_DAYS"]) or 0),
                      yn(r["PRIOR_AUTHORIZATION_YN"]), yn(r["STEP_THERAPY_YN"])))
        if len(batch) >= 50000:
            conn.executemany("INSERT OR REPLACE INTO partd_formulary VALUES (?,?,?,?,?,?,?,?)", batch)
            n += len(batch); batch = []
    conn.executemany("INSERT OR REPLACE INTO partd_formulary VALUES (?,?,?,?,?,?,?,?)", batch)
    n += len(batch)
    log("Part D formulary rows:", n)

    log("Part D: beneficiary cost")
    rows = []
    for r in _pipe_rows(_find(d, "beneficiary cost file*.txt")):
        rows.append((r["CONTRACT_ID"], r["PLAN_ID"], r["SEGMENT_ID"], int(r["COVERAGE_LEVEL"] or 0), int(r["TIER"] or 0),
                     int(r["DAYS_SUPPLY"] or 0), int(r["COST_TYPE_PREF"] or 0), fnum(r["COST_AMT_PREF"]),
                     int(r["COST_TYPE_NONPREF"] or 0), fnum(r["COST_AMT_NONPREF"]),
                     int(r["COST_TYPE_MAIL_PREF"] or 0), fnum(r["COST_AMT_MAIL_PREF"]),
                     yn(r["TIER_SPECIALTY_YN"]), yn(r["DED_APPLIES_YN"])))
    conn.executemany("INSERT OR REPLACE INTO partd_cost VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)", rows)
    log("Part D cost rows:", len(rows))
    src = os.path.basename(_find(d, "basic drugs formulary*.txt"))
    conn.execute("INSERT OR REPLACE INTO meta VALUES ('partd_source', ?)", (src,))


VARIANT_PREF = ("-01", "-00")


def ingest_aca_puf(conn: sqlite3.Connection, d: str) -> None:
    log("ACA: plan attributes")
    best = {}
    with open(_find(d, "plan-attributes-puf*.csv"), encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            if r.get("DentalOnlyPlan") == "Yes":
                continue
            pid, var = r["PlanId"][:14], r["PlanId"][14:]
            key = (pid, int(r["BusinessYear"]))
            rank = VARIANT_PREF.index(var) if var in VARIANT_PREF else 9
            cur = best.get(key)
            if cur is None or rank < cur[0]:
                best[key] = (rank, (pid, key[1], r["StateCode"], r["IssuerId"], r["IssuerMarketPlaceMarketingName"],
                                    r["PlanMarketingName"], r["MetalLevel"], r["PlanType"], r["MarketCoverage"],
                                    r["FormularyId"], r["FormularyURL"]), var)
    conn.executemany("INSERT OR REPLACE INTO aca_plans VALUES (?,?,?,?,?,?,?,?,?,?,?)", [v[1] for v in best.values()])
    log("ACA plans:", len(best))
    want = {(k[0] + v[2], k[1]) for k, v in best.items()}
    log("ACA: drug cost sharing")
    rows = []
    with open(_find(d, "benefits-and-cost-sharing-puf*.csv"), encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            b = r["BenefitName"]
            if "Drug" not in b:
                continue
            if (r["PlanId"], int(r["BusinessYear"])) not in want:
                continue
            rows.append((r["PlanId"][:14], int(r["BusinessYear"]), b, r["CopayInnTier1"], r["CoinsInnTier1"]))
    conn.executemany("INSERT OR REPLACE INTO aca_cost VALUES (?,?,?,?,?)", rows)
    log("ACA cost rows:", len(rows))
    conn.execute("INSERT OR REPLACE INTO meta VALUES ('aca_puf_year', ?)",
                 (str(max(k[1] for k in best)) if best else "",))


def _mrpuf_rows(d: str):
    hits = glob.glob(os.path.join(d, "machine-readable-url-puf*.csv"))
    if hits:
        with open(hits[0], encoding="utf-8-sig", newline="") as f:
            for r in csv.DictReader(f):
                yield r["State"], str(r["Issuer ID"]), r["URL Submitted"]
        return
    import openpyxl  # in requirements
    wb = openpyxl.load_workbook(_find(d, "machine-readable-url-puf*.xlsx"), read_only=True)
    ws = wb.active
    it = ws.iter_rows(values_only=True)
    hdr = [str(h) for h in next(it)]
    for row in it:
        r = dict(zip(hdr, row))
        yield str(r["State"]), str(r["Issuer ID"]), str(r["URL Submitted"])


UA = "Mozilla/5.0 (compatible; MedAI-ETL/1.0; public CMS formulary files)"


def _https(url: str) -> str:
    return "https://" + url[len("http://"):] if url.startswith("http://") else url


def _open(url: str, timeout: int = 120):
    last = None
    for u in (_https(url), url) if _https(url) != url else (url,):
        try:
            req = urllib.request.Request(u, headers={"User-Agent": UA})
            return urllib.request.urlopen(req, timeout=timeout)
        except Exception as e:  # try the next variant
            last = e
    raise last


def _download(url: str, path: str, attempts: int = 6) -> str:
    """Download a (possibly 1 GB+) file to disk with Range-resume on dropped connections."""
    done = 0
    if os.path.exists(path):
        os.remove(path)
    for i in range(attempts):
        try:
            headers = {"User-Agent": UA}
            if done:
                headers["Range"] = f"bytes={done}-"
            req = urllib.request.Request(_https(url), headers=headers)
            with urllib.request.urlopen(req, timeout=120) as resp, open(path, "ab" if done else "wb") as out:
                if done and resp.status != 206:
                    out.seek(0); out.truncate(); done = 0
                total = None
                cr = resp.headers.get("Content-Range")
                if cr and "/" in cr and cr.rsplit("/", 1)[1].isdigit():
                    total = int(cr.rsplit("/", 1)[1])
                elif resp.headers.get("Content-Length", "").isdigit():
                    total = int(resp.headers["Content-Length"]) + done
                while True:
                    chunk = resp.read(1 << 20)
                    if not chunk:
                        break
                    out.write(chunk)
                    done += len(chunk)
            if total is not None and done < total:
                raise IOError(f"short read {done}/{total}")
            return path
        except Exception as e:
            log(f"  download retry {i + 1}: {type(e).__name__} at {done} bytes")
            time.sleep(3)
    raise RuntimeError(f"download failed: {url}")


def ingest_aca_formularies(conn: sqlite3.Connection, d: str, states: set, years: set, tmpdir: str,
                           only_issuers: Optional[set] = None) -> None:
    medical_issuers = {r[0] for r in conn.execute("SELECT DISTINCT issuer_id FROM aca_plans")}
    done_index = {}
    for state, issuer, url in _mrpuf_rows(d):
        if state not in states or issuer not in medical_issuers:
            continue
        if only_issuers and issuer not in only_issuers:
            continue
        status, nfiles = "ok", 0
        try:
            if url not in done_index:
                with _open(url, 60) as resp:
                    done_index[url] = json.load(resp).get("formulary_urls") or []
            furls = [u for u in done_index[url] if not ("-AMB-" in u and f"-{state}." not in u)]
            prefix = f"{issuer}{state}"
            tmp, hashes = _tmp_open(tmpdir)
            for fu in furls:
                nfiles += 1
                _ingest_drugs_file(tmp, hashes, fu, prefix, years)
            _finish_issuer(conn, tmp, hashes, tmpdir)
        except Exception as e:  # keep going; record status
            status = f"error: {type(e).__name__}: {str(e)[:150]}"
            log("ACA issuer", issuer, state, status)
        conn.execute("INSERT OR REPLACE INTO aca_issuers VALUES (?,?,?,?,?,?)",
                     (issuer, state, url, status, nfiles, date.today().isoformat()))
        conn.commit()


DOWNLOAD_FIRST = False


def tmp_path(tmp) -> str:
    return tmp.execute("PRAGMA database_list").fetchone()[2]


def _iter_items(resp):
    """Stream top-level array items with ijson when installed; else load the whole file (small files only)."""
    try:
        import ijson
    except ImportError:
        data = json.load(resp)
        yield from (data if isinstance(data, list) else [])
        return
    yield from ijson.items(resp, "item")


def _tmp_open(tmpdir: str):
    path = os.path.join(tmpdir, "aca_tmp.db")
    if os.path.exists(path):
        os.remove(path)
    tmp = sqlite3.connect(path)
    tmp.execute("CREATE TABLE r (pk TEXT, rxcui TEXT, tier TEXT, pa INT, st INT, ql INT)")
    return tmp, {}


def _ingest_drugs_file(tmp, hashes: dict, url: str, plan_prefix: str, years: set) -> None:
    """Stream one issuer drugs.json into the temp table; keep plans whose id starts with plan_prefix."""
    log("ACA drugs:", url, "for", plan_prefix)
    batch, n = [], 0
    local = os.path.join(os.path.dirname(tmp_path(tmp)), "aca_download.json") if DOWNLOAD_FIRST else None
    src = open(_download(url, local), "rb") if local else _open(url, 600)
    with src as resp:
        for drug in _iter_items(resp):
            rx = str(drug.get("rxnorm_id") or "").strip()
            if not rx:
                continue
            for p in drug.get("plans") or []:
                pid = str(p.get("plan_id") or "")
                if not pid.startswith(plan_prefix):
                    continue
                for y in (p.get("years") or []):
                    try:
                        y = int(y)
                    except Exception:
                        continue
                    if y not in years:
                        continue
                    pk = f"{pid[:14]}|{y}"
                    tier = str(p.get("drug_tier") or "").upper()
                    vals = (rx, tier, 1 if p.get("prior_authorization") else 0, 1 if p.get("step_therapy") else 0,
                            1 if p.get("quantity_limit") else 0)
                    h = hashes.get(pk)
                    if h is None:
                        h = hashes[pk] = hashlib.sha1()
                    h.update(("|".join(map(str, vals)) + ";").encode())
                    batch.append((pk,) + vals)
            if len(batch) >= 100000:
                tmp.executemany("INSERT INTO r VALUES (?,?,?,?,?,?)", batch); n += len(batch); batch = []
    tmp.executemany("INSERT INTO r VALUES (?,?,?,?,?,?)", batch); n += len(batch)
    tmp.commit()
    if local and os.path.exists(local):
        os.remove(local)
    log(f"  rows={n} plans_so_far={len(hashes)}")


def _finish_issuer(conn, tmp, hashes: dict, tmpdir: str) -> None:
    """Dedupe identical plan formularies (hash of all rows) and copy one copy of each into the ref DB."""
    groups: dict = {}
    for pk, h in hashes.items():
        groups.setdefault(h.hexdigest()[:16], []).append(pk)
    log(f"  issuer plans={len(hashes)} distinct formularies={len(groups)}")
    tmp.execute("CREATE INDEX ix ON r(pk)")
    for gid, pks in groups.items():
        rep = pks[0]
        exists = conn.execute("SELECT 1 FROM aca_formulary WHERE group_id=? LIMIT 1", (gid,)).fetchone()
        if not exists:
            conn.executemany("INSERT OR REPLACE INTO aca_formulary VALUES (?,?,?,?,?,?)",
                             [(gid,) + tuple(r) for r in tmp.execute("SELECT rxcui,tier,pa,st,ql FROM r WHERE pk=?", (rep,))])
        conn.executemany("INSERT OR REPLACE INTO aca_plan_formulary VALUES (?,?,?)",
                         [(pk.split("|")[0], int(pk.split("|")[1]), gid) for pk in pks])
    conn.commit()
    tmp.close()
    os.remove(os.path.join(tmpdir, "aca_tmp.db"))


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--partd-dir")
    ap.add_argument("--aca-dir")
    ap.add_argument("--aca-formulary-states", default="FL")
    ap.add_argument("--years", default=f"{date.today().year},{date.today().year + 1}")
    ap.add_argument("--skip-aca-formularies", action="store_true")
    ap.add_argument("--skip-aca-puf", action="store_true", help="reuse PUF tables already in --out")
    ap.add_argument("--issuers", default="", help="comma-separated issuer IDs to (re)ingest")
    ap.add_argument("--download-first", action="store_true", help="download each drugs file to disk (resumable)")
    a = ap.parse_args(argv)
    conn = sqlite3.connect(a.out)
    conn.executescript(SCHEMA)
    if a.partd_dir:
        ingest_partd(conn, a.partd_dir); conn.commit()
    global DOWNLOAD_FIRST
    DOWNLOAD_FIRST = a.download_first
    if a.aca_dir:
        if not a.skip_aca_puf:
            ingest_aca_puf(conn, a.aca_dir); conn.commit()
        if not a.skip_aca_formularies:
            ingest_aca_formularies(conn, a.aca_dir, {s.strip().upper() for s in a.aca_formulary_states.split(",") if s.strip()},
                                   {int(y) for y in a.years.split(",")}, os.path.dirname(os.path.abspath(a.out)),
                                   {i.strip() for i in a.issuers.split(",") if i.strip()} or None)
    conn.execute("INSERT OR REPLACE INTO meta VALUES ('built_at', ?)", (time.strftime("%Y-%m-%dT%H:%M:%S"),))
    conn.commit()
    conn.execute("VACUUM")
    conn.close()
    log("done", a.out, os.path.getsize(a.out) // 1024 // 1024, "MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
