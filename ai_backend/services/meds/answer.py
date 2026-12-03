"""Combine RxNorm + formulary + prices into one direct answer for a drug on the user's plan."""
from __future__ import annotations

import asyncio
import re
from typing import Any, Dict, List, Optional

from . import marketplace, pricing, refdata, rxnorm
from .fetch import UpstreamError

DISPENSING_FEE_ESTIMATE = 10.0  # typical pharmacy dispensing fee added to NADAC for coinsurance estimates
NO_DATA_KINDS = ("employer", "commercial", "tricare_va", "medicaid", "unknown", None, "")


def products_for_coverage(concept: Dict[str, Any], products: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Brand queries stay on brand products so a generic tier is not reported as the brand's tier."""
    is_brand = concept.get("tty") in ("SBD", "BPCK", "BN") or bool(concept.get("is_brand"))
    if is_brand:
        brand = [p for p in products if p.get("tty") in ("SBD", "BPCK")]
        return brand or products
    generic = [p for p in products if p.get("tty") in ("SCD", "GPCK")]
    if not generic:
        return products
    return generic + [p for p in products if p not in generic]


def _tier_rank(tier: Any) -> int:
    if isinstance(tier, int):
        return tier
    if isinstance(tier, str):
        order = {name: index for index, name in enumerate(refdata.ACA_TIER_RANK)}
        return order.get(tier, 50)
    return 50


def _money(v: Optional[float]) -> str:
    return "unknown" if v is None else f"${v:,.2f}"


def _best_cash(costplus_rows: List[Dict[str, Any]], countable_only: bool = False) -> Optional[Dict[str, Any]]:
    rows = [r for r in costplus_rows if r.get("price_total_with_shipping") is not None]
    if countable_only:
        rows = [r for r in rows if (r.get("unit") or "ea").lower() == "ea"]
    if not rows:
        return None
    return min(rows, key=lambda r: r["price_total_with_shipping"])


async def _safe(coro, default=None):
    try:
        return await coro
    except UpstreamError:
        return default


def resolve_plan_key(card: Optional[Dict[str, Any]], plan_key: Optional[str]) -> Optional[str]:
    if plan_key:
        return plan_key
    if not card:
        return None
    if card.get("plan_key"):
        return card["plan_key"]
    cands = refdata.match_plans(payer=card.get("payer_name"), plan_name=card.get("plan_name"), state=card.get("state"),
                                kind=card.get("kind"),
                                ids_text=" ".join(filter(None, [card.get("medicare_contract_plan"), card.get("hios_plan_id")])))
    if cands and cands[0]["match_score"] >= 0.99:
        return cands[0]["plan_key"]
    return None


async def _coverage_for(plan_key: Optional[str], rxcuis: List[str], days_supply: int) -> Dict[str, Any]:
    if not plan_key:
        return {"plan_key": None, "data_available": False, "covered": None, "entries": [], "best": None}
    cov = refdata.coverage(plan_key, rxcuis, days_supply)
    parsed = refdata.parse_stored_plan_key(plan_key)
    year = parsed.get("year") if parsed and parsed.get("kind") == "aca" else None
    if year is None and parsed and parsed.get("kind") == "aca":
        plan = refdata.get_aca_plan(parsed["hios"])
        year = plan.get("year") if plan else None
    if not cov["data_available"] and parsed and parsed.get("kind") == "aca" and year is not None and marketplace.enabled():
        hios = parsed["hios"]
        mk = await marketplace.drugs_covered(rxcuis[:10], [hios], year)
        if mk is not None:
            covered = [m for m in mk if (m.get("coverage") or "").lower() == "covered"]
            known = [m for m in mk if (m.get("coverage") or "").lower() in ("covered", "notcovered")]
            cov = {**cov, "data_available": bool(known), "covered": bool(covered) if known else None,
                   "entries": [{"rxcui": m.get("rxcui"), "tier": None, "tier_label": "Covered (tier not provided)",
                                "prior_authorization": None, "step_therapy": None, "cost_share": None} for m in covered],
                   "best": None, "source": "CMS Marketplace API"}
            if cov["entries"]:
                cov["best"] = cov["entries"][0]
    return cov


async def answer(drug: str, card: Optional[Dict[str, Any]] = None, plan_key: Optional[str] = None,
                 quantity: Optional[int] = None, days_supply: int = 30, include_class_alternatives: bool = True) -> Dict[str, Any]:
    concept = await _safe(rxnorm.resolve(drug))
    if not concept:
        return {"found": False, "drug_query": drug,
                "summary": f"I couldn't match \"{drug}\" to a drug in RxNorm. Check the spelling or add the strength (e.g. 'atorvastatin 20 mg')."}
    info = await _safe(rxnorm.drug_info(concept["rxcui"], strength=concept.get("strength")), {}) or {}
    strength = concept.get("strength")
    products = await _safe(rxnorm.product_rxcuis(concept["rxcui"], strength), []) or []
    is_brand_query = bool(concept.get("tty") in ("SBD", "BPCK", "BN") or info.get("is_brand"))
    products_for_cov = products_for_coverage({**concept, "is_brand": is_brand_query}, products)
    prod_ids = [p["rxcui"] for p in products_for_cov]
    names = {p["rxcui"]: p["name"] for p in products}
    ingredient = (info.get("ingredients") or [{}])[0] if info.get("ingredients") else {}
    ingredient_name = ingredient.get("name") or (concept.get("name") if concept.get("tty") == "IN" else None) or drug
    is_brand = bool(info.get("is_brand") or concept.get("tty") in ("SBD", "BPCK", "BN"))

    pk = resolve_plan_key(card, plan_key)
    plan = None
    parsed_plan = refdata.parse_stored_plan_key(pk) if pk else None
    if parsed_plan and parsed_plan["kind"] == "partd":
        plan = refdata.get_partd_plan(parsed_plan["normalized"].split(":", 1)[1])
        pk = parsed_plan["normalized"]
    elif parsed_plan and parsed_plan["kind"] == "aca":
        plan = refdata.get_aca_plan(parsed_plan["hios"], parsed_plan["year"])
        if plan and plan.get("plan_key"):
            pk = plan["plan_key"]

    cov = await _coverage_for(pk, prod_ids, days_supply)
    # The product we price = the covered product we report on, else the top-ranked product
    main_rxcui = ((cov.get("best") or {}).get("rxcui")) or (prod_ids[0] if prod_ids else concept["rxcui"])
    main_name = names.get(main_rxcui) or concept.get("name") or ""
    oral_solid = any(k in main_name for k in ("Oral Tablet", "Oral Capsule", "Chewable", "Disintegrating",
                                              "Delayed Release Oral", "Extended Release Oral"))
    if quantity is None:
        quantity = 30 if oral_solid else 1
    generic_ids = [p["rxcui"] for p in products if p.get("tty") in ("SCD", "GPCK")] or \
        [g["rxcui"] for g in (info.get("generic_equivalents") or [])]
    ndc_rxcui = main_rxcui if (is_brand or not generic_ids) else (main_rxcui if main_rxcui in generic_ids else generic_ids[0])
    cp_task = pricing.costplus(ingredient_name, quantity, rxcuis=[main_rxcui] + prod_ids, strength=strength)
    ndc_task = _safe(rxnorm.ndcs(ndc_rxcui), [])
    cp_rows, ndcs = await asyncio.gather(cp_task, ndc_task)
    nadac = await _safe(pricing.nadac(ndcs, quantity)) if ndcs else None
    if nadac and nadac.get("acquisition_cost") is None and (nadac.get("pricing_unit") or "").upper() == "ML":
        m = re.match(r"^(\d+(?:\.\d+)?) ML ", main_name)
        if m:  # e.g. "3 ML semaglutide 1.34 MG/ML Pen Injector" -> cost per pen/vial
            nadac = {**nadac, "acquisition_cost": round(nadac["per_unit"] * float(m.group(1)) * quantity, 2),
                     "note": f"Per {m.group(1)} mL package x {quantity}."}
    if is_brand:
        # Cost Plus mostly sells generics; only treat a brand-labelled row as the brand's cash price.
        brand_rows = [r for r in cp_rows if (r.get("brand_generic") or "").lower() == "brand"]
        generic_rows = [r for r in cp_rows if r not in brand_rows]
        cp_rows = brand_rows
    else:
        generic_rows = []
    cash = _best_cash(cp_rows)
    # Coinsurance applies to the pharmacy's negotiated price, which is roughly acquisition cost + a dispensing fee.
    drug_cost_basis = None
    if (nadac or {}).get("acquisition_cost") is not None:
        drug_cost_basis = round(nadac["acquisition_cost"] + DISPENSING_FEE_ESTIMATE, 2)
    elif not is_brand and cash and cash.get("price_with_dispensing_fee") is not None:
        drug_cost_basis = cash["price_with_dispensing_fee"]

    est = refdata.estimate_patient_cost(cov.get("best"), drug_cost_basis)
    estimate_only = False
    kind = (card or {}).get("kind") or (plan or {}).get("kind")
    printed = ((card or {}).get("extra") or {}).get("copays_printed") or (card or {}).get("copays_printed") or {}
    if not cov.get("data_available"):
        estimate_only = True
        guess = printed.get("brand") if is_brand else printed.get("generic")
        if guess:
            amt = refdata.parse_aca_cost(str(guess), "").get("copay")
            est = {"amount": amt, "basis": f"copay printed on your card for {'brand' if is_brand else 'generic'} drugs: {guess}",
                   "deductible_applies": None}

    # Alternatives
    alternatives: List[Dict[str, Any]] = []
    if is_brand and info.get("generic_equivalents"):
        g_ids = [g["rxcui"] for g in info["generic_equivalents"]]
        g_cov = await _coverage_for(pk, g_ids, days_supply) if pk else None
        g_rows = [r for r in await pricing.costplus(ingredient_name, quantity, rxcuis=g_ids, strength=strength)
                  if (r.get("brand_generic") or "").lower() != "brand"] or generic_rows
        g_cash = _best_cash(g_rows)
        alternatives.append({
            "type": "generic_equivalent", "name": info["generic_equivalents"][0]["name"], "rxcuis": g_ids[:5],
            "same_active_ingredient": True,
            "coverage": (g_cov or {}).get("best"), "covered": (g_cov or {}).get("covered"),
            "cash_price": g_cash,
            "note": "Same active ingredient and strength (FDA-rated generics are interchangeable; a pharmacist can usually switch it).",
        })
    if include_class_alternatives and ingredient.get("rxcui"):
        sc = await _safe(rxnorm.same_class_ingredients(ingredient["rxcui"], limit=6), {"class": None, "members": []})

        async def one(m):
            prods = await _safe(rxnorm.product_rxcuis(m["rxcui"]), []) or []
            ids = [p["rxcui"] for p in prods if p.get("tty") in ("SCD", "GPCK")] or [p["rxcui"] for p in prods]
            c = await _coverage_for(pk, ids, days_supply) if pk else None
            cheapest = None
            if oral_solid:
                cheapest = _best_cash(await pricing.costplus(m["name"], quantity), countable_only=True)
            return {"type": "same_class", "class": (sc.get("class") or {}).get("name"), "name": m["name"],
                    "rxcui": m["rxcui"], "covered": (c or {}).get("covered"), "coverage": (c or {}).get("best"),
                    "cheapest_cash_price": cheapest,
                    "note": "Different drug in the same class — ask your prescriber whether it would work for you."}
        if sc.get("members"):
            res = await asyncio.gather(*[one(m) for m in sc["members"]])
            res = [r for r in res if r["covered"] or r["cheapest_cash_price"]]
            if pk:
                res = [r for r in res if r["covered"]] or res

            def rank(r):
                return (0 if r.get("covered") else 1, _tier_rank((r.get("coverage") or {}).get("tier")),
                        (r.get("cheapest_cash_price") or {}).get("price_total_with_shipping") or 1e9)
            alternatives.extend(sorted(res, key=rank)[:4])

    result = {
        "found": True,
        "drug_query": drug,
        "drug": {"rxcui": concept["rxcui"], "name": concept.get("name"), "tty": concept.get("tty"), "strength": strength,
                 "ingredient": ingredient_name, "is_brand": is_brand,
                 "brand_names": [b["name"] for b in info.get("brand_names", [])][:5]},
        "plan": plan, "plan_kind": kind, "plan_key": pk,
        "coverage": {k: cov.get(k) for k in ("data_available", "covered", "best", "source", "formulary_id")},
        "coverage_entries": cov.get("entries", [])[:10],
        "estimated_copay": est,
        "cash_prices": {"cost_plus": cp_rows[:5], "best_cost_plus": cash, "nadac_benchmark": nadac},
        "alternatives": alternatives,
        "estimate_only": estimate_only,
        "quantity": quantity, "quantity_unit": "unit" if oral_solid else "package", "days_supply": days_supply,
        "sources": sorted({s for s in ["NLM RxNorm", cov.get("source"), "Mark Cuban Cost Plus Drugs" if cp_rows else None,
                                       "CMS NADAC" if nadac else None] if s}),
    }
    result["summary"] = summarize(result, card)
    return result


def summarize(r: Dict[str, Any], card: Optional[Dict[str, Any]]) -> str:
    d = r["drug"]
    name = d["name"] or r["drug_query"]
    lines = []
    cov, best, plan = r["coverage"], r["coverage"].get("best"), r.get("plan")
    plan_label = (plan or {}).get("name") or (card or {}).get("plan_name") or (card or {}).get("payer_name")
    if cov.get("data_available"):
        if cov.get("covered") and best:
            flags = []
            if best.get("prior_authorization"):
                flags.append("needs prior authorization")
            if best.get("step_therapy"):
                flags.append("requires step therapy (try a preferred drug first)")
            if best.get("quantity_limit"):
                flags.append(f"quantity limit ({best['quantity_limit']})" if best["quantity_limit"] != "yes" else "has a quantity limit")
            lines.append(f"Covered on {plan_label}: {best.get('tier_label')}" + (f"; {', '.join(flags)}." if flags else ", no PA or step therapy."))
        elif cov.get("covered"):
            lines.append(f"Covered on {plan_label} (tier not published by this source).")
        else:
            lines.append(f"Not on the {plan_label} formulary for this strength/form. You'd pay cash unless your doctor files a formulary exception.")
    elif r.get("plan_key") is None and (card or plan_label):
        kind = r.get("plan_kind")
        why = ("employer/commercial plans don't publish a formulary we can read" if kind in ("employer", "commercial")
               else "we couldn't match your card to a public Medicare or Marketplace formulary")
        lines.append(f"ESTIMATE ONLY: {why}. Call the pharmacy number on your card to confirm coverage and tier.")
    elif r.get("plan_key"):
        lines.append("ESTIMATE ONLY: we don't have formulary data loaded for this plan yet.")
    est = r.get("estimated_copay")
    if est:
        amt = est.get("amount")
        unit_word = "units" if r.get("quantity_unit") != "package" else "package(s)"
        txt = f"Estimated copay: {_money(amt)} for {r['quantity']} {unit_word}" if amt is not None else "Estimated copay"
        txt += f" ({est.get('basis')})"
        if est.get("deductible_applies"):
            ded = (r.get("plan") or {}).get("deductible")
            txt += f"; the plan deductible (${ded:,.0f}) may apply first" if ded else "; deductible may apply first"
        lines.append(txt + ".")
    cash = r["cash_prices"].get("best_cost_plus")
    if cash:
        lines.append(f"Cash price at Cost Plus Drugs (mail order): {_money(cash['price_total_with_shipping'])} for {cash['quantity']} "
                     f"incl. shipping ({cash.get('medication_name')} {cash.get('strength')}).")
    nad = r["cash_prices"].get("nadac_benchmark")
    if nad and nad.get("acquisition_cost") is None:
        lines.append(f"NADAC benchmark: ${nad['per_unit']:,.2f} per {nad.get('pricing_unit') or 'unit'} (pharmacy acquisition cost).")
    elif nad:
        lines.append(f"Pharmacy acquisition cost benchmark (NADAC): {_money(nad['acquisition_cost'])} for {nad['quantity']} — a fair cash price is close to this plus a small fee.")
    if est and est.get("amount") is not None and cash and cash.get("price_total_with_shipping") is not None:
        if cash["price_total_with_shipping"] < est["amount"]:
            lines.append(f"Cash is cheaper than your estimated copay by {_money(est['amount'] - cash['price_total_with_shipping'])} (cash fills usually don't count toward your deductible).")
        else:
            lines.append("Using your insurance looks cheaper than cash.")
    for a in r.get("alternatives", [])[:3]:
        if a["type"] == "generic_equivalent":
            cp = (a.get("cash_price") or {}).get("price_total_with_shipping")
            t = (a.get("coverage") or {}).get("tier_label")
            lines.append(f"Generic option: {a['name']}" + (f" — {t}" if t else "") + (f", cash {_money(cp)}" if cp else "") + ".")
        else:
            cp = (a.get("cheapest_cash_price") or {}).get("price_total_with_shipping")
            t = (a.get("coverage") or {}).get("tier_label")
            bits = [b for b in [t, f"cash from {_money(cp)}" if cp else None] if b]
            lines.append(f"Ask your prescriber about {a['name']} (same class)" + (f": {', '.join(bits)}" if bits else "") + ".")
    if r.get("estimate_only") or not r["coverage"].get("data_available"):
        lines.append("Prices and copays are estimates; your pharmacy's final price may differ.")
    return " ".join(lines)
