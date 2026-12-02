#!/usr/bin/env python3
"""
Run MedAI Corp as a daemon - executes cycles on a schedule (e.g. daily).

Usage:
  python scripts/run_daemon.py              # Daily at 8am
  python scripts/run_daemon.py --hours 12  # Every 12 hours
  python scripts/run_daemon.py --once      # Run once and exit (for testing)
"""
import argparse
import os
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from dotenv import load_dotenv
load_dotenv(Path(__file__).parent.parent / ".env")
load_dotenv(Path(__file__).parent.parent.parent / ".env")  # main project .env


def run_cycle():
    from app.corp.orchestrator import run_corp_cycle
    from app.storage.corp_memory import get_corp_dir

    result = run_corp_cycle(
        research_topic="AI telemedicine market, competitors, regulatory",
        departments=["research", "product", "gtm", "project_mgmt", "marketing", "sales", "legal"],
        priorities=["revenue", "product-market fit", "compliance"],
    )
    cycle_id = result["cycle_id"]
    corp_dir = get_corp_dir()
    brief_path = corp_dir / f"exec_brief_{cycle_id}.md"
    with open(brief_path, "w", encoding="utf-8") as f:
        f.write(f"# MedAI Executive Brief – Cycle {cycle_id}\n\n")
        f.write(result["exec_brief"])
    return brief_path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--hours", type=float, default=24, help="Hours between cycles")
    parser.add_argument("--once", action="store_true", help="Run once and exit")
    args = parser.parse_args()

    if not os.getenv("OPENAI_API_KEY"):
        print("ERROR: OPENAI_API_KEY not set")
        sys.exit(1)

    if args.once:
        print("Running single cycle...")
        path = run_cycle()
        print(f"Done. Brief: {path}")
        return

    from apscheduler.schedulers.blocking import BlockingScheduler

    def job_wrapper():
        try:
            print(f"[{datetime.now()}] Starting cycle")
            path = run_cycle()
            print(f"[{datetime.now()}] Done. Brief: {path}")
        except Exception as e:
            print(f"[{datetime.now()}] Error: {e}")

    scheduler = BlockingScheduler()
    scheduler.add_job(job_wrapper, "interval", hours=args.hours)
    # Run immediately on start
    job_wrapper()
    print(f"Scheduler: every {args.hours} hours. Ctrl+C to stop.")
    scheduler.start()


if __name__ == "__main__":
    main()
