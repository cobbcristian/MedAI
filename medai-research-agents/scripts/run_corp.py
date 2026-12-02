#!/usr/bin/env python3
"""
Run the full MedAI Corp agentic team.

Usage:
  python scripts/run_corp.py                    # Full cycle, all departments
  python scripts/run_corp.py --depts product gtm  # Specific departments
  python scripts/run_corp.py --quick             # Skip research (faster)
"""
import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from dotenv import load_dotenv
load_dotenv()

from app.corp.orchestrator import run_corp_cycle
from app.storage.corp_memory import get_corp_dir


def main():
    parser = argparse.ArgumentParser(description="MedAI Corp - Full Agentic Team")
    parser.add_argument("--depts", "-d", nargs="+", default=None,
                        help="Departments to run: research product gtm project_mgmt marketing sales legal")
    parser.add_argument("--quick", "-q", action="store_true",
                        help="Skip research (use cached or minimal context)")
    parser.add_argument("--topic", "-t", default="AI telemedicine market 2024-2026, competitors, regulatory",
                        help="Research topic for research dept")
    parser.add_argument("--priorities", "-p", nargs="+", default=["revenue", "product-market fit", "compliance"],
                        help="Strategic priorities")
    args = parser.parse_args()

    if not os.getenv("OPENAI_API_KEY"):
        print("ERROR: OPENAI_API_KEY not set. Add to .env")
        sys.exit(1)

    depts = args.depts
    if args.quick:
        depts = ["product", "gtm", "project_mgmt", "marketing", "sales", "legal"]

    print("=" * 60)
    print("MedAI Corp - Full Agentic Team")
    print("=" * 60)
    print(f"Departments: {depts or 'all'}")
    print(f"Priorities: {args.priorities}")
    print("-" * 60)

    result = run_corp_cycle(
        research_topic=args.topic,
        departments=depts,
        priorities=args.priorities,
    )

    cycle_id = result["cycle_id"]
    exec_brief = result["exec_brief"]

    # Write exec brief to file
    corp_dir = get_corp_dir()
    brief_path = corp_dir / f"exec_brief_{cycle_id}.md"
    with open(brief_path, "w", encoding="utf-8") as f:
        f.write(f"# MedAI Executive Brief – Cycle {cycle_id}\n\n")
        f.write(exec_brief)
    print(f"\nExecutive brief: {brief_path}")

    # Print summary
    print("\n" + "=" * 60)
    print("EXECUTIVE SUMMARY")
    print("=" * 60)
    print(exec_brief[:2000])
    if len(exec_brief) > 2000:
        print("\n... (full brief in file)")
    print("\nDone.")


if __name__ == "__main__":
    main()
