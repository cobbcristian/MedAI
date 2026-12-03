import argparse
import json
import sys
from pathlib import Path
from typing import Dict, List

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from services.medical_knowledge_service import MedicalKnowledgeService


SUPPORTED_EXTENSIONS = {".pdf", ".txt", ".md"}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Bulk ingest medical documents into MedAI knowledge base."
    )
    parser.add_argument(
        "--source-dir",
        required=True,
        help="Directory containing medical books/guidelines (.pdf/.txt/.md).",
    )
    parser.add_argument(
        "--recursive",
        action="store_true",
        help="Recursively ingest files in nested folders.",
    )
    parser.add_argument(
        "--manifest",
        default="",
        help=(
            "Optional JSON file mapping file names to source titles. "
            "Example: {\"esc_hf_guideline_2023.pdf\": \"ESC Heart Failure Guideline 2023\"}"
        ),
    )
    return parser.parse_args()


def load_manifest(path: str) -> Dict[str, str]:
    if not path:
        return {}
    manifest_path = Path(path)
    if not manifest_path.is_file():
        raise FileNotFoundError(f"Manifest file not found: {path}")
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("Manifest must be a JSON object of filename -> source title")
    return {str(k): str(v) for k, v in data.items()}


def collect_files(base_dir: Path, recursive: bool) -> List[Path]:
    iterator = base_dir.rglob("*") if recursive else base_dir.glob("*")
    return sorted(
        [
            p
            for p in iterator
            if p.is_file() and p.suffix.lower() in SUPPORTED_EXTENSIONS
        ]
    )


def main() -> None:
    args = parse_args()
    source_dir = Path(args.source_dir)
    if not source_dir.is_dir():
        raise FileNotFoundError(f"Source directory not found: {source_dir}")

    manifest = load_manifest(args.manifest)
    files = collect_files(source_dir, args.recursive)
    if not files:
        print("No supported files found.")
        return

    svc = MedicalKnowledgeService()

    total_ingested = 0
    total_duplicates = 0
    print(f"Found {len(files)} files to ingest.")
    for idx, file_path in enumerate(files, start=1):
        body = file_path.read_bytes()
        source_title = manifest.get(file_path.name) or file_path.stem.replace("_", " ")
        result = svc.ingest_document(
            filename=file_path.name,
            body=body,
            source=source_title,
        )
        ingested = int(result.get("ingested_chunks", 0))
        duplicates = int(result.get("duplicates_skipped", 0))
        total_ingested += ingested
        total_duplicates += duplicates
        print(
            f"[{idx}/{len(files)}] {file_path.name}: ingested={ingested}, duplicates={duplicates}"
        )

    stats = svc.stats()
    print("\nIngestion complete.")
    print(f"New chunks: {total_ingested}")
    print(f"Duplicates skipped: {total_duplicates}")
    print(
        f"Knowledge base totals: chunks={stats['total_chunks']}, "
        f"sources={stats['unique_sources']}, embeddings={stats['embedded_chunks']}"
    )


if __name__ == "__main__":
    main()
