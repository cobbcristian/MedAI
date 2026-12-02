"""Operations agents: first-pilot playbook, GTM execution, weekly command-center synthesis."""
import os
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage

WEDGE_DOC_ASSIST = """
Primary revenue wedge: **clinical documentation assist** (SOAP draft + visit summary).
Positioning: assistive only; licensed provider reviews all output. Do not promise autonomous diagnosis.
Ideal buyers (early): owner-led private practice, DPC, small urgent care, behavioral health under ~25 providers.
"""

def run_pilot_one_pager(context: str, vertical: str, pilot_fee_usd: int = 2500) -> dict:
    """Produce a 1-page pilot brief: outcome, metric, timeline, fee, deliverables."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.25, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(
            content=f"""You are Head of Customer Operations at MedAI. Write a **single-page pilot proposal** (Markdown).
Use this wedge focus:
{WEDGE_DOC_ASSIST}

Rules:
- One primary **measurable outcome** (e.g. minutes saved per visit, same-day note completion %).
- **2-week** pilot, one workflow (documentation assist).
- Pilot fee: ${pilot_fee_usd} credited toward month 1 if they convert.
- Sections: Problem we solve | What we do (bullet) | What we need from clinic | Success metric | Data/PHI & BAA (high-level, not legal advice) | Next step (15-min validation call).
- No hype. No "AI diagnosis" as headline.
- Tailor to vertical: {vertical}."""
        ),
        HumanMessage(content=f"Company/product context:\n{context}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "operations", "task": "pilot_one_pager"}


def run_outreach_batch(context: str, vertical: str, count: int = 25) -> dict:
    """Generate a batch of short, non-spammy outreach hooks (subject + 4-sentence body)."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.4, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(
            content=f"""You are MedAI's outbound lead generator. Generate **{count}** distinct outreach variants for **{vertical}**.
Each variant: **Subject line** + **Body** (max 4 short paragraphs). 
Goal: book a **15-minute** "validate the pain" call—not a product dump.
Angle: documentation time / note backlog, not "buy our AI platform."
No false claims, no HIPAA compliance guarantees, no diagnosis promises.
Vary tone and opening so they don't look copy-pasted."""
        ),
        HumanMessage(content=f"Context:\n{context}\n\n{WEDGE_DOC_ASSIST}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "operations", "task": "outreach_batch"}


def run_weekly_command_center(context: str, outputs_so_far: dict | None) -> dict:
    """Turn prior department outputs into a weekly action list."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.2, api_key=os.getenv("OPENAI_API_KEY"))
    prior = ""
    if outputs_so_far:
        for k, v in outputs_so_far.items():
            if isinstance(v, dict) and "output" in v:
                prior += f"\n## {k}\n{v['output'][:4000]}\n"
    messages = [
        SystemMessage(
            content="""You are MedAI's weekly command center. Given department outputs, produce:
1. **This week's top 10 actions** (owner, due day, 1 line each)
2. **Pilot pipeline** (stages: target → contacted → meeting → pilot → case study)
3. **Blockers** requiring a human decision
4. **Product gaps** vs promised pilot (honest)
Keep under 800 words. Markdown."""
        ),
        HumanMessage(content=f"Strategic context:\n{context}\n\nPrior outputs:\n{prior}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "operations", "task": "weekly_command_center"}


def run_operations_bundle(context: str, vertical: str = "independent primary care") -> dict:
    """Run all operations tasks in one bundle (for orchestrator)."""
    one = run_pilot_one_pager(context, vertical)
    out = run_outreach_batch(context, vertical, count=15)
    week = run_weekly_command_center(context, {"pilot": one, "outreach": out})
    combined = (
        f"## Pilot one-pager\n{one['output']}\n\n"
        f"## Outreach batch\n{out['output']}\n\n"
        f"## Weekly command center\n{week['output']}"
    )
    return {"output": combined, "department": "operations", "task": "operations_bundle"}
