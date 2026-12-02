#!/usr/bin/env python3
"""Single entry point: run full corp cycle. Used by the agent when the user asks to run the team."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from dotenv import load_dotenv
# Load from corp .env first, then from main project .env (so one key works everywhere)
load_dotenv(Path(__file__).parent / ".env")
load_dotenv(Path(__file__).parent.parent / ".env")

from app.corp.orchestrator import run_corp_cycle
from app.storage.corp_memory import get_corp_dir


def main():
    if not os.getenv("OPENAI_API_KEY"):
        print("OPENAI_API_KEY not set in .env")
        sys.exit(1)
    result = run_corp_cycle(
        research_topic="AI telemedicine market 2024-2026, competitors, regulatory",
        priorities=["revenue", "first paid pilot", "compliance"],
    )
    cycle_id = result["cycle_id"]
    corp_dir = get_corp_dir()
    brief_path = corp_dir / f"exec_brief_{cycle_id}.md"
    with open(brief_path, "w", encoding="utf-8") as f:
        f.write(f"# MedAI Executive Brief – Cycle {cycle_id}\n\n")
        f.write(result["exec_brief"])
    print(f"Cycle {cycle_id} done. Brief: {brief_path}")
    return result


if __name__ == "__main__":
    main()
