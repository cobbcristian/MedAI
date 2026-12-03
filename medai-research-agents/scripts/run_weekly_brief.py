#!/usr/bin/env python3
"""
Run the MedAI agentic market research workflow.

Usage:
  python scripts/run_weekly_brief.py --topic "AI telemedicine triage market 2024-2026"
  python scripts/run_weekly_brief.py --topic "MedAI competitor analysis"
"""
import argparse
import os
import sys
from pathlib import Path

# Add project root to path
sys.path.insert(0, str(Path(__file__).parent.parent))

from dotenv import load_dotenv
load_dotenv()

from app.workflows.market_research_graph import run_research
from app.storage.memory import get_outputs_dir, save_run


def main():
    parser = argparse.ArgumentParser(description="MedAI Market Research Agentic Team")
    parser.add_argument("--topic", "-t", required=True, help="Research topic or question")
    parser.add_argument("--output-dir", "-o", default=None, help="Output directory (default: outputs/)")
    args = parser.parse_args()

    if not os.getenv("OPENAI_API_KEY"):
        print("ERROR: OPENAI_API_KEY not set. Add it to .env or export it.")
        sys.exit(1)

    print(f"Researching: {args.topic}")
    print("Running pipeline: Planner -> Researcher -> Analyst -> Critic -> Writer")
    print("-" * 50)

    state = run_research(args.topic)

    # Report errors
    if state.get("errors"):
        print("\nWarnings/Errors:")
        for e in state["errors"]:
            print(f"  - {e}")

    # Save run state
    save_run(args.topic, state)
    print("\nRun state saved to outputs/")

    # Write brief to file
    outputs_dir = Path(args.output_dir) if args.output_dir else get_outputs_dir()
    from datetime import datetime
    ts = datetime.now().strftime("%Y-%m-%d")
    safe_topic = "".join(c if c.isalnum() or c in "-_" else "_" for c in args.topic[:40])
    brief_path = outputs_dir / f"brief_{safe_topic}_{ts}.md"
    with open(brief_path, "w", encoding="utf-8") as f:
        f.write(f"# MedAI Strategic Brief: {args.topic}\n\n")
        f.write(f"Generated: {state.get('generated_at', '')}\n")
        f.write(f"Confidence: {state.get('confidence', 'N/A')}/10\n\n")
        f.write("---\n\n")
        f.write(state.get("brief", "No brief generated."))
    print(f"Brief written: {brief_path}")

    # Write competitor CSV if available
    if state.get("competitor_table"):
        csv_path = outputs_dir / f"competitors_{safe_topic}_{ts}.csv"
        table = state["competitor_table"]
        # Convert markdown table to CSV (simple)
        lines = table.strip().split("\n")
        csv_lines = []
        for line in lines:
            if "|" in line and "---" not in line:
                cells = [c.strip() for c in line.split("|")[1:-1]]
                csv_lines.append(",".join(f'"{c}"' for c in cells))
        if csv_lines:
            with open(csv_path, "w", encoding="utf-8") as f:
                f.write("\n".join(csv_lines))
            print(f"Competitors CSV: {csv_path}")

    print("\nDone.")


if __name__ == "__main__":
    main()
