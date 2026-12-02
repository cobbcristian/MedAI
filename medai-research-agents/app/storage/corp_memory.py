"""Corp memory: shared context, outputs, cycle history."""
import json
from datetime import datetime
from pathlib import Path


def get_corp_dir() -> Path:
    path = Path(__file__).parent.parent.parent / "outputs" / "corp"
    path.mkdir(parents=True, exist_ok=True)
    return path


def save_cycle(cycle_id: str, outputs: dict, exec_brief: str) -> str:
    """Save a corp cycle's outputs."""
    corp_dir = get_corp_dir()
    filepath = corp_dir / f"cycle_{cycle_id}.json"
    data = {
        "cycle_id": cycle_id,
        "timestamp": datetime.now().isoformat(),
        "outputs": outputs,
        "exec_brief": exec_brief,
    }
    with open(filepath, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, default=str)
    return str(filepath)


def load_latest_cycle() -> dict | None:
    """Load the most recent corp cycle for context."""
    corp_dir = get_corp_dir()
    files = sorted(corp_dir.glob("cycle_*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
    if not files:
        return None
    with open(files[0], encoding="utf-8") as f:
        return json.load(f)


def build_context(outputs: dict, priorities: list[str] | None = None) -> str:
    """Build context string from department outputs for downstream agents."""
    parts = []
    for dept, data in outputs.items():
        out = data.get("output", str(data))[:800]
        parts.append(f"### {dept}\n{out}")
    ctx = "\n\n".join(parts)
    if priorities:
        ctx = f"Priorities: {', '.join(priorities)}\n\n{ctx}"
    return ctx
