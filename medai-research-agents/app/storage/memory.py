"""Simple memory store for research runs. SQLite or file-based for MVP."""
import json
import os
from datetime import datetime
from pathlib import Path


def get_outputs_dir() -> Path:
    path = Path(__file__).parent.parent.parent / "outputs"
    path.mkdir(exist_ok=True)
    return path


def save_run(topic: str, state: dict) -> str:
    """Save a research run to outputs/ and return the file path."""
    outputs_dir = get_outputs_dir()
    timestamp = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
    safe_topic = "".join(c if c.isalnum() or c in "-_" else "_" for c in topic[:50])
    filename = f"run_{safe_topic}_{timestamp}.json"
    filepath = outputs_dir / filename
    with open(filepath, "w", encoding="utf-8") as f:
        json.dump(state, f, indent=2, default=str)
    return str(filepath)


def load_recent_runs(limit: int = 5) -> list:
    """Load metadata from recent runs."""
    outputs_dir = get_outputs_dir()
    runs = []
    for f in sorted(outputs_dir.glob("run_*.json"), key=os.path.getmtime, reverse=True)[:limit]:
        try:
            with open(f, encoding="utf-8") as fp:
                data = json.load(fp)
            runs.append({"file": str(f), "topic": data.get("topic", "unknown"), "state": data})
        except Exception:
            pass
    return runs
