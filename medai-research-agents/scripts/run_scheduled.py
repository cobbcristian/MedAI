#!/usr/bin/env python3
"""
Scheduled runner for MedAI Corp. Run via cron or Task Scheduler.

Cron (daily at 8am):
  0 8 * * * cd /path/to/medai-research-agents && python scripts/run_scheduled.py

Windows Task Scheduler:
  Create a daily task that runs: python scripts/run_scheduled.py
"""
import os
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from dotenv import load_dotenv
load_dotenv(Path(__file__).parent.parent / ".env")  # corp .env
load_dotenv(Path(__file__).parent.parent.parent / ".env")  # main project .env

# Rotate topics by day of week
TOPICS = [
    "AI telemedicine market size and growth 2024-2026",
    "Telehealth competitor analysis - feature and pricing",
    "Healthcare AI regulatory updates HIPAA FDA",
    "Digital health funding and VC activity",
    "Rural health and underserved market opportunity",
    "Enterprise health system procurement trends",
    "Telemedicine reimbursement and payer trends",
]


def main():
    if not os.getenv("OPENAI_API_KEY"):
        print(f"[{datetime.now().isoformat()}] ERROR: OPENAI_API_KEY not set")
        sys.exit(1)

    # Pick topic by day
    day = datetime.now().weekday()
    topic = TOPICS[day % len(TOPICS)]

    print(f"[{datetime.now().isoformat()}] Starting scheduled corp cycle")
    print(f"Topic: {topic}")

    from app.corp.orchestrator import run_corp_cycle
    from app.storage.corp_memory import get_corp_dir

    result = run_corp_cycle(
        research_topic=topic,
        departments=["research", "product", "gtm", "project_mgmt", "marketing", "sales", "legal"],
        priorities=["revenue", "product-market fit", "compliance"],
    )

    cycle_id = result["cycle_id"]
    corp_dir = get_corp_dir()
    brief_path = corp_dir / f"exec_brief_{cycle_id}.md"
    with open(brief_path, "w", encoding="utf-8") as f:
        f.write(f"# MedAI Executive Brief – Cycle {cycle_id}\n\n")
        f.write(result["exec_brief"])

    print(f"[{datetime.now().isoformat()}] Done. Brief: {brief_path}")


if __name__ == "__main__":
    main()
