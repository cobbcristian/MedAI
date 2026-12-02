import argparse
import json
import re
import sys
import time
from pathlib import Path
from typing import Dict, List, Tuple
from xml.etree import ElementTree

import requests

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from services.medical_knowledge_service import MedicalKnowledgeService


PUBMED_ESEARCH_URL = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi"
PUBMED_EFETCH_URL = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"

OPEN_GUIDELINE_URLS: List[Tuple[str, str]] = [
    ("WHO Fact Sheets", "https://www.who.int/news-room/fact-sheets"),
    ("CDC Diseases and Conditions", "https://www.cdc.gov/diseasesconditions/"),
    ("NICE Guidance", "https://www.nice.org.uk/guidance"),
    ("NIH Health Information", "https://www.nih.gov/health-information"),
]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Collect open/public medical knowledge into MedAI knowledge base."
    )
    parser.add_argument(
        "--pubmed-query",
        default="clinical guidelines evidence based medicine review",
        help="PubMed query string.",
    )
    parser.add_argument(
        "--pubmed-max",
        type=int,
        default=300,
        help="Maximum PubMed records to ingest.",
    )
    parser.add_argument(
        "--pubmed-batch-size",
        type=int,
        default=100,
        help="PubMed fetch batch size (IDs per request).",
    )
    parser.add_argument(
        "--include-guideline-pages",
        action="store_true",
        help="Also ingest selected open guideline pages (WHO/CDC/NICE/NIH).",
    )
    parser.add_argument(
        "--timeout-seconds",
        type=int,
        default=20,
        help="HTTP timeout in seconds.",
    )
    return parser.parse_args()


def strip_html(raw_html: str) -> str:
    no_script = re.sub(r"<script[\s\S]*?</script>", " ", raw_html, flags=re.IGNORECASE)
    no_style = re.sub(r"<style[\s\S]*?</style>", " ", no_script, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", no_style)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def fetch_pubmed_ids(
    query: str, max_results: int, batch_size: int, timeout_seconds: int
) -> List[str]:
    ids: List[str] = []
    retstart = 0
    page_size = max(1, min(batch_size, 500))
    while len(ids) < max_results:
        response = requests.get(
            PUBMED_ESEARCH_URL,
            params={
                "db": "pubmed",
                "term": query,
                "retmax": min(page_size, max_results - len(ids)),
                "retstart": retstart,
                "retmode": "json",
                "sort": "relevance",
            },
            timeout=timeout_seconds,
        )
        response.raise_for_status()
        payload = response.json()
        new_ids = payload.get("esearchresult", {}).get("idlist", [])
        if not new_ids:
            break
        ids.extend(new_ids)
        retstart += len(new_ids)
        if len(new_ids) < page_size:
            break
    return ids[:max_results]


def fetch_pubmed_articles(
    pubmed_ids: List[str], batch_size: int, timeout_seconds: int
) -> List[Dict[str, str]]:
    if not pubmed_ids:
        return []
    articles: List[Dict[str, str]] = []
    chunk = max(1, min(batch_size, 200))
    for start in range(0, len(pubmed_ids), chunk):
        subset = pubmed_ids[start : start + chunk]
        response = requests.get(
            PUBMED_EFETCH_URL,
            params={
                "db": "pubmed",
                "id": ",".join(subset),
                "retmode": "xml",
            },
            timeout=timeout_seconds,
        )
        response.raise_for_status()
        root = ElementTree.fromstring(response.text)

        for article in root.findall(".//PubmedArticle"):
            pmid = article.findtext(".//PMID", default="").strip()
            title = article.findtext(".//ArticleTitle", default="").strip()
            abstract_nodes = article.findall(".//Abstract/AbstractText")
            abstract_parts = [
                ("".join(node.itertext())).strip()
                for node in abstract_nodes
                if "".join(node.itertext()).strip()
            ]
            abstract_text = "\n".join(abstract_parts).strip()
            if not title and not abstract_text:
                continue
            source_name = f"PubMed PMID {pmid}" if pmid else "PubMed Record"
            combined_text = f"Title: {title}\n\nAbstract:\n{abstract_text}".strip()
            articles.append(
                {
                    "source_name": source_name,
                    "filename": f"pubmed_{pmid or int(time.time())}.txt",
                    "text": combined_text,
                }
            )
    return articles


def fetch_guideline_pages(timeout_seconds: int) -> List[Dict[str, str]]:
    pages: List[Dict[str, str]] = []
    headers = {
        "User-Agent": "MedAI-Knowledge-Collector/1.0 (+https://example.local)"
    }
    for source_name, url in OPEN_GUIDELINE_URLS:
        try:
            response = requests.get(url, timeout=timeout_seconds, headers=headers)
            response.raise_for_status()
            text = strip_html(response.text)
            if len(text) < 500:
                continue
            pages.append(
                {
                    "source_name": source_name,
                    "filename": re.sub(r"[^a-zA-Z0-9]+", "_", source_name.lower()) + ".txt",
                    "text": text[:120000],
                }
            )
        except Exception:
            continue
    return pages


def persist_raw_snapshot(records: List[Dict[str, str]]) -> Path:
    snapshot_dir = Path(__file__).resolve().parent.parent / "data" / "medical_knowledge_raw"
    snapshot_dir.mkdir(parents=True, exist_ok=True)
    out_file = snapshot_dir / f"snapshot_{int(time.time())}.json"
    out_file.write_text(json.dumps(records, ensure_ascii=True, indent=2), encoding="utf-8")
    return out_file


def main() -> None:
    args = parse_args()
    svc = MedicalKnowledgeService()

    print("Collecting PubMed records...")
    pubmed_ids = fetch_pubmed_ids(
        args.pubmed_query,
        args.pubmed_max,
        args.pubmed_batch_size,
        args.timeout_seconds,
    )
    pubmed_records = fetch_pubmed_articles(
        pubmed_ids, args.pubmed_batch_size, args.timeout_seconds
    )
    print(f"Fetched PubMed records: {len(pubmed_records)}")

    guideline_records: List[Dict[str, str]] = []
    if args.include_guideline_pages:
        print("Collecting open guideline pages...")
        guideline_records = fetch_guideline_pages(args.timeout_seconds)
        print(f"Fetched guideline pages: {len(guideline_records)}")

    all_records = pubmed_records + guideline_records
    if not all_records:
        print("No records collected.")
        return

    raw_snapshot = persist_raw_snapshot(all_records)
    total_ingested = 0
    total_duplicates = 0
    for idx, rec in enumerate(all_records, start=1):
        body = rec["text"].encode("utf-8", errors="ignore")
        result = svc.ingest_document(
            filename=rec["filename"],
            body=body,
            source=rec["source_name"],
        )
        ingested = int(result.get("ingested_chunks", 0))
        duplicates = int(result.get("duplicates_skipped", 0))
        total_ingested += ingested
        total_duplicates += duplicates
        print(
            f"[{idx}/{len(all_records)}] {rec['source_name']}: "
            f"ingested={ingested}, duplicates={duplicates}"
        )

    stats = svc.stats()
    print("\nCollection complete.")
    print(f"Raw snapshot: {raw_snapshot}")
    print(f"New chunks: {total_ingested}")
    print(f"Duplicates skipped: {total_duplicates}")
    print(
        f"Knowledge base totals: chunks={stats['total_chunks']}, "
        f"sources={stats['unique_sources']}, embeddings={stats['embedded_chunks']}"
    )


if __name__ == "__main__":
    main()
