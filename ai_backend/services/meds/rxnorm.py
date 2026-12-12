"""RxNorm / RxNav (NLM) client: search, normalization, generics and same-class alternatives.

Public API, no key (https://lhncbc.nlm.nih.gov/RxNav/APIs/). Attribution: "This product uses
publicly available data from the U.S. National Library of Medicine (NLM)".
"""
from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from .fetch import UpstreamError, get_json

BASE = "https://rxnav.nlm.nih.gov/REST"
PRODUCT_TTYS = ("SCD", "SBD", "GPCK", "BPCK")
DAY = 86400


def _groups(data: Dict[str, Any], key: str) -> Dict[str, List[Dict[str, str]]]:
    out: Dict[str, List[Dict[str, str]]] = {}
    for g in ((data or {}).get(key) or {}).get("conceptGroup") or []:
        props = g.get("conceptProperties") or []
        if props:
            out.setdefault(g.get("tty"), []).extend(
                {"rxcui": p.get("rxcui"), "name": p.get("name"), "tty": p.get("tty"), "synonym": p.get("synonym") or ""}
                for p in props)
    return out


async def properties(rxcui: str) -> Optional[Dict[str, str]]:
    data = await get_json(f"{BASE}/rxcui/{rxcui}/properties.json", ttl=7 * DAY)
    p = (data or {}).get("properties")
    if not p:
        return None
    return {"rxcui": p.get("rxcui"), "name": p.get("name"), "tty": p.get("tty"), "synonym": p.get("synonym") or ""}


async def related(rxcui: str, ttys: str = "IN+BN+SCD+SBD+GPCK+BPCK") -> Dict[str, List[Dict[str, str]]]:
    data = await get_json(f"{BASE}/rxcui/{rxcui}/related.json", params={"tty": ttys.replace("+", " ")}, ttl=7 * DAY)
    return _groups(data, "relatedGroup")


async def approximate(term: str) -> Optional[str]:
    data = await get_json(f"{BASE}/approximateTerm.json", params={"term": term, "maxEntries": 5}, ttl=7 * DAY)
    for c in ((data or {}).get("approximateGroup") or {}).get("candidate") or []:
        if c.get("rxcui"):
            return c["rxcui"]
    return None


_STRENGTH_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|unit|units|%|meq)\b", re.I)


def parse_strength(text: str) -> Optional[str]:
    m = _STRENGTH_RE.search(text or "")
    if not m:
        return None
    num = m.group(1).rstrip("0").rstrip(".") if "." in m.group(1) else m.group(1)
    unit = m.group(2).upper().replace("UNITS", "UNT").replace("UNIT", "UNT")
    return f"{num} {unit}"


def _matches_strength(name: str, strength: Optional[str]) -> bool:
    if not strength:
        return True
    return re.search(r"(?<![\d.])" + re.escape(strength.upper()) + r"\b", (name or "").upper()) is not None


def _single_ingredient(name: str) -> bool:
    return " / " not in (name or "")


def _rank_products(products: List[Dict[str, str]], strength: Optional[str]) -> List[Dict[str, str]]:
    """Strength matches first, single-ingredient before combos, oral tablets/capsules first."""
    def key(p):
        n = p.get("name") or ""
        return (0 if _matches_strength(n, strength) else 1, 0 if _single_ingredient(n) else 1,
                0 if ("Oral Tablet" in n or "Oral Capsule" in n) else 1, len(n))
    return sorted(products, key=key)


async def resolve(query: str) -> Optional[Dict[str, Any]]:
    """Normalize free text / brand / RxCUI to a concept. Returns {rxcui,name,tty,strength}."""
    q = (query or "").strip()
    if not q:
        return None
    if q.isdigit():
        p = await properties(q)
        if p:
            p["strength"] = parse_strength(p["name"])
        return p
    strength = parse_strength(q)
    base = _STRENGTH_RE.sub("", q).strip() or q
    data = await get_json(f"{BASE}/drugs.json", params={"name": base}, ttl=7 * DAY)
    groups = _groups(data, "drugGroup")
    # Exact ingredient / brand match first
    idg = await get_json(f"{BASE}/rxcui.json", params={"name": base, "search": 2}, ttl=7 * DAY)
    ids = ((idg or {}).get("idGroup") or {}).get("rxnormId") or []
    concept = None
    if ids:
        concept = await properties(ids[0])
    if concept is None and groups:
        for tty in ("SCD", "SBD", "GPCK", "BPCK"):
            if groups.get(tty):
                concept = groups[tty][0]
                break
    if concept is None:
        rx = await approximate(q)
        if rx:
            concept = await properties(rx)
    if concept is None:
        return None
    concept = dict(concept)
    concept["strength"] = strength or parse_strength(concept.get("name", ""))
    # If the user gave a strength, narrow to the matching product when possible
    if strength and concept.get("tty") in ("IN", "BN", "PIN", "MIN"):
        rel = await related(concept["rxcui"], "SCD+SBD")
        prefer = "SBD" if concept.get("tty") == "BN" else "SCD"
        for tty in (prefer, "SCD", "SBD"):
            ranked = [p for p in _rank_products(rel.get(tty, []), strength) if _matches_strength(p["name"], strength)]
            if concept.get("tty") != "MIN":
                ranked = [p for p in ranked if _single_ingredient(p["name"])] or ranked
            if ranked:
                return {**ranked[0], "strength": strength, "matched_from": concept}
    return concept


