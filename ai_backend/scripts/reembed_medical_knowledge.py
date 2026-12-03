import argparse
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from services.medical_knowledge_service import MedicalKnowledgeService


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Backfill missing embeddings for MedAI medical knowledge chunks."
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=0,
        help="Optional max chunks to check this run (0 = all).",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    svc = MedicalKnowledgeService()
    limit = None if args.limit <= 0 else args.limit
    result = svc.reembed_all_missing(limit=limit)
    stats = svc.stats()
    print("Re-embedding complete.")
    for key, value in result.items():
        print(f"{key}: {value}")
    print(
        f"Knowledge base totals: chunks={stats['total_chunks']}, "
        f"sources={stats['unique_sources']}, embeddings={stats['embedded_chunks']}"
    )


if __name__ == "__main__":
    main()
