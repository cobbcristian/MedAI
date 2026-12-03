#!/usr/bin/env python3
"""
MedAI Command Center — run corporate agents plus operations (pilot playbook, outreach batch, weekly plan).

Examples:
  python scripts/run_command_center.py                    # full corp cycle (includes operations)
  python scripts/run_command_center.py --mode ops         # operations bundle only (faster, cheaper)
  python scripts/run_command_center.py --mode dept --dept sales
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(_ROOT))

from dotenv import load_dotenv

load_dotenv(_ROOT / ".env")
load_dotenv(_ROOT.parent / ".env")

from app.corp.orchestrator import BASE_CONTEXT, run_corp_cycle, run_department
from app.storage.corp_memory import get_corp_dir


def main() -> None:
    parser = argparse.ArgumentParser(description="MedAI agent command center")
    parser.add_argument(
        "--mode",
        choices=("full", "ops", "dept", "leads"),
        default="full",
        help="leads = client acquisition agent only (ICP, channels, tactical list)",
    )
    parser.add_argument("--dept", default="operations", help="Used with --mode dept")
    parser.add_argument(
        "--vertical",
        default=os.getenv("MEDAI_TARGET_VERTICAL", "independent primary care"),
        help="Target clinic vertical for operations / acquisition agents",
    )
    parser.add_argument(
        "--metro",
        default=os.getenv("MEDAI_TARGET_METRO", ""),
        help="Optional city/region for acquisition agent (e.g. Austin TX)",
    )
    args = parser.parse_args()

    if not os.getenv("OPENAI_API_KEY"):
        print("OPENAI_API_KEY not set in medai-research-agents/.env or repo root .env")
        sys.exit(1)

    corp_dir = get_corp_dir()
    corp_dir.mkdir(parents=True, exist_ok=True)

    if args.mode == "ops":
        from app.agents.pilot_ops import run_operations_bundle

        r = run_operations_bundle(BASE_CONTEXT, vertical=args.vertical)
        out_path = corp_dir / "operations_bundle_latest.md"
        out_path.write_text(r["output"], encoding="utf-8")
        print(f"Operations bundle written to {out_path}")
        return

    if args.mode == "leads":
        from app.agents.client_acquisition import run_acquisition_bundle

        r = run_acquisition_bundle(BASE_CONTEXT, vertical=args.vertical, metro=args.metro)
        out_path = corp_dir / "client_acquisition_latest.md"
        out_path.write_text(r["output"], encoding="utf-8")
        print(f"Client acquisition pack written to {out_path}")
        print("Next: you verify contacts and send outreach yourself — software cannot replace that.")
        return

    if args.mode == "dept":
        r = run_department(args.dept, BASE_CONTEXT, {})
        print(r.get("output", r))
        return

    result = run_corp_cycle(
        priorities=["revenue", "first paid pilot", "documentation assist wedge", "compliance"],
    )
    cycle_id = result["cycle_id"]
    brief_path = corp_dir / f"exec_brief_{cycle_id}.md"
    with open(brief_path, "w", encoding="utf-8") as f:
        f.write(f"# MedAI Executive Brief – Cycle {cycle_id}\n\n")
        f.write(result["exec_brief"])
    print(f"Cycle {cycle_id} complete. Executive brief: {brief_path}")
    ops_block = result.get("outputs", {}).get("operations", {}).get("output")
    if ops_block:
        ops_path = corp_dir / f"operations_{cycle_id}.md"
        ops_path.write_text(ops_block, encoding="utf-8")
        print(f"Operations pack: {ops_path}")


if __name__ == "__main__":
    main()