async def search(query: str, limit: int = 25) -> Dict[str, Any]:
    concept = await resolve(query)
    if not concept:
        return {"query": query, "found": False, "concept": None, "products": []}
    info = await drug_info(concept["rxcui"], strength=concept.get("strength"))
    info["query"] = query
    info["found"] = True
    info["concept"] = concept
    info["products"] = info["products"][:limit]
    return info


async def drug_info(rxcui: str, strength: Optional[str] = None) -> Dict[str, Any]:
    """Ingredient(s), brand names, products and same-ingredient generic equivalents for an RxCUI."""
    props = await properties(rxcui)
    rel = await related(rxcui)
    ingredients = rel.get("IN", [])
    if props and props.get("tty") == "IN" and not ingredients:
        ingredients = [props]
    brands = rel.get("BN", [])
    if props and props.get("tty") == "BN" and not brands:
        brands = [props]
    products: List[Dict[str, str]] = []
    if props and props.get("tty") in PRODUCT_TTYS:
        products = [props]
    else:
        for tty in PRODUCT_TTYS:
            products.extend(rel.get(tty, []))
    generic_equivalents: List[Dict[str, str]] = []
    is_brand = bool(props and props.get("tty") in ("SBD", "BPCK", "BN"))
    if props and props.get("tty") in ("SBD", "BPCK"):
        gr = await related(rxcui, "SCD+GPCK")
        generic_equivalents = gr.get("SCD", []) or gr.get("GPCK", [])
    elif props and props.get("tty") == "BN":
        generic_equivalents = [p for p in rel.get("SCD", [])]
    if props and props.get("tty") in ("IN", "BN", "PIN"):
        products = [p for p in products if _single_ingredient(p["name"])] or products
        generic_equivalents = [p for p in generic_equivalents if _single_ingredient(p["name"])] or generic_equivalents
    if strength:
        products = [p for p in products if _matches_strength(p["name"], strength)] or products
        generic_equivalents = [p for p in generic_equivalents if _matches_strength(p["name"], strength)] or generic_equivalents
    products = _rank_products(products, strength)
    generic_equivalents = _rank_products(generic_equivalents, strength)
    if is_brand and generic_equivalents:
        # An SCD exists in RxNorm even when no generic is marketed; keep only SCDs with active NDCs.
        marketed = []
        for g in generic_equivalents[:6]:
            try:
                if await ndcs(g["rxcui"], limit=1):
                    marketed.append(g)
            except UpstreamError:
                pass
        generic_equivalents = marketed
    return {
        "rxcui": rxcui,
        "name": (props or {}).get("name"),
        "tty": (props or {}).get("tty"),
        "is_brand": is_brand,
        "ingredients": ingredients,
        "brand_names": brands,
        "products": products,
        "generic_equivalents": generic_equivalents,
        "source": "NLM RxNorm (RxNav)",
    }


async def product_rxcuis(rxcui: str, strength: Optional[str] = None) -> List[Dict[str, str]]:
    """Clinical/branded product RxCUIs (what formularies list) for any concept."""
    props = await properties(rxcui)
    if props and props.get("tty") in PRODUCT_TTYS:
        out = [props]
        eq = await related(rxcui, "SCD+SBD")
        out += [p for t in ("SCD", "SBD") for p in eq.get(t, []) if p["rxcui"] != rxcui]
        return out
    rel = await related(rxcui, "SCD+SBD+GPCK+BPCK")
    out = [p for t in PRODUCT_TTYS for p in rel.get(t, [])]
    if props and props.get("tty") in ("IN", "BN", "PIN"):
        out = [p for p in out if _single_ingredient(p["name"])] or out
    if strength:
        out = [p for p in out if _matches_strength(p["name"], strength)] or out
    return _rank_products(out, strength)


async def ndcs(rxcui: str, limit: int = 40) -> List[str]:
    data = await get_json(f"{BASE}/rxcui/{rxcui}/ndcs.json", ttl=7 * DAY)
    lst = (((data or {}).get("ndcGroup") or {}).get("ndcList") or {}).get("ndc") or []
    return lst[:limit]


async def same_class_ingredients(ingredient_rxcui: str, limit: int = 8) -> Dict[str, Any]:
    """ATC level-4 class members of an ingredient (therapeutic alternatives to ask a prescriber about)."""
    try:
        data = await get_json(f"{BASE}/rxclass/class/byRxcui.json",
                              params={"rxcui": ingredient_rxcui, "relaSource": "ATC"}, ttl=30 * DAY)
    except UpstreamError:
        return {"class": None, "members": []}
    cls = None
    for it in ((data or {}).get("rxclassDrugInfoList") or {}).get("rxclassDrugInfo") or []:
        mc, ci = it.get("minConcept") or {}, it.get("rxclassMinConceptItem") or {}
        if mc.get("tty") == "IN" and mc.get("rxcui") == str(ingredient_rxcui):
            cls = {"id": ci.get("classId"), "name": ci.get("className"), "type": "ATC"}
            break
    if not cls:
        return {"class": None, "members": []}
    mem = await get_json(f"{BASE}/rxclass/classMembers.json",
                         params={"classId": cls["id"], "relaSource": "ATC", "ttys": "IN"}, ttl=30 * DAY)
    members = []
    for m in ((mem or {}).get("drugMemberGroup") or {}).get("drugMember") or []:
        mc = m.get("minConcept") or {}
        if mc.get("rxcui") and mc.get("rxcui") != str(ingredient_rxcui):
            members.append({"rxcui": mc["rxcui"], "name": mc.get("name")})
    return {"class": cls, "members": members[:limit]}
